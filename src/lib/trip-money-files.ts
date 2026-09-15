import { readFile, writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { TripMoneyFile } from "@/lib/trip-money-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    cachedFontBytes = await readFile(path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf"));
  }
  return cachedFontBytes;
}

export async function saveTripMoneyUpload(file: File): Promise<TripMoneyFile> {
  const dir = path.resolve(UPLOAD_DIR, "trip-money");
  await mkdir(dir, { recursive: true });
  const ext = path.extname(file.name).toLowerCase() || ".bin";
  const stored = `${randomUUID()}${ext}`;
  const buf = Buffer.from(await file.arrayBuffer());
  await writeFile(path.join(dir, stored), buf);
  return {
    filePath: `trip-money/${stored}`,
    fileName: file.name,
    fileSize: buf.length,
    mimeType: file.type || "application/octet-stream",
  };
}

export async function saveTripMoneyBuffer(input: {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
}): Promise<TripMoneyFile> {
  const dir = path.resolve(UPLOAD_DIR, "trip-money");
  await mkdir(dir, { recursive: true });
  const ext = path.extname(input.fileName).toLowerCase() || ".pdf";
  const stored = `${randomUUID()}${ext}`;
  await writeFile(path.join(dir, stored), Buffer.from(input.bytes));
  return {
    filePath: `trip-money/${stored}`,
    fileName: input.fileName,
    fileSize: input.bytes.length,
    mimeType: input.mimeType,
  };
}

export function resolveTripMoneyFile(storedPath: string) {
  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidate = path.normalize(path.join(uploadRoot, storedPath));
  if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
    throw new Error("Недопустимый путь к файлу");
  }
  return candidate;
}

function money(value: number) {
  return value.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ₽";
}

export async function buildTripMoneyPaymentPdf(input: {
  number: string;
  tripNumber: string;
  route: string;
  recipientName: string;
  recipientInn?: string | null;
  amount: number;
  purpose: string;
  payerLegalName?: string | null;
  payerInn?: string | null;
  paidAt: Date;
  categoryLabel: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });
  const page = doc.addPage([595, 842]);
  const { width, height } = page.getSize();
  let y = height - 64;
  const draw = (text: string, size = 11, color = rgb(0.12, 0.12, 0.12)) => {
    page.drawText(text, { x: 48, y, size, font, color });
    y -= size + 10;
  };

  page.drawRectangle({ x: 0, y: height - 36, width, height: 36, color: rgb(0.5, 0.1, 0.1) });
  page.drawText("РУСИНВЕСТ  ·  Платёжный документ", {
    x: 48,
    y: height - 24,
    size: 12,
    font,
    color: rgb(1, 1, 1),
  });

  draw(`Подтверждение оплаты расхода ${input.number}`, 16);
  y -= 6;
  draw(`Дата: ${input.paidAt.toLocaleString("ru-RU")}`);
  draw(`Рейс: ${input.tripNumber}`);
  draw(`Маршрут: ${input.route}`);
  draw(`Категория: ${input.categoryLabel}`);
  y -= 8;
  draw(`Получатель: ${input.recipientName}`, 12);
  if (input.recipientInn) draw(`ИНН получателя: ${input.recipientInn}`);
  draw(`Сумма: ${money(input.amount)}`, 13);
  draw(`Назначение: ${input.purpose}`);
  y -= 8;
  draw(`Плательщик: ${input.payerLegalName || "по финансовым настройкам РУСИНВЕСТ"}`);
  if (input.payerInn) draw(`ИНН плательщика: ${input.payerInn}`);
  y -= 16;
  draw("Оплата выполнена поставщику / партнёру. Свободные денежные средства", 10, rgb(0.35, 0.35, 0.35));
  draw("перевозчику не перечислялись. Сумма зачтена во взаиморасчётах по рейсу.", 10, rgb(0.35, 0.35, 0.35));

  return doc.save();
}
