import { NextRequest } from "next/server";
import { readFile, writeFile, mkdir, stat } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  canManageTripDocuments,
  canReviewPlatformDocuments,
  canViewNonTripDocument,
  canViewTripDocuments,
  isInternalArchive,
  loadTripDocContext,
  logDocumentAction,
  notifyAssignedDriver,
  notifyCompanyUsers,
  notifyDispatchers,
} from "@/lib/document-access";
import { canonicalDocumentFileName } from "@/lib/trip-document-kit";
import { contentDisposition, documentFileHash, payloadFileHash, validateDocumentBuffer } from "@/lib/document-file";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import type { VerificationStatus } from "@prisma/client";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

async function resolveDocumentFile(storedPath: string) {
  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidate = path.normalize(path.join(uploadRoot, storedPath));
  if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
    throw new Error("Недопустимый путь к файлу");
  }
  const info = await stat(candidate);
  if (!info.isFile()) throw new Error("Файл документа не найден на сервере");
  return candidate;
}

async function tripContextForDoc(doc: { tripId: string | null; entityType: string; entityId: string }) {
  const tripId = doc.tripId || (doc.entityType === "trip" ? doc.entityId : null);
  if (!tripId) return null;
  return loadTripDocContext(tripId);
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const inline = searchParams.get("inline") === "1" && searchParams.get("download") !== "1";
    const versionNo = Number(searchParams.get("version") || 0);

    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return apiError("Документ не найден", 404);

    const ctx = await tripContextForDoc(doc);
    if (ctx) {
      if (!(await canViewTripDocuments(session, ctx))) return apiError("Документ недоступен", 403);
      if (ctx.orderSource === "carrier_own" && ["dispatcher", "admin"].includes(session.role) && !doc.sharedWithRusinvest) {
        return apiError("Документ недоступен", 403);
      }
    } else if (!(await canViewNonTripDocument(session, doc))) {
      return apiError("Документ недоступен", 403);
    }
    if (session.role === "shipper" && doc.verificationStatus !== "approved") {
      return apiError("Документ ещё не подтверждён", 403);
    }

    let filePath = doc.filePath;
    let fileName = doc.fileName;
    let mimeType = doc.mimeType;
    if (versionNo && versionNo !== doc.version) {
      const historic = await prisma.documentVersion.findFirst({
        where: { documentId: id, version: versionNo },
      });
      if (!historic) return apiError("Версия не найдена", 404);
      filePath = historic.filePath;
      fileName = historic.fileName;
      mimeType = historic.mimeType;
    }

    const resolved = await resolveDocumentFile(filePath);
    const buffer = await readFile(resolved);

    return new Response(buffer, {
      headers: {
        "Content-Type": mimeType || "application/octet-stream",
        "Content-Disposition": contentDisposition(fileName, inline),
        "Content-Length": String(buffer.length),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return apiError("Документ не найден", 404);
    const ctx = await tripContextForDoc(doc);

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      if (!ctx || !(await canManageTripDocuments(session, ctx))) return apiError("Нет прав на замену файла", 403);
      const form = await request.formData();
      const file = form.get("file") as File | null;
      if (!file) return apiError("Выберите файл");
      const buffer = Buffer.from(await file.arrayBuffer());
      const invalid = validateDocumentBuffer({
        originalName: file.name,
        mimeType: file.type,
        size: file.size,
        buffer,
      });
      if (invalid) return apiError(invalid);
      const fileHash = documentFileHash(buffer);
      if (doc.tripId) {
        const siblings = await prisma.document.findMany({
          where: { tripId: doc.tripId, markedForDeletion: false, id: { not: doc.id } },
          select: { id: true, fileName: true, fileSize: true, documentType: true, ocrPayload: true, version: true, title: true },
        });
        const duplicate = siblings.find(
          (d) => payloadFileHash(d.ocrPayload) === fileHash || (d.fileSize === file.size && d.fileName === file.name)
        );
        const duplicateAction = String(form.get("duplicateAction") || "");
        if (duplicate && duplicateAction !== "force" && duplicateAction !== "version") {
          return apiError("Похожий файл уже есть в комплекте рейса", 409, {
            duplicate: {
              id: duplicate.id,
              fileName: duplicate.fileName,
              documentType: duplicate.documentType,
              title: duplicate.title,
              version: duplicate.version,
            },
          });
        }
      }
      const uploadPath = path.resolve(UPLOAD_DIR);
      await mkdir(uploadPath, { recursive: true });
      const ext = path.extname(file.name).toLowerCase() || ".bin";
      const storedName = `${randomUUID()}${ext}`;
      await writeFile(path.join(uploadPath, storedName), buffer);
      const nextStatus: VerificationStatus =
        ctx.orderSource === "carrier_own" && !doc.sharedWithRusinvest ? "uploaded" : "under_review";
      const nextVersion = doc.version + 1;
      const trip = await prisma.trip.findUnique({
        where: { id: ctx.tripId },
        select: { order: { select: { orderNumber: true } } },
      });
      const fileName = canonicalDocumentFileName({
        orderNumber: trip?.order.orderNumber || "RI",
        documentType: doc.documentType,
        version: nextVersion,
        ext,
      });
      await prisma.documentVersion.create({
        data: {
          documentId: doc.id,
          version: doc.version,
          fileName: doc.fileName,
          filePath: doc.filePath,
          fileSize: doc.fileSize,
          mimeType: doc.mimeType,
          verificationStatus: doc.verificationStatus,
          reviewComment: doc.reviewComment,
          uploadedByUserId: doc.uploadedByUserId,
          uploadedByName: session.fullName,
          uploadedAt: doc.uploadedAt,
        },
      });
      const updated = await prisma.document.update({
        where: { id },
        data: {
          previousFilePath: doc.filePath,
          previousFileName: doc.fileName,
          filePath: storedName,
          fileName,
          fileSize: file.size,
          mimeType: file.type || doc.mimeType,
          verificationStatus: nextStatus,
          reviewComment: null,
          version: nextVersion,
          uploadedByUserId: session.id,
          uploadedAt: new Date(),
          ocrPayload: { fileHash },
        },
      });
      await logDocumentAction(id, session.id, "replaced", `Версия ${nextVersion}`);
      if (nextStatus === "under_review") {
        await notifyDispatchers("Документ заменён и снова на проверке", fileName, "/dispatcher/documents");
      }
      return apiSuccess(updated);
    }

    const body = await request.json();
    const action = String(body.action || "");

    if (action === "send_to_rusinvest") {
      if (!ctx || !(await canManageTripDocuments(session, ctx))) return apiError("Нет прав", 403);
      if (!ctx.linkedPlatformOrderId) return apiError("Сначала свяжите заявку с заказом РУСИНВЕСТ");
      const updated = await prisma.document.update({
        where: { id },
        data: { sharedWithRusinvest: true, verificationStatus: "under_review" },
      });
      await logDocumentAction(id, session.id, "sent_to_rusinvest");
      await notifyDispatchers("Документ отправлен в РУСИНВЕСТ", updated.title || updated.fileName, "/dispatcher/documents");
      return apiSuccess(updated);
    }

    if (action === "review") {
      const canCarrierOwnReview =
        Boolean(ctx) &&
        session.role === "carrier_owner" &&
        ctx!.carrierCompanyId === session.companyId &&
        ctx!.orderSource === "carrier_own";
      if (!ctx || (!canCarrierOwnReview && !canReviewPlatformDocuments(session, ctx))) {
        return apiError("Нет прав на проверку", 403);
      }
      const status = body.verificationStatus as VerificationStatus;
      if (status === "rejected" && !String(body.reviewComment || "").trim()) {
        return apiError("При отклонении укажите причину");
      }
      const updated = await prisma.document.update({
        where: { id },
        data: {
          verificationStatus: status,
          reviewComment: body.reviewComment || null,
          reviewedByUserId: session.id,
          reviewedAt: new Date(),
        },
      });
      await logDocumentAction(id, session.id, status, body.reviewComment);
      if (status === "approved" && ctx) {
        const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
        await recordAutomation({
          kind: AUTOMATION_KINDS.docs_to_shipper,
          sourceType: "document",
          sourceId: updated.id,
          targetType: "trip",
          targetId: ctx.tripId,
          summary: `Документ подтверждён и доступен заказчику`,
        });
        const { maybeDispatchDocsConfirmed } = await import("@/lib/shipper-webhooks");
        await maybeDispatchDocsConfirmed(ctx.tripId);
      }
      if (ctx.carrierCompanyId && (status === "rejected" || status === "replacement_required")) {
        const typeLabel = DOCUMENT_TYPE_LABELS[updated.documentType] || updated.documentType;
        const reason = String(body.reviewComment || "Нечитаемое фото — загрузите повторно");
        const trip = await prisma.trip.findUnique({
          where: { id: ctx.tripId },
          select: { order: { select: { orderNumber: true } }, assignedDriverId: true },
        });
        const message = `Рейс ${trip?.order.orderNumber || ""}. ${typeLabel}: ${reason}`;
        await notifyAssignedDriver(
          trip?.assignedDriverId || ctx.assignedDriverId,
          "Документ отклонён — загрузите новую версию",
          message,
          "/driver"
        );
        await notifyCompanyUsers(
          ctx.carrierCompanyId,
          status === "rejected" ? "Документ отклонён" : "Требуется замена документа",
          message,
          `/carrier/documents?trip=${ctx.tripId}`
        );
      }
      return apiSuccess(updated);
    }

    if (action === "originals") {
      if (!ctx || !(await canManageTripDocuments(session, ctx))) return apiError("Нет прав", 403);
      const originalStatus =
        body.originalStatus === undefined ? doc.originalStatus : String(body.originalStatus || "").trim() || null;
      const allowed = new Set(["scan_received", "original_sent", "original_received"]);
      if (originalStatus && !allowed.has(originalStatus)) return apiError("Недопустимый статус оригинала");
      const updated = await prisma.document.update({
        where: { id },
        data: {
          originalStatus,
          originalRequired:
            body.originalRequired === undefined
              ? doc.originalRequired
              : body.originalRequired === null
                ? null
                : Boolean(body.originalRequired),
          courierService: body.courierService != null ? String(body.courierService).trim() || null : doc.courierService,
          trackingNumber: body.trackingNumber != null ? String(body.trackingNumber).trim() || null : doc.trackingNumber,
          originalSentAt: body.originalSentAt ? new Date(body.originalSentAt) : originalStatus === "original_sent" && !doc.originalSentAt ? new Date() : doc.originalSentAt,
          originalReceivedAt: body.originalReceivedAt
            ? new Date(body.originalReceivedAt)
            : originalStatus === "original_received" && !doc.originalReceivedAt
              ? new Date()
              : doc.originalReceivedAt,
        },
      });
      await logDocumentAction(id, session.id, "originals", originalStatus);
      return apiSuccess(updated);
    }

    if (action === "mark_for_deletion" || action === "unmark_for_deletion") {
      if (!ctx || !(await canManageTripDocuments(session, ctx))) return apiError("Нет прав", 403);
      const mark = action === "mark_for_deletion";
      const updated = await prisma.document.update({
        where: { id },
        data: {
          markedForDeletion: mark,
          deletionRequestedById: mark ? session.id : null,
          deletionRequestedAt: mark ? new Date() : null,
        },
      });
      await logDocumentAction(
        id,
        session.id,
        mark ? "marked_for_deletion" : "unmarked_for_deletion",
        mark
          ? [body.reason, body.comment || body.deleteComment].filter(Boolean).join(": ") || "Помечен на удаление"
          : "Восстановлен"
      );
      if (ctx?.carrierCompanyId || session.companyId) {
        const { logTrashAction } = await import("@/lib/trash-service");
        await logTrashAction({
          companyId: ctx?.carrierCompanyId || session.companyId,
          userId: session.id,
          action: mark ? "trash_mark" : "trash_restore",
          entityType: "document",
          entityId: id,
          summary: mark ? `${session.fullName} пометил документ на удаление` : `${session.fullName} восстановил документ`,
          payload: { reason: body.reason || null, comment: body.comment || body.deleteComment || null },
        });
      }
      return apiSuccess(updated);
    }

    if (ctx && !(await canManageTripDocuments(session, ctx))) return apiError("Нет прав", 403);
    const updated = await prisma.document.update({
      where: { id },
      data: {
        title: body.title ?? doc.title,
        documentNumber: body.documentNumber ?? doc.documentNumber,
        copyKind: body.copyKind ?? doc.copyKind,
        documentDate: body.documentDate ? new Date(body.documentDate) : doc.documentDate,
      },
    });
    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return apiError("Документ не найден", 404);
    const ctx = await tripContextForDoc(doc);
    const canManage = ctx ? await canManageTripDocuments(session, ctx) : session.role === "admin";
    if (!canManage && session.role !== "admin") {
      return apiError("Нет прав на удаление документа", 403);
    }
    if (ctx && !isInternalArchive(ctx) && doc.verificationStatus === "approved" && session.role !== "admin") {
      return apiError("Принятый документ удалить нельзя");
    }

    // Жёсткое удаление — только директор платформы. Менеджер только помечает.
    if (session.role !== "admin") {
      const updated = await prisma.document.update({
        where: { id },
        data: {
          markedForDeletion: true,
          deletionRequestedById: session.id,
          deletionRequestedAt: new Date(),
        },
      });
      await logDocumentAction(id, session.id, "marked_for_deletion");
      return apiSuccess({ ok: true, markedForDeletion: true, document: updated });
    }

    await logDocumentAction(id, session.id, "deleted");
    await prisma.document.delete({ where: { id } });
    return apiSuccess({ ok: true, deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
