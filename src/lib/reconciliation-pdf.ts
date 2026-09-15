import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, PDFFont, PDFPage, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { amountInWords } from "@/lib/number-to-words";
import { DOCUMENT_TYPE_LABELS } from "@/lib/reconciliation-options";
import type { serializeAct } from "@/lib/reconciliation-service";
import { formatDate } from "@/lib/utils";

type ActDto = ReturnType<typeof serializeAct>;

const PAGE_W = 842;
const PAGE_H = 595;
const MARGIN = 28;
const INK = rgb(0.08, 0.08, 0.1);
const MUTED = rgb(0.32, 0.32, 0.36);
const BORDER = rgb(0.45, 0.45, 0.48);
const HEAD_BG = rgb(0.94, 0.94, 0.95);
const OPEN_BG = rgb(0.97, 0.97, 0.98);
const BRAND = rgb(139 / 255, 30 / 255, 30 / 255);

let cachedFont: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFont) {
    cachedFont = await readFile(path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf"));
  }
  return cachedFont;
}

function sanitize(text: unknown) {
  return String(text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ");
}

function money(value: number) {
  const n = Number.isFinite(value) ? value : 0;
  return n.toFixed(2).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function wrap(font: PDFFont, text: string, size: number, width: number) {
  const words = sanitize(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= width) {
      current = next;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function partyLine(party: ActDto["parties"] extends infer P ? P extends { platform: infer X } ? X : never : never) {
  if (!party) return "";
  const p = party as { name: string; inn?: string; kpp?: string; address?: string };
  return [p.name, p.inn ? `ИНН ${p.inn}` : "", p.kpp ? `КПП ${p.kpp}` : "", p.address].filter(Boolean).join(", ");
}

function drawText(page: PDFPage, font: PDFFont, text: string, x: number, y: number, size: number, color = INK) {
  page.drawText(sanitize(text), { x, y, size, font, color });
}

export async function buildReconciliationPdf(act: ActDto): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });

  const platform = act.parties?.platform;
  const carrier = act.parties?.carrier;
  const leftName = platform?.name || "ООО «РУСИНВЕСТ-ЛОГИСТИК»";
  const rightName = carrier?.name || "Перевозчик";
  const contract =
    act.contract?.number
      ? `договору № ${act.contract.number}${act.contract.signedAt ? ` от ${formatDate(act.contract.signedAt)}` : ""}`
      : "договору транспортной экспедиции";

  const ops = act.lines.filter((l) => l.lineKind !== "opening" && l.lineKind !== "closing");
  const opening = act.summary.openingBalance;
  const closing = act.summary.closingBalance;
  const period = `с ${formatDate(act.periodFrom)} по ${formatDate(act.periodTo)}`;

  const contentLeft = MARGIN;
  const contentRight = PAGE_W - MARGIN;
  const tableWidth = contentRight - contentLeft;
  const half = tableWidth / 2;
  const cols = [
    { key: "n", w: 24 },
    { key: "date", w: 54 },
    { key: "doc", w: 177 },
    { key: "debit", w: 69 },
    { key: "credit", w: 69 },
  ];

  let page = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - 22;

  const newPage = () => {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - 22;
    drawHeader(false);
  };

  const ensure = (h: number) => {
    if (y - h < 36) newPage();
  };

  const drawHeader = (first: boolean) => {
    drawText(page, font, "РУСИНВЕСТ", contentLeft, y, 8, BRAND);
    drawText(page, font, act.number || "", contentRight - font.widthOfTextAtSize(act.number || "", 8), y, 8, MUTED);
    y -= 14;
    if (first) {
      const title = "АКТ СВЕРКИ ВЗАИМНЫХ РАСЧЁТОВ";
      drawText(page, font, title, (PAGE_W - font.widthOfTextAtSize(title, 13)) / 2, y, 13);
      y -= 14;
      const sub = `за период ${period}`;
      drawText(page, font, sub, (PAGE_W - font.widthOfTextAtSize(sub, 10)) / 2, y, 10);
      y -= 12;
      const between = `между ${leftName} и ${rightName}`;
      for (const line of wrap(font, between, 9, tableWidth)) {
        drawText(page, font, line, (PAGE_W - font.widthOfTextAtSize(line, 9)) / 2, y, 9);
        y -= 12;
      }
      y -= 4;
      const intro = `Мы, нижеподписавшиеся, представители сторон составили настоящий акт сверки в том, что состояние взаимных расчётов по ${contract} следующее:`;
      for (const line of wrap(font, intro, 8, tableWidth)) {
        drawText(page, font, line, contentLeft, y, 8);
        y -= 11;
      }
      y -= 4;
      if (platform) {
        drawText(page, font, `Организация 1: ${partyLine(platform)}`, contentLeft, y, 7, MUTED);
        y -= 10;
      }
      if (carrier) {
        drawText(page, font, `Организация 2: ${partyLine(carrier)}`, contentLeft, y, 7, MUTED);
        y -= 12;
      }
    } else {
      y -= 4;
    }
  };

  const drawCell = (x: number, bottom: number, w: number, h: number, text: string, opts?: { align?: "left" | "right" | "center"; header?: boolean; bg?: ReturnType<typeof rgb>; size?: number }) => {
    page.drawRectangle({
      x,
      y: bottom,
      width: w,
      height: h,
      borderColor: BORDER,
      borderWidth: 0.4,
      color: opts?.bg,
    });
    const size = opts?.size ?? 7;
    const lines = wrap(font, text, size, w - 6);
    let ty = bottom + h - 10;
    for (const line of lines.slice(0, 3)) {
      let tx = x + 3;
      if (opts?.align === "right") tx = x + w - 3 - font.widthOfTextAtSize(line, size);
      if (opts?.align === "center") tx = x + (w - font.widthOfTextAtSize(line, size)) / 2;
      drawText(page, font, line, tx, ty, size, opts?.header ? INK : INK);
      ty -= size + 2;
    }
  };

  const drawSideHeaders = () => {
    const h = 28;
    ensure(h + 16);
    page.drawRectangle({ x: contentLeft, y: y - h, width: half, height: h, color: HEAD_BG, borderColor: BORDER, borderWidth: 0.4 });
    page.drawRectangle({ x: contentLeft + half, y: y - h, width: half, height: h, color: HEAD_BG, borderColor: BORDER, borderWidth: 0.4 });
    const l = `По данным ${leftName}`;
    const r = `По данным ${rightName}`;
    drawText(page, font, wrap(font, l, 7.5, half - 8)[0], contentLeft + 6, y - 12, 7.5);
    drawText(page, font, wrap(font, r, 7.5, half - 8)[0], contentLeft + half + 6, y - 12, 7.5);
    y -= h;
    const colH = 16;
    const headers = ["№", "Дата", "Документ", "Дебет", "Кредит"];
    for (let side = 0; side < 2; side += 1) {
      let x = contentLeft + side * half;
      headers.forEach((label, i) => {
        drawCell(x, y - colH, cols[i].w, colH, label, { header: true, bg: HEAD_BG, align: i >= 3 ? "right" : "center", size: 6.5 });
        x += cols[i].w;
      });
    }
    y -= colH;
  };

  drawHeader(true);
  drawSideHeaders();

  const drawPairRow = (
    n: string,
    date: string,
    leftDoc: string,
    leftDebit: string,
    leftCredit: string,
    rightDoc: string,
    rightDebit: string,
    rightCredit: string,
    bg?: ReturnType<typeof rgb>
  ) => {
    const leftLines = Math.max(wrap(font, leftDoc, 6.5, cols[2].w - 6).length, 1);
    const rightLines = Math.max(wrap(font, rightDoc, 6.5, cols[2].w - 6).length, 1);
    const h = Math.max(14, Math.max(leftLines, rightLines) * 9 + 4);
    ensure(h);
    const valuesL = [n, date, leftDoc, leftDebit, leftCredit];
    const valuesR = [n, date, rightDoc, rightDebit, rightCredit];
    let x = contentLeft;
    valuesL.forEach((v, i) => {
      drawCell(x, y - h, cols[i].w, h, v, { align: i >= 3 ? "right" : i === 0 || i === 1 ? "center" : "left", bg, size: 6.5 });
      x += cols[i].w;
    });
    x = contentLeft + half;
    valuesR.forEach((v, i) => {
      drawCell(x, y - h, cols[i].w, h, v, { align: i >= 3 ? "right" : i === 0 || i === 1 ? "center" : "left", bg, size: 6.5 });
      x += cols[i].w;
    });
    y -= h;
  };

  const openingLeftDebit = opening < 0 ? money(Math.abs(opening)) : "";
  const openingLeftCredit = opening > 0 ? money(opening) : opening === 0 ? money(0) : "";
  const openingRightDebit = opening > 0 ? money(opening) : opening === 0 ? money(0) : "";
  const openingRightCredit = opening < 0 ? money(Math.abs(opening)) : "";
  drawPairRow("", "", "Сальдо начальное", openingLeftDebit, openingLeftCredit, "Сальдо начальное", openingRightDebit, openingRightCredit, OPEN_BG);

  ops.forEach((op, idx) => {
    const docLabel = [
      DOCUMENT_TYPE_LABELS[op.documentType || ""] || op.documentType || "",
      op.documentNumber,
      op.description,
    ]
      .filter(Boolean)
      .join(" · ");
    drawPairRow(
      String(idx + 1),
      op.date ? formatDate(op.date) : "",
      docLabel,
      op.credit ? money(op.credit) : "",
      op.debit ? money(op.debit) : "",
      docLabel,
      op.debit ? money(op.debit) : "",
      op.credit ? money(op.credit) : ""
    );
  });

  drawPairRow(
    "",
    "",
    "Обороты за период",
    money(act.summary.paidAmount + Math.abs(Math.min(act.summary.adjustmentAmount, 0))),
    money(act.summary.accruedAmount),
    "Обороты за период",
    money(act.summary.accruedAmount),
    money(act.summary.paidAmount + Math.abs(Math.min(act.summary.adjustmentAmount, 0))),
    HEAD_BG
  );

  const closeLeftDebit = closing < 0 ? money(Math.abs(closing)) : "";
  const closeLeftCredit = closing > 0 ? money(closing) : closing === 0 ? money(0) : "";
  const closeRightDebit = closing > 0 ? money(closing) : closing === 0 ? money(0) : "";
  const closeRightCredit = closing < 0 ? money(Math.abs(closing)) : "";
  drawPairRow("", "", "Сальдо конечное", closeLeftDebit, closeLeftCredit, "Сальдо конечное", closeRightDebit, closeRightCredit, OPEN_BG);

  y -= 10;
  ensure(70);
  const conclusionRight =
    Math.abs(closing) < 0.005
      ? "задолженность отсутствует (взаиморасчёты закрыты)."
      : closing > 0
        ? `задолженность ${leftName} в пользу ${rightName} составляет ${money(closing)} руб. (${amountInWords(closing)}).`
        : `задолженность ${rightName} в пользу ${leftName} составляет ${money(Math.abs(closing))} руб. (${amountInWords(Math.abs(closing))}).`;
  for (const line of wrap(font, `По данным ${rightName}: ${conclusionRight}`, 8, tableWidth)) {
    ensure(12);
    drawText(page, font, line, contentLeft, y, 8);
    y -= 11;
  }
  y -= 4;
  const conclusionLeft =
    Math.abs(closing) < 0.005
      ? "задолженность отсутствует (взаиморасчёты закрыты)."
      : closing > 0
        ? `кредиторская задолженность перед ${rightName} составляет ${money(closing)} руб. (${amountInWords(closing)}).`
        : `дебиторская задолженность ${rightName} составляет ${money(Math.abs(closing))} руб. (${amountInWords(Math.abs(closing))}).`;
  for (const line of wrap(font, `По данным ${leftName}: ${conclusionLeft}`, 8, tableWidth)) {
    ensure(12);
    drawText(page, font, line, contentLeft, y, 8);
    y -= 11;
  }

  y -= 16;
  ensure(92);
  const signW = (tableWidth - 24) / 2;
  const signH = 88;
  const boxes = [
    { x: contentLeft, title: leftName, role1: "Генеральный директор", role2: "Главный бухгалтер" },
    { x: contentLeft + signW + 24, title: rightName, role1: "Генеральный директор", role2: "Главный бухгалтер" },
  ];
  for (const box of boxes) {
    page.drawRectangle({ x: box.x, y: y - signH, width: signW, height: signH, borderColor: BORDER, borderWidth: 0.5 });
    drawText(page, font, wrap(font, box.title, 8, signW - 16)[0], box.x + 8, y - 14, 8);
    drawText(page, font, box.role1, box.x + 8, y - 32, 7, MUTED);
    page.drawLine({ start: { x: box.x + 8, y: y - 48 }, end: { x: box.x + signW - 8, y: y - 48 }, thickness: 0.5, color: BORDER });
    drawText(page, font, box.role2, box.x + 8, y - 62, 7, MUTED);
    page.drawLine({ start: { x: box.x + 8, y: y - 78 }, end: { x: box.x + signW - 8, y: y - 78 }, thickness: 0.5, color: BORDER });
    drawText(page, font, "М.П.", box.x + signW - 36, y - signH + 8, 7, MUTED);
  }

  return doc.save();
}
