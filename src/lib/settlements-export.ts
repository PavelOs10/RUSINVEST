import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "fs/promises";
import path from "path";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import type { SettlementOperation, SettlementRow } from "@/lib/settlements-service";

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    cachedFontBytes = await readFile(path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf"));
  }
  return cachedFontBytes;
}

export async function buildSettlementsPdf(input: {
  title: string;
  summary: {
    accrued: number;
    paid: number;
    offsets: number;
    balance: number;
    gsm: number;
    platon: number;
    avtodor: number;
  };
  rows: SettlementRow[];
  operations: SettlementOperation[];
}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 24;
  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;
  const fontSize = 8;

  const clip = (text: string, maxW: number) => {
    let t = (text || "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
    while (t.length > 0 && font.widthOfTextAtSize(t, fontSize) > maxW - 4) t = t.slice(0, -1);
    return t;
  };

  const line = (text: string, size = 11) => {
    if (y < 40) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
    page.drawText(text, { x: margin, y, size, font, color: rgb(0.2, 0.08, 0.08) });
    y -= size + 6;
  };

  line(input.title, 14);
  line(
    `Начислено ${formatCurrency(input.summary.accrued)} · Зачёты ${formatCurrency(input.summary.offsets)} · Выплачено ${formatCurrency(input.summary.paid)} · Баланс ${formatCurrency(input.summary.balance)}`,
    9
  );
  line(
    `ГСМ ${formatCurrency(input.summary.gsm)} · Платон ${formatCurrency(input.summary.platon)} · Автодор ${formatCurrency(input.summary.avtodor)}`,
    9
  );
  y -= 6;

  const cols = [90, 90, 160, 70, 70, 80, 70, 70, 80];
  const headers = ["Рейс", "Контейнер", "Маршрут", "Дата", "Начислено", "Зачёты", "Выплачено", "Остаток", "Статус"];
  const drawHead = () => {
    let x = margin;
    headers.forEach((h, i) => {
      page.drawText(h, { x, y, size: fontSize, font, color: rgb(0.45, 0.12, 0.12) });
      x += cols[i];
    });
    y -= 14;
  };
  drawHead();
  for (const r of input.rows) {
    if (y < 40) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawHead();
    }
    const vals = [
      r.orderNumber,
      r.container,
      r.route,
      formatDate(r.completedAt),
      formatCurrency(r.accrued),
      formatCurrency(r.offsets),
      formatCurrency(r.paid),
      formatCurrency(r.remaining),
      r.statusLabel,
    ];
    let x = margin;
    vals.forEach((v, i) => {
      page.drawText(clip(v || "—", cols[i]), { x, y, size: fontSize, font, color: rgb(0.15, 0.15, 0.15) });
      x += cols[i];
    });
    y -= 13;
  }

  y -= 10;
  line("Операции", 12);
  for (const op of input.operations.slice(0, 80)) {
    if (y < 40) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
    }
    page.drawText(
      clip(
        `${formatDateTime(op.at)}  ${op.typeLabel}  ${op.orderNumber || ""}  ${op.description}  ${formatCurrency(op.amount)}  → ${formatCurrency(op.balanceAfter)}`,
        pageWidth - margin * 2
      ),
      { x: margin, y, size: 7, font, color: rgb(0.2, 0.2, 0.2) }
    );
    y -= 11;
  }

  return doc.save();
}
