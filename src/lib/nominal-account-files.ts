import { mkdir, readFile, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    cachedFontBytes = await readFile(path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf"));
  }
  return cachedFontBytes;
}

export async function createNominalReceiptPdf(input: {
  operationNumber: string;
  typeLabel: string;
  amount: number;
  occurredAt: Date;
  counterparty?: string | null;
  purpose: string;
  statusLabel: string;
  companyName: string;
}) {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const font = await pdf.embedFont(await getFontBytes(), { subset: true });
  const page = pdf.addPage([595, 842]);
  const { height } = page.getSize();
  let y = height - 64;
  const draw = (text: string, size = 12, x = 48) => {
    page.drawText(text, { x, y, size, font, color: rgb(0.12, 0.12, 0.12) });
    y -= size + 10;
  };

  draw("РУСИНВЕСТ Банк", 18);
  draw("Подтверждение операции номинального счёта", 12);
  y -= 8;
  draw(`Номер: ${input.operationNumber}`);
  draw(`Тип: ${input.typeLabel}`);
  draw(`Сумма: ${input.amount.toLocaleString("ru-RU")} ₽`);
  draw(`Дата: ${input.occurredAt.toLocaleString("ru-RU")}`);
  draw(`Статус: ${input.statusLabel}`);
  draw(`Компания: ${input.companyName}`);
  if (input.counterparty) draw(`Контрагент: ${input.counterparty}`);
  draw(`Назначение: ${input.purpose}`);

  const bytes = await pdf.save();
  const dir = path.resolve(UPLOAD_DIR, "nominal-account");
  await mkdir(dir, { recursive: true });
  const stored = `${randomUUID()}.pdf`;
  await writeFile(path.join(dir, stored), bytes);
  return {
    filePath: `nominal-account/${stored}`,
    fileName: `${input.operationNumber}.pdf`,
    fileSize: bytes.length,
  };
}

export function resolveNominalDocumentPath(filePath: string) {
  const rel = filePath.replace(/^\/+/, "");
  if (rel.includes("..")) throw new Error("Invalid path");
  return path.resolve(UPLOAD_DIR, rel);
}
