import { NextRequest } from "next/server";
import JSZip from "jszip";
import { readFile } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { buildSimpleXlsx } from "@/lib/simple-xlsx";
import { contentDisposition } from "@/lib/document-file";
import { computeTripKit, customerNameFromOrder } from "@/lib/trip-document-kit";
import { canReviewPlatformDocuments, loadTripDocContext, logDocumentAction } from "@/lib/document-access";
import { formatOrderRoute } from "@/lib/order-options";
import { formatDate } from "@/lib/utils";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

async function readStored(filePath: string) {
  const abs = path.isAbsolute(filePath) ? filePath : path.join(process.cwd(), process.env.UPLOAD_DIR ? path.join(UPLOAD_DIR, filePath) : filePath);
  try {
    return await readFile(abs);
  } catch {
    return await readFile(path.join(path.resolve(UPLOAD_DIR), filePath));
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "dispatcher", "admin", "shipper"]);
    const body = await request.json();
    const action = String(body.action || "zip");

    if (action === "approve_set") {
      const tripId = String(body.tripId || "");
      if (!tripId) return apiError("Укажите рейс", 400);
      const ctx = await loadTripDocContext(tripId);
      if (!ctx) return apiError("Рейс не найден", 404);
      const canCarrierOwn = session.role === "carrier_owner" && ctx.carrierCompanyId === session.companyId && ctx.orderSource === "carrier_own";
      if (!canCarrierOwn && !canReviewPlatformDocuments(session, ctx)) {
        return apiError("Нет прав на подтверждение комплекта", 403);
      }
      const docs = await prisma.document.findMany({
        where: { tripId, markedForDeletion: false },
      });
      const updated = [];
      for (const doc of docs) {
        if (doc.verificationStatus === "approved") continue;
        const row = await prisma.document.update({
          where: { id: doc.id },
          data: {
            verificationStatus: "approved",
            reviewedByUserId: session.id,
            reviewedAt: new Date(),
            reviewComment: null,
          },
        });
        await logDocumentAction(doc.id, session.id, "approved", "Комплект подтверждён целиком");
        updated.push(row.id);
      }
      if (updated.length) {
        const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
        await recordAutomation({
          kind: AUTOMATION_KINDS.docs_to_shipper,
          sourceType: "trip",
          sourceId: tripId,
          targetType: "trip",
          targetId: tripId,
          summary: `Комплект документов подтверждён для заказчика (${updated.length})`,
        });
      }
      if (updated.length) {
        const { maybeDispatchDocsConfirmed } = await import("@/lib/shipper-webhooks");
        await maybeDispatchDocsConfirmed(tripId);
      }
      return new Response(JSON.stringify({ ok: true, approved: updated.length }), {
        headers: { "Content-Type": "application/json" },
      });
    }

    const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
    const tripId = body.tripId ? String(body.tripId) : "";
    let docs = ids.length
      ? await prisma.document.findMany({
          where: { id: { in: ids } },
          include: { trip: { select: { carrierCompanyId: true, order: { select: { shipperCompanyId: true, orderNumber: true } } } } },
        })
      : tripId
        ? await prisma.document.findMany({
            where: { tripId, markedForDeletion: false },
            include: { trip: { select: { carrierCompanyId: true, order: { select: { shipperCompanyId: true, orderNumber: true } } } } },
          })
        : [];

    const allowed = docs.filter((doc) => {
      if (session.role === "admin" || session.role === "dispatcher") return true;
      if (session.role === "carrier_owner") return doc.trip?.carrierCompanyId === session.companyId;
      if (session.role === "shipper") return doc.trip?.order.shipperCompanyId === session.companyId;
      return false;
    });
    if (!allowed.length) return apiError("Нет доступных файлов", 403);

    const zip = new JSZip();
    for (const doc of allowed) {
      try {
        const buf = await readStored(doc.filePath);
        const folder = doc.trip?.order.orderNumber || "documents";
        zip.file(`${folder}/${doc.fileName}`, buf);
      } catch {
        zip.file(`_errors/${doc.id}.txt`, `Не удалось прочитать файл ${doc.fileName}`);
      }
    }

    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    const zipName = allowed[0]?.trip?.order.orderNumber
      ? `${allowed[0].trip!.order.orderNumber}_documents.zip`
      : "documents.zip";
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(zipName, false),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "dispatcher", "admin"]);
    const url = new URL(request.url);
    const tripIds = url.searchParams.get("tripIds")?.split(",").filter(Boolean) || [];
    const format = url.searchParams.get("format") || "xlsx";
    if (!tripIds.length) return apiError("Укажите рейсы", 400);

    const trips = await prisma.trip.findMany({
      where: {
        id: { in: tripIds },
        ...(session.role === "carrier_owner" ? { carrierCompanyId: session.companyId } : {}),
      },
      include: {
        order: {
          include: {
            shipperCompany: { select: { companyName: true } },
            carrierCustomer: { select: { name: true } },
          },
        },
        assignedDriver: { select: { fullName: true } },
        assignedVehicle: { select: { truckNumber: true, displayName: true } },
        documents: true,
      },
    });

    const headers = [
      "№ рейса",
      "Контейнер",
      "Заказчик",
      "Маршрут",
      "Дата завершения",
      "Комплектность",
      "Статус",
      "Дата подтверждения",
    ];
    const rows = trips.map((trip) => {
      const kit = computeTripKit({
        order: trip.order,
        documents: trip.documents,
        completedAt: trip.actualArrivalAt,
      });
      return [
        trip.order.orderNumber,
        (trip.order.containerNumbers || []).filter(Boolean).join(", "),
        customerNameFromOrder(trip.order),
        formatOrderRoute(trip.order),
        trip.actualArrivalAt ? formatDate(trip.actualArrivalAt) : "",
        kit.completeness,
        kit.kitStatusLabel,
        kit.confirmedAt ? formatDate(kit.confirmedAt) : "",
      ];
    });

    if (format === "csv") {
      const lines = [headers.join(";"), ...rows.map((r) => r.join(";"))];
      return new Response("\uFEFF" + lines.join("\n"), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="registry.csv"`,
        },
      });
    }

    const xlsx = await buildSimpleXlsx("Реестр документов", headers, rows);
    return new Response(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="trip-documents.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
