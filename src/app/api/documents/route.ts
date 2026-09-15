import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { checkTripDocumentsComplete, finalizeTripCompletion } from "@/lib/services";
import {
  canManageTripDocuments,
  canViewTripDocuments,
  filterReadableDocuments,
  loadTripDocContext,
  logDocumentAction,
  notifyDispatchers,
  persistOrderDocumentKit,
} from "@/lib/document-access";
import { canonicalDocumentFileName, computeTripKit, originalRequiredForType } from "@/lib/trip-document-kit";
import { documentFileHash, payloadFileHash, validateDocumentBuffer } from "@/lib/document-file";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import type { DocumentType, VerificationStatus } from "@prisma/client";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get("entityType");
    const entityId = searchParams.get("entityId");
    const tripId = searchParams.get("tripId");
    const linkable = searchParams.get("linkable") === "1";

    if (linkable) {
      if (session.role !== "carrier_owner") return apiError("Нет доступа", 403);
      const trips = await prisma.trip.findMany({
        where: {
          carrierCompanyId: session.companyId,
          order: { orderSource: "platform" },
        },
        select: {
          id: true,
          orderId: true,
          order: { select: { orderNumber: true, pickupCity: true, dropoffCity: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 80,
      });
      return apiSuccess({
        orders: trips.map((t) => ({
          id: t.orderId,
          tripId: t.id,
          label: `${t.order.orderNumber} · ${t.order.pickupCity} → ${t.order.dropoffCity}`,
        })),
      });
    }

    if (tripId) {
      const ctx = await loadTripDocContext(tripId);
      if (!ctx) return apiError("Рейс не найден", 404);
      if (!(await canViewTripDocuments(session, ctx))) return apiError("Документ недоступен", 403);
    }

    const where: Record<string, unknown> = {};
    if (entityType && entityId) {
      where.entityType = entityType;
      where.entityId = entityId;
    }
    if (tripId) where.tripId = tripId;

    const documents = await prisma.document.findMany({
      where,
      include: {
        uploadedBy: { select: { fullName: true } },
        reviewedBy: { select: { fullName: true } },
        actions: {
          orderBy: { createdAt: "desc" },
          include: { actor: { select: { fullName: true } } },
        },
        versions: { orderBy: { version: "desc" } },
      },
      orderBy: { uploadedAt: "desc" },
    });

    const visible = await filterReadableDocuments(session, documents);
    return apiSuccess(visible);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const formData = await request.formData();

    const file = formData.get("file") as File | null;
    const entityType = formData.get("entityType") as string;
    const entityId = formData.get("entityId") as string;
    const documentType = formData.get("documentType") as string;
    const tripId = (formData.get("tripId") as string | null) || (entityType === "trip" ? entityId : null);
    const expiryDateRaw = formData.get("expiryDate") as string | null;
    const expiryDate = expiryDateRaw?.trim() ? new Date(expiryDateRaw) : null;
    const title = String(formData.get("title") || "").trim() || null;
    const documentNumber = String(formData.get("documentNumber") || "").trim() || null;
    const copyKind = String(formData.get("copyKind") || "").trim() || null;
    const documentDateRaw = String(formData.get("documentDate") || "").trim();
    const documentDate = documentDateRaw ? new Date(documentDateRaw) : null;
    const duplicateAction = String(formData.get("duplicateAction") || "").trim(); // open | version | force
    const originalRequiredRaw = String(formData.get("originalRequired") || "").trim().toLowerCase();
    const originalRequired =
      originalRequiredRaw === "true" || originalRequiredRaw === "1"
        ? true
        : originalRequiredRaw === "false" || originalRequiredRaw === "0"
          ? false
          : originalRequiredForType(documentType, copyKind);

    if (!file || !entityType || !entityId || !documentType) {
      return apiError("Не все поля заполнены");
    }

    if (entityType === "company") {
      const allowed =
        (session.role === "shipper" && entityId === session.companyId) ||
        session.role === "admin" ||
        session.role === "dispatcher";
      if (!allowed) return apiError("Нет прав на загрузку документов компании", 403);
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const invalid = validateDocumentBuffer({
      originalName: file.name,
      mimeType: file.type,
      size: file.size,
      buffer,
    });
    if (invalid) return apiError(invalid);

    const fileHash = documentFileHash(buffer);
    const ext = path.extname(file.name).toLowerCase() || ".bin";

    let verificationStatus: VerificationStatus = "uploaded";
    let orderNumber = "";
    let nextVersion = 1;
    if (tripId) {
      const ctx = await loadTripDocContext(tripId);
      if (!ctx) return apiError("Рейс не найден", 404);
      if (!(await canManageTripDocuments(session, ctx))) return apiError("Нет прав на загрузку", 403);
      verificationStatus = ctx.orderSource === "carrier_own" ? "uploaded" : "under_review";
      await persistOrderDocumentKit(ctx.orderId);
      const trip = await prisma.trip.findUnique({
        where: { id: tripId },
        select: { order: { select: { orderNumber: true } } },
      });
      orderNumber = trip?.order.orderNumber || "";
      const siblings = await prisma.document.findMany({
        where: { tripId, markedForDeletion: false },
        select: {
          id: true,
          documentType: true,
          fileName: true,
          fileSize: true,
          version: true,
          ocrPayload: true,
          title: true,
        },
      });
      const duplicate = siblings.find((d) => payloadFileHash(d.ocrPayload) === fileHash || (d.fileSize === file.size && d.fileName === file.name));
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
      if (duplicate && duplicateAction === "open") {
        const existingDoc = await prisma.document.findUnique({
          where: { id: duplicate.id },
          include: {
            uploadedBy: { select: { fullName: true } },
            actions: { include: { actor: { select: { fullName: true } } } },
            versions: { orderBy: { version: "desc" } },
          },
        });
        return apiSuccess(existingDoc);
      }
      const existing =
        duplicateAction === "force"
          ? null
          : await prisma.document.findFirst({
              where: { tripId, documentType: documentType as DocumentType, markedForDeletion: false },
              orderBy: { version: "desc" },
            });
      if (existing) {
        const uploadPath = path.resolve(UPLOAD_DIR);
        await mkdir(uploadPath, { recursive: true });
        const storedName = `${randomUUID()}${ext}`;
        await writeFile(path.join(uploadPath, storedName), buffer);
        const nextVer = existing.version + 1;
        const fileName = canonicalDocumentFileName({
          orderNumber: orderNumber || "RI",
          documentType,
          version: nextVer,
          ext,
        });
        await prisma.documentVersion.create({
          data: {
            documentId: existing.id,
            version: existing.version,
            fileName: existing.fileName,
            filePath: existing.filePath,
            fileSize: existing.fileSize,
            mimeType: existing.mimeType,
            verificationStatus: existing.verificationStatus,
            reviewComment: existing.reviewComment,
            uploadedByUserId: existing.uploadedByUserId,
            uploadedByName: session.fullName,
            uploadedAt: existing.uploadedAt,
          },
        });
        const updated = await prisma.document.update({
          where: { id: existing.id },
          data: {
            previousFilePath: existing.filePath,
            previousFileName: existing.fileName,
            filePath: storedName,
            fileName,
            fileSize: file.size,
            mimeType: file.type || existing.mimeType,
            uploadedByUserId: session.id,
            uploadedAt: new Date(),
            verificationStatus,
            reviewComment: null,
            version: nextVer,
            title: title || existing.title,
            documentNumber: documentNumber || existing.documentNumber,
            originalStatus: existing.originalStatus || "scan_received",
            originalRequired: existing.originalRequired ?? originalRequired,
            ocrPayload: { fileHash },
          },
          include: {
            uploadedBy: { select: { fullName: true } },
            actions: { include: { actor: { select: { fullName: true } } } },
            versions: { orderBy: { version: "desc" } },
          },
        });
        await logDocumentAction(existing.id, session.id, "replaced", `Версия ${nextVer}`);
        if (verificationStatus === "under_review") {
          await notifyDispatchers(
            "Документ заменён и снова на проверке",
            `${fileName} · рейс ${orderNumber}`,
            "/dispatcher/documents"
          );
        }
        return apiSuccess(updated, 201);
      }
    }

    const uploadPath = path.resolve(UPLOAD_DIR);
    await mkdir(uploadPath, { recursive: true });

    const storedName = `${randomUUID()}${ext}`;
    const filePath = path.join(uploadPath, storedName);
    await writeFile(filePath, buffer);

    const fileName = orderNumber
      ? canonicalDocumentFileName({ orderNumber, documentType, version: nextVersion, ext })
      : file.name;

    const document = await prisma.document.create({
      data: {
        entityType: entityType as "order" | "trip" | "company" | "vehicle",
        entityId,
        documentType: documentType as DocumentType,
        fileName,
        filePath: storedName,
        fileSize: file.size,
        mimeType: file.type || "application/octet-stream",
        uploadedByUserId: session.id,
        tripId,
        verificationStatus,
        expiryDate: expiryDate && !Number.isNaN(expiryDate.getTime()) ? expiryDate : null,
        title,
        documentNumber,
        copyKind,
        documentDate: documentDate && !Number.isNaN(documentDate.getTime()) ? documentDate : null,
        version: nextVersion,
        originalStatus: "scan_received",
        originalRequired,
        ocrPayload: { fileHash },
      },
      include: {
        uploadedBy: { select: { fullName: true } },
        actions: { include: { actor: { select: { fullName: true } } } },
        versions: true,
      },
    });

    await logDocumentAction(document.id, session.id, "uploaded");

    if (document.tripId && verificationStatus === "under_review") {
      await notifyDispatchers(
        "Документ на проверке",
        `${session.fullName} загрузил документ «${title || fileName}»`,
        `/dispatcher/documents`
      );
    }

    if (document.tripId) {
      const trip = await prisma.trip.findUnique({
        where: { id: document.tripId },
        include: {
          order: true,
          documents: { select: { id: true, documentType: true, verificationStatus: true, markedForDeletion: true } },
        },
      });
      if (trip) {
        const kit = computeTripKit({
          order: trip.order,
          documents: trip.documents,
          completedAt: trip.actualArrivalAt,
        });
        if (kit.kitStatus === "under_review" && kit.ready === kit.total && kit.total > 0) {
          await notifyDispatchers(
            `По рейсу ${trip.order.orderNumber} загружены все ${kit.total} документов — требуется проверка`,
            `Комплект ${kit.completeness}. Откройте карточку рейса для проверки.`,
            `/dispatcher/documents`
          );
        }
        if (trip.status === "awaiting_documents" && (await checkTripDocumentsComplete(document.tripId))) {
          const company = trip.carrierCompanyId
            ? await prisma.company.findUnique({
                where: { id: trip.carrierCompanyId },
                select: { blockPaymentUntilDocsConfirmed: true },
              })
            : null;
          if (company?.blockPaymentUntilDocsConfirmed !== false) {
            await finalizeTripCompletion(document.tripId);
            await prisma.tripEvent.create({
              data: {
                tripId: document.tripId,
                eventType: "completed",
                createdByUserId: session.id,
                source: session.role === "driver_light" ? "driver" : session.role === "carrier_owner" ? "carrier" : "dispatcher",
                comment: "Автозавершение: комплект закрывающих документов загружен",
              },
            });
          }
        }
      }
    }

    return apiSuccess({ ...document, typeLabel: DOCUMENT_TYPE_LABELS[document.documentType] }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
