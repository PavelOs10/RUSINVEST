/**
 * Только демо-компания: txt-заглушки → PDF-комплекты со статусами ТЗ 23.
 */
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { PrismaClient, type DocumentType, type VerificationStatus } from "@prisma/client";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const prisma = new PrismaClient();
const DEMO_EMAIL = "demo.tripmoney@rusinvestcargo.ru";
const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || "./uploads");

function daysAgo(days: number, hour = 10) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, 20, 0, 0);
  return d;
}

function ascii(value: string) {
  return String(value || "").replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim() || "Document";
}

async function dummyPdf(rel: string, title: string, lines: string[]) {
  const abs = path.join(UPLOAD_DIR, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("RUSINVEST", { x: 50, y: 790, size: 18, font, color: rgb(0.05, 0.25, 0.55) });
  page.drawText(ascii(title).slice(0, 80), { x: 50, y: 760, size: 14, font });
  lines.forEach((line, i) => {
    page.drawText(ascii(line).slice(0, 90), { x: 50, y: 720 - i * 18, size: 11, font });
  });
  page.drawText("Demo document. Not a legal form.", { x: 50, y: 80, size: 9, font, color: rgb(0.4, 0.4, 0.4) });
  const bytes = await pdf.save();
  await writeFile(abs, bytes);
  return { rel, size: bytes.length };
}

function isDummy(doc: { mimeType: string; fileSize: number; fileName: string }) {
  return doc.mimeType !== "application/pdf" || doc.fileSize < 400 || doc.fileName.toLowerCase().endsWith(".txt");
}

async function main() {
  const owner = await prisma.user.findUnique({
    where: { email: DEMO_EMAIL },
    include: { company: true },
  });
  if (!owner?.company || !/демо/i.test(owner.company.companyName)) {
    throw new Error("Демо-компания не найдена — обновление отменено.");
  }

  const allTrips = await prisma.trip.findMany({
    where: { carrierCompanyId: owner.companyId },
    include: { order: true, documents: true },
    orderBy: { createdAt: "asc" },
  });
  const docTrips = allTrips.filter(
    (t) =>
      ["completed", "awaiting_documents", "unloaded", "at_dropoff", "returned"].includes(t.status) ||
      t.order.orderSource === "carrier_own"
  );

  const requiredKit = ["ttn", "empty_return_doc", "cmr", "bill_of_lading", "other"];
  for (const [index, trip] of docTrips.slice(0, 10).entries()) {
    await prisma.order.update({
      where: { id: trip.orderId },
      data: {
        requiredDocumentTypes: requiredKit.filter((t) => t !== "cmr" || index % 3 !== 0),
        optionalDocumentTypes: index % 3 === 0 ? ["cmr"] : ["vgm"],
        containerNumbers: trip.order.containerNumbers?.length
          ? trip.order.containerNumbers
          : [`MSCU${String(192400 + index).padStart(7, "0")}`],
      },
    });
    const dummyExisting = trip.documents.length === 0 || trip.documents.every(isDummy);
    if (!dummyExisting) continue;
    if (trip.documents.length) {
      await prisma.document.deleteMany({ where: { id: { in: trip.documents.map((d) => d.id) } } });
    }

    const scenario = index % 6;
    const types: DocumentType[] = ["ttn", "empty_return_doc", "cmr", "bill_of_lading", "other"];
    const uploadCount = scenario === 0 ? 5 : scenario === 1 ? 0 : scenario === 2 ? 2 : 5;
    for (let i = 0; i < uploadCount; i++) {
      const type = types[i];
      const file = await dummyPdf(
        `demo-logistics/${trip.order.orderNumber}-${type}-v1.pdf`,
        `${type.toUpperCase()} ${trip.order.orderNumber}`,
        [`Trip ${trip.order.orderNumber}`, `Container ${(trip.order.containerNumbers || [])[0] || ""}`, `Type ${type}`]
      );
      let verificationStatus: VerificationStatus = "approved";
      let reviewComment: string | null = null;
      let originalStatus = "scan_received";
      if (scenario === 3) verificationStatus = "under_review";
      if (scenario === 4 && type === "ttn") {
        verificationStatus = "rejected";
        reviewComment = "Нечитаемое фото — загрузите повторно";
      }
      if (scenario === 4 && type !== "ttn") verificationStatus = "approved";
      if (scenario === 5) {
        originalStatus = "original_sent";
        verificationStatus = "approved";
      }
      await prisma.document.create({
        data: {
          entityType: "trip",
          entityId: trip.id,
          tripId: trip.id,
          documentType: type,
          fileName: `${trip.order.orderNumber}_${type.toUpperCase()}_v1.pdf`,
          filePath: file.rel,
          fileSize: file.size,
          mimeType: "application/pdf",
          uploadedByUserId: owner.id,
          verificationStatus,
          reviewComment,
          title: type,
          documentNumber: `${type.toUpperCase()}-${trip.order.orderNumber}`,
          documentDate: daysAgo(2),
          version: 1,
          originalStatus,
          courierService: originalStatus === "original_sent" ? "CDEK" : null,
          trackingNumber: originalStatus === "original_sent" ? `CDEK${100000 + index}` : null,
          originalSentAt: originalStatus === "original_sent" ? daysAgo(1) : null,
        },
      });
    }
  }

  const leftover = await prisma.document.findMany({
    where: { trip: { carrierCompanyId: owner.companyId } },
  });
  for (const doc of leftover) {
    if (!isDummy(doc)) continue;
    const file = await dummyPdf(
      `demo-logistics/fix-${doc.id}.pdf`,
      `${doc.documentType} ${doc.id.slice(0, 8)}`,
      ["Replaced dummy text file with PDF"]
    );
    await prisma.document.update({
      where: { id: doc.id },
      data: {
        filePath: file.rel,
        fileSize: file.size,
        mimeType: "application/pdf",
        fileName: `${String(doc.documentType || "DOC").toUpperCase()}_v${doc.version || 1}.pdf`,
      },
    });
  }

  console.log("Demo trip documents upgraded to PDF kits.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
