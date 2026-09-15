import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, PDFFont, PDFImage, PDFPage, PDFString, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { formatDate } from "@/lib/utils";
import { amountInWords, pluralForm } from "@/lib/number-to-words";
import { encodeQrMatrix, PLATFORM_QR_URL } from "@/lib/qr-code";

export { buildServiceDescription } from "@/lib/service-description";
export type { ServiceDescription, ServiceDescriptionInput } from "@/lib/service-description";

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    const fontPath = path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf");
    try {
      cachedFontBytes = await readFile(fontPath);
    } catch {
      throw new Error("Не найден шрифт для генерации PDF (public/fonts/NotoSans-Regular.ttf)");
    }
  }
  return cachedFontBytes;
}

async function readOptionalFile(relativePath?: string | null) {
  if (!relativePath) return null;
  try {
    return await readFile(path.join(process.cwd(), relativePath));
  } catch {
    return null;
  }
}

const MONTHS_GENITIVE = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

function formatLongDate(value: Date | string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getDate()} ${MONTHS_GENITIVE[date.getMonth()]} ${date.getFullYear()}`;
}

function formatMoney(value: number) {
  const safe = Number.isFinite(value) ? value : 0;
  return safe
    .toFixed(2)
    .replace(".", ",")
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

export type DocumentParty = {
  name: string;
  inn?: string | null;
  kpp?: string | null;
  address?: string | null;
  phone?: string | null;
};

export type BankRequisites = {
  bankName?: string | null;
  bik?: string | null;
  correspondentAccount?: string | null;
  account?: string | null;
};

export type InvoiceLineItem = {
  name: string;
  quantity: number;
  unit: string;
  price: number;
  amount: number;
};

export type InvoiceDocumentInput = {
  /** invoice | act | upd | factura | attorney */
  documentKind: string;
  title: string;
  documentNumber: string;
  documentDate: Date | string;
  performer: DocumentParty;
  customer: DocumentParty;
  items: InvoiceLineItem[];
  /** Ставка НДС из формы оплаты заявки. `null` — без НДС. */
  vatRate: number | null;
  vatAmount: number;
  total: number;
  bank?: BankRequisites | null;
  orderNumber?: string | null;
  dueDate?: Date | string | null;
  edoDeadline?: Date | string | null;
  /** Путь к логотипу относительно корня проекта. */
  logoPath?: string | null;
  /** Путь к сканированной печати. Если файла нет — печать не рисуется. */
  stampPath?: string | null;
  signerName?: string | null;
  contactLine?: string | null;
  /** Договор / основание документа (правки 3, окно «Создание документа»). */
  contractBasis?: string | null;
  /** Только для счёта: получатель платежа и назначение платежа. */
  paymentRecipient?: string | null;
  paymentPurpose?: string | null;
  /** Только для акта: период оказания услуг и содержание работ. */
  servicePeriod?: string | null;
  workContent?: string | null;
  comment?: string | null;
};

/**
 * Снимок полей окна «Создание документа» (Invoice.payload). Печатная форма
 * строится из него, поэтому правки заказчика не перезаписываются данными рейса.
 */
export type InvoiceDocumentPayload = {
  documentKind?: string | null;
  title?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  customerName?: string | null;
  customerInn?: string | null;
  customerKpp?: string | null;
  customerAddress?: string | null;
  contractBasis?: string | null;
  /** Наименование услуги — редактируемая строка таблицы документа. */
  serviceName?: string | null;
  route?: string | null;
  vehicle?: string | null;
  driver?: string | null;
  containerNumber?: string | null;
  quantity?: number | null;
  unit?: string | null;
  price?: number | null;
  amount?: number | null;
  vatRate?: number | null;
  vatAmount?: number | null;
  total?: number | null;
  dueDate?: string | null;
  comment?: string | null;
  bank?: BankRequisites | null;
  paymentRecipient?: string | null;
  paymentPurpose?: string | null;
  servicePeriod?: string | null;
  workContent?: string | null;
};

export const DOCUMENT_TITLES: Record<string, string> = {
  invoice: "Счёт на оплату",
  act: "Акт оказания услуг",
  upd: "Универсальный передаточный документ",
  factura: "Счёт-фактура",
  attorney: "Доверенность",
  carrier_invoice: "Счёт на оплату перевозчику",
};

export type DocumentCompanyRef = {
  id?: string | null;
  companyName: string;
  inn?: string | null;
  kpp?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  contactPerson?: string | null;
};

export type DocumentComposeInput = {
  documentKind: string;
  customTitle?: string | null;
  documentNumber: string;
  documentDate: Date | string;
  performer: DocumentCompanyRef;
  customer: DocumentParty;
  serviceName: string;
  amount: number;
  vatRate: number | null;
  vatAmount: number;
  orderNumber?: string | null;
  dueDate?: Date | string | null;
  edoDeadline?: Date | string | null;
  bank?: BankRequisites | null;
};

/** Живые данные рейса → входные данные печатной формы (до наложения снимка). */
export function composeDocumentInput(src: DocumentComposeInput): InvoiceDocumentInput {
  return {
    documentKind: src.documentKind,
    title: src.customTitle || DOCUMENT_TITLES[src.documentKind] || DOCUMENT_TITLES.invoice,
    documentNumber: src.documentNumber,
    documentDate: src.documentDate,
    performer: {
      name: src.performer.companyName,
      inn: src.performer.inn,
      kpp: src.performer.kpp,
      address: src.performer.address,
      phone: src.performer.phone,
    },
    customer: src.customer,
    items: [
      {
        name: src.serviceName,
        quantity: 1,
        unit: "усл.",
        price: src.amount,
        amount: src.amount,
      },
    ],
    vatRate: src.vatRate,
    vatAmount: src.vatAmount,
    total: src.amount,
    bank: src.bank ?? null,
    orderNumber: src.orderNumber,
    dueDate: src.dueDate,
    edoDeadline: src.edoDeadline,
    logoPath: src.performer.id ? `public/logos/carriers/${src.performer.id}.png` : null,
    stampPath: src.performer.id ? `public/stamps/${src.performer.id}.png` : null,
    signerName: src.performer.contactPerson,
    contactLine: [src.performer.phone, src.performer.email].filter(Boolean).join("  "),
    contractBasis: src.orderNumber ? `Договор-заявка № ${src.orderNumber}` : null,
    paymentRecipient: src.performer.companyName || null,
    paymentPurpose: src.orderNumber
      ? `Оплата за транспортные услуги по заявке № ${src.orderNumber}`
      : "Оплата за транспортные услуги",
  };
}

/** Prisma отдаёт Json как unknown — приводим к снимку, не доверяя содержимому. */
export function parseDocumentPayload(value: unknown): InvoiceDocumentPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as InvoiceDocumentPayload;
}

function pickText(value: unknown, fallback: string | null | undefined) {
  const text = String(value ?? "").trim();
  return text || fallback || null;
}

function pickNumber(value: unknown, fallback: number) {
  const num = typeof value === "number" ? value : Number(String(value ?? "").replace(",", "."));
  return Number.isFinite(num) ? num : fallback;
}

/** Снимок перекрывает живые данные рейса: правки в документе не «уезжают». */
export function applyDocumentPayload(
  base: InvoiceDocumentInput,
  payload?: InvoiceDocumentPayload | null
): InvoiceDocumentInput {
  if (!payload) return base;

  const baseItem = base.items[0];
  const price = pickNumber(payload.price, baseItem?.price ?? base.total);
  const quantity = pickNumber(payload.quantity, baseItem?.quantity ?? 1);
  const amount = pickNumber(payload.amount, Math.round(price * quantity * 100) / 100);
  const total = pickNumber(payload.total, amount || base.total);
  const vatRate =
    payload.vatRate === undefined
      ? base.vatRate
      : payload.vatRate === null || String(payload.vatRate) === ""
        ? null
        : pickNumber(payload.vatRate, base.vatRate ?? 0);

  return {
    ...base,
    title: pickText(payload.title, base.title) || base.title,
    documentNumber: pickText(payload.documentNumber, base.documentNumber) || base.documentNumber,
    documentDate: payload.documentDate ? new Date(payload.documentDate) : base.documentDate,
    customer: {
      ...base.customer,
      name: pickText(payload.customerName, base.customer.name) || base.customer.name,
      inn: pickText(payload.customerInn, base.customer.inn),
      kpp: pickText(payload.customerKpp, base.customer.kpp),
      address: pickText(payload.customerAddress, base.customer.address),
    },
    items: [
      {
        name: pickText(payload.serviceName, baseItem?.name) || "Транспортные услуги",
        quantity,
        unit: pickText(payload.unit, baseItem?.unit) || "усл.",
        price,
        amount: amount || price * quantity,
      },
      ...base.items.slice(1),
    ],
    vatRate,
    vatAmount: pickNumber(payload.vatAmount, base.vatAmount),
    total,
    bank: payload.bank ?? base.bank,
    dueDate: payload.dueDate ? new Date(payload.dueDate) : base.dueDate,
    contractBasis: pickText(payload.contractBasis, base.contractBasis),
    paymentRecipient: pickText(payload.paymentRecipient, base.paymentRecipient),
    paymentPurpose: pickText(payload.paymentPurpose, base.paymentPurpose),
    servicePeriod: pickText(payload.servicePeriod, base.servicePeriod),
    workContent: pickText(payload.workContent, base.workContent),
    comment: pickText(payload.comment, base.comment),
  };
}

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
/** Одинаковые поля слева и справа — иначе таблица «плывёт» при печати. */
const MARGIN = 40;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const HEADER_RESERVE = 24;
const FOOTER_RESERVE = 96;
const INK = rgb(0.08, 0.08, 0.1);
const MUTED = rgb(0.35, 0.35, 0.4);
const BORDER = rgb(0.72, 0.72, 0.74);
const LIGHT_GRAY = rgb(0.94, 0.94, 0.95);
const BRAND_RED = rgb(139 / 255, 30 / 255, 30 / 255);
const FOOTER_SITE = "rsnvs.ru";
const FOOTER_PHONE = "8-800-234-86-88";
const FOOTER_TAGLINE = "ДАЛЬШЕ - БОЛЬШЕ";
const QR_BOX_TITLE = "Перейдите на платформу РУСИНВЕСТ";
const QR_BOX_HINT = "Отсканируйте QR-код, чтобы открыть заявку и увидеть данные";
/** Правки 3: в шапке справа — отметка платформы, слева остаётся исполнитель. */
const HEADER_PLATFORM_NOTE = "Сформировано на платформе РУСИНВЕСТ";

/** pdf-lib не умеет рендерить управляющие символы. */
function sanitize(text: unknown) {
  return String(text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ");
}

function drawQrMatrix(
  page: PDFPage,
  matrix: boolean[][],
  x: number,
  y: number,
  module: number,
  quiet = 2
) {
  const n = matrix.length;
  const size = (n + quiet * 2) * module;
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (!matrix[r][c]) continue;
      page.drawRectangle({
        x: x + (c + quiet) * module,
        y: y + (n - 1 - r + quiet) * module,
        width: module,
        height: module,
        color: INK,
      });
    }
  }
  return size;
}

class Writer {
  page: PDFPage;
  y: number;

  constructor(
    private doc: PDFDocument,
    private font: PDFFont,
    private logo: PDFImage | null,
    private performerName: string,
    private qrMatrix: boolean[][] | null,
    private qrImage: PDFImage | null,
    private platformLogo: PDFImage | null
  ) {
    this.page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    this.paintLockedChrome();
    this.y = PAGE_HEIGHT - MARGIN - HEADER_RESERVE;
  }

  width(text: string, size: number) {
    return this.font.widthOfTextAtSize(sanitize(text), size);
  }

  /** Шапка — только бренд перевозчика. Подвал — баннер РУСИНВЕСТ. */
  paintLockedChrome() {
    const headerTop = PAGE_HEIGHT - 18;
    let nameLeft = MARGIN;
    if (this.logo) {
      const markHeight = 16;
      const scaled = this.logo.scale(markHeight / this.logo.height);
      this.page.drawImage(this.logo, {
        x: MARGIN,
        y: headerTop - scaled.height + 6,
        width: scaled.width,
        height: scaled.height,
      });
      nameLeft = MARGIN + scaled.width + 8;
    }
    const noteSize = 7;
    const noteWidth = this.width(HEADER_PLATFORM_NOTE, noteSize);
    this.page.drawText(HEADER_PLATFORM_NOTE, {
      x: PAGE_WIDTH - MARGIN - noteWidth,
      y: headerTop + 1,
      size: noteSize,
      font: this.font,
      color: MUTED,
    });

    const name = sanitize(this.performerName) || "Исполнитель";
    const nameSize = 9.5;
    const maxNameWidth = CONTENT_WIDTH - (nameLeft - MARGIN) - noteWidth - 10;
    const drawnName = this.width(name, nameSize) > maxNameWidth ? `${name.slice(0, 40)}...` : name;
    this.page.drawText(drawnName, {
      x: nameLeft,
      y: headerTop,
      size: nameSize,
      font: this.font,
      color: INK,
    });
    this.page.drawLine({
      start: { x: MARGIN, y: headerTop - 10 },
      end: { x: PAGE_WIDTH - MARGIN, y: headerTop - 10 },
      thickness: 0.7,
      color: BORDER,
    });

    this.paintPlatformFooter();
  }

  private addUriLink(x: number, y: number, w: number, h: number, uri: string) {
    try {
      const annot = this.doc.context.register(
        this.doc.context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [x, y, x + w, y + h],
          Border: [0, 0, 0],
          A: { Type: "Action", S: "URI", URI: PDFString.of(uri) },
        })
      );
      this.page.node.addAnnot(annot);
    } catch {
      /* PDF без кликабельной ссылки всё равно содержит QR на платформу */
    }
  }

  private paintPlatformFooter() {
    const left = MARGIN;
    const right = PAGE_WIDTH - MARGIN;
    const wedgeH = 10;
    const bannerTop = FOOTER_RESERVE - 2;
    const bannerBottom = wedgeH + 8;
    const wordY = bannerBottom + 38;

    this.page.drawLine({
      start: { x: left, y: bannerTop + 2 },
      end: { x: right, y: bannerTop + 2 },
      thickness: 0.45,
      color: BORDER,
    });

    let brandRight = left;
    if (this.platformLogo) {
      const markH = 28;
      const scaled = this.platformLogo.scale(markH / this.platformLogo.height);
      this.page.drawImage(this.platformLogo, {
        x: left,
        y: wordY - 6,
        width: scaled.width,
        height: scaled.height,
      });
      brandRight = left + scaled.width;
    } else {
      this.page.drawText("РУСИНВЕСТ", { x: left, y: wordY, size: 12, font: this.font, color: BRAND_RED });
      brandRight = left + this.width("РУСИНВЕСТ", 12);
      this.page.drawText(FOOTER_TAGLINE, {
        x: left,
        y: wordY - 12,
        size: 6,
        font: this.font,
        color: INK,
      });
    }

    const midX = Math.max(left + 132, brandRight + 10);
    this.page.drawLine({
      start: { x: midX, y: bannerBottom + 10 },
      end: { x: midX, y: bannerTop - 6 },
      thickness: 0.7,
      color: BRAND_RED,
    });

    const contactX = midX + 12;
    const siteY = wordY + 4;
    const iconR = 5.8;
    // Глобус — контур, без заливки-кругляшка
    this.page.drawCircle({
      x: contactX + iconR,
      y: siteY + 2,
      size: iconR,
      borderColor: BRAND_RED,
      borderWidth: 1.15,
      color: rgb(1, 1, 1),
    });
    this.page.drawLine({
      start: { x: contactX + 1.6, y: siteY + 2 },
      end: { x: contactX + iconR * 2 - 1.6, y: siteY + 2 },
      thickness: 0.7,
      color: BRAND_RED,
    });
    this.page.drawLine({
      start: { x: contactX + iconR, y: siteY + 2 - iconR + 0.6 },
      end: { x: contactX + iconR, y: siteY + 2 + iconR - 0.6 },
      thickness: 0.7,
      color: BRAND_RED,
    });
    this.page.drawText(FOOTER_SITE, {
      x: contactX + iconR * 2 + 6,
      y: siteY,
      size: 8.5,
      font: this.font,
      color: INK,
    });
    this.addUriLink(contactX, siteY - 4, 110, 16, PLATFORM_QR_URL);

    const phoneY = siteY - 17;
    // Трубка телефона — контур, не залитый кружок
    this.page.drawSvgPath(
      `M ${contactX + 1.2} ${phoneY + 1.2} C ${contactX + 0.4} ${phoneY + 3.4}, ${contactX + 1.6} ${phoneY + 6.2}, ${contactX + 3.8} ${phoneY + 8.4} C ${contactX + 6} ${phoneY + 10.6}, ${contactX + 8.8} ${phoneY + 11.8}, ${contactX + 11} ${phoneY + 11} L ${contactX + 9.4} ${phoneY + 8.2} C ${contactX + 8.2} ${phoneY + 8.6}, ${contactX + 6.4} ${phoneY + 7.6}, ${contactX + 5} ${phoneY + 6.2} C ${contactX + 3.6} ${phoneY + 4.8}, ${contactX + 2.6} ${phoneY + 3}, ${contactX + 3} ${phoneY + 1.8} Z`,
      { borderColor: BRAND_RED, borderWidth: 1.05, color: rgb(1, 1, 1) }
    );
    this.page.drawText(FOOTER_PHONE, {
      x: contactX + iconR * 2 + 6,
      y: phoneY,
      size: 8.5,
      font: this.font,
      color: INK,
    });
    this.addUriLink(contactX, phoneY - 4, 120, 16, `tel:+78002348688`);

    const boxW = 228;
    const boxH = 56;
    const boxX = right - boxW;
    const boxY = bannerBottom + 8;
    this.page.drawRectangle({
      x: boxX,
      y: boxY,
      width: boxW,
      height: boxH,
      color: LIGHT_GRAY,
      borderColor: BORDER,
      borderWidth: 0.5,
    });

    const qrSize = 48;
    const qrX = boxX + boxW - qrSize - 4;
    const qrY = boxY + (boxH - qrSize) / 2;
    if (this.qrImage) {
      this.page.drawImage(this.qrImage, { x: qrX, y: qrY, width: qrSize, height: qrSize });
    } else if (this.qrMatrix) {
      drawQrMatrix(this.page, this.qrMatrix, qrX, qrY, qrSize / (this.qrMatrix.length + 2), 1);
    } else {
      this.page.drawRectangle({
        x: qrX,
        y: qrY,
        width: qrSize,
        height: qrSize,
        borderColor: INK,
        borderWidth: 0.8,
        color: rgb(1, 1, 1),
      });
      this.page.drawText("QR", {
        x: qrX + 14,
        y: qrY + 20,
        size: 9,
        font: this.font,
        color: MUTED,
      });
    }
    this.addUriLink(qrX, qrY, qrSize, qrSize, PLATFORM_QR_URL);

    const textX = boxX + 8;
    const textW = boxW - 62;
    const titleLines = this.wrap(QR_BOX_TITLE, textW, 6.5);
    titleLines.forEach((line, i) => {
      this.page.drawText(line, {
        x: textX,
        y: boxY + 40 - i * 8,
        size: 6.5,
        font: this.font,
        color: BRAND_RED,
      });
    });
    const hintLines = this.wrap(QR_BOX_HINT, textW, 6);
    hintLines.forEach((line, i) => {
      this.page.drawText(line, {
        x: textX,
        y: boxY + 22 - i * 8,
        size: 6,
        font: this.font,
        color: INK,
      });
    });

    this.page.drawRectangle({
      x: 0,
      y: 0,
      width: PAGE_WIDTH,
      height: wedgeH,
      color: INK,
    });
    const splitX = PAGE_WIDTH * 0.38;
    const skew = 18;
    this.page.drawSvgPath(
      `M 0 0 L ${splitX} 0 L ${splitX + skew} ${wedgeH} L 0 ${wedgeH} Z`,
      { color: BRAND_RED }
    );
  }

  ensure(height: number) {
    if (this.y - height < FOOTER_RESERVE + 8) {
      this.page = this.doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      this.paintLockedChrome();
      this.y = PAGE_HEIGHT - MARGIN - HEADER_RESERVE;
    }
  }

  /** Полужирный имитируется повторной отрисовкой со сдвигом: в проекте один шрифт. */
  text(
    value: string,
    opts: { x?: number; y?: number; size?: number; bold?: boolean; color?: typeof INK; align?: "left" | "center" | "right"; maxWidth?: number } = {}
  ) {
    const size = opts.size ?? 9;
    const clean = sanitize(value);
    const y = opts.y ?? this.y;
    const boxLeft = opts.x ?? MARGIN;
    const boxWidth = opts.maxWidth ?? PAGE_WIDTH - MARGIN - boxLeft;
    let x = boxLeft;
    if (opts.align === "center") x = boxLeft + (boxWidth - this.width(clean, size)) / 2;
    if (opts.align === "right") x = boxLeft + boxWidth - this.width(clean, size);
    const color = opts.color ?? INK;
    this.page.drawText(clean, { x, y, size, font: this.font, color });
    if (opts.bold) {
      this.page.drawText(clean, { x: x + 0.35, y, size, font: this.font, color });
    }
    return size;
  }

  wrap(value: string, maxWidth: number, size: number) {
    const words = sanitize(value).split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (this.width(candidate, size) > maxWidth && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [""];
  }

  paragraph(
    value: string,
    opts: { x?: number; size?: number; bold?: boolean; color?: typeof INK; align?: "left" | "center" | "right"; maxWidth?: number; leading?: number } = {}
  ) {
    const size = opts.size ?? 9;
    const x = opts.x ?? MARGIN;
    const maxWidth = opts.maxWidth ?? PAGE_WIDTH - MARGIN - x;
    const leading = opts.leading ?? size + 3;
    for (const line of this.wrap(value, maxWidth, size)) {
      this.ensure(leading);
      this.text(line, { ...opts, x, size, maxWidth, y: this.y });
      this.y -= leading;
    }
  }

  line(x1: number, x2: number, y: number, thickness = 0.7, color = BORDER) {
    this.page.drawLine({ start: { x: x1, y }, end: { x: x2, y }, thickness, color });
  }

  rect(x: number, y: number, width: number, height: number) {
    this.page.drawRectangle({ x, y, width, height, borderColor: BORDER, borderWidth: 0.7 });
  }
}

function partyLines(party: DocumentParty) {
  const requisites = [
    party.inn ? `ИНН ${party.inn}` : "",
    party.kpp ? `КПП ${party.kpp}` : "",
    party.address || "",
    party.phone ? `тел.: ${party.phone}` : "",
  ].filter(Boolean);
  return {
    name: party.name || "—",
    requisites: requisites.length ? requisites.join(", ") : "Реквизиты не заполнены в карточке организации",
    missing: requisites.length === 0,
  };
}

function drawPartiesRow(w: Writer, performer: DocumentParty, customer: DocumentParty) {
  const gap = 16;
  const colW = (CONTENT_WIDTH - gap) / 2;
  const left = partyLines(performer);
  const right = partyLines(customer);
  const nameSize = 10;
  const reqSize = 8;
  const leftName = w.wrap(left.name, colW, nameSize);
  const rightName = w.wrap(right.name, colW, nameSize);
  const leftReq = w.wrap(left.requisites, colW, reqSize);
  const rightReq = w.wrap(right.requisites, colW, reqSize);
  const blockH = 14 + Math.max(leftName.length, rightName.length) * 13 + Math.max(leftReq.length, rightReq.length) * 11 + 8;
  w.ensure(blockH);
  const top = w.y;
  w.text("ИСПОЛНИТЕЛЬ", { x: MARGIN, y: top, size: 8, bold: true, color: MUTED, maxWidth: colW });
  w.text("ЗАКАЗЧИК", { x: MARGIN + colW + gap, y: top, size: 8, bold: true, color: MUTED, maxWidth: colW });
  let nameY = top - 14;
  const nameRows = Math.max(leftName.length, rightName.length);
  for (let i = 0; i < nameRows; i += 1) {
    if (leftName[i]) w.text(leftName[i], { x: MARGIN, y: nameY, size: nameSize, bold: true, maxWidth: colW });
    if (rightName[i]) w.text(rightName[i], { x: MARGIN + colW + gap, y: nameY, size: nameSize, bold: true, maxWidth: colW });
    nameY -= 13;
  }
  let reqY = nameY - 2;
  const reqRows = Math.max(leftReq.length, rightReq.length);
  for (let i = 0; i < reqRows; i += 1) {
    if (leftReq[i]) {
      w.text(leftReq[i], { x: MARGIN, y: reqY, size: reqSize, color: left.missing ? MUTED : INK, maxWidth: colW });
    }
    if (rightReq[i]) {
      w.text(rightReq[i], {
        x: MARGIN + colW + gap,
        y: reqY,
        size: reqSize,
        color: right.missing ? MUTED : INK,
        maxWidth: colW,
      });
    }
    reqY -= 11;
  }
  w.y = reqY - 6;
}

/** Дополнительные поля документа: «Основание», «Период», «Содержание работ». */
function drawMetaRows(w: Writer, rows: Array<[string, string]>) {
  const filled = rows.filter(([, value]) => String(value || "").trim());
  if (!filled.length) return;
  const labelWidth = 118;
  for (const [label, value] of filled) {
    const lines = w.wrap(value, CONTENT_WIDTH - labelWidth, 8);
    w.ensure(lines.length * 11 + 2);
    const top = w.y;
    w.text(label, { x: MARGIN, y: top, size: 8, color: MUTED, maxWidth: labelWidth - 6 });
    lines.forEach((line, i) => {
      w.text(line, { x: MARGIN + labelWidth, y: top - i * 11, size: 8, maxWidth: CONTENT_WIDTH - labelWidth });
    });
    w.y = top - lines.length * 11;
  }
  w.y -= 4;
}

const COL_INDEX = { key: "index", label: "№", width: 24, align: "center" as const };
const COL_QTY = { key: "quantity", label: "Кол-во", width: 44, align: "center" as const };
const COL_UNIT = { key: "unit", label: "Ед. изм.", width: 44, align: "center" as const };
const COL_PRICE = { key: "price", label: "Цена", width: 72, align: "right" as const };
const COL_AMOUNT = { key: "amount", label: "Сумма", width: 72, align: "right" as const };
const COL_NAME_WIDTH =
  CONTENT_WIDTH - COL_INDEX.width - COL_QTY.width - COL_UNIT.width - COL_PRICE.width - COL_AMOUNT.width;
const COLUMNS = [
  COL_INDEX,
  { key: "name", label: "Наименование работ, услуг", width: COL_NAME_WIDTH, align: "left" as const },
  COL_QTY,
  COL_UNIT,
  COL_PRICE,
  COL_AMOUNT,
];

function drawItemsTable(w: Writer, items: InvoiceLineItem[]) {
  const headerHeight = 22;
  w.ensure(headerHeight + 30);
  let top = w.y;

  const drawHeader = () => {
    let x = MARGIN;
    for (const col of COLUMNS) {
      w.rect(x, top - headerHeight, col.width, headerHeight);
      const lines = w.wrap(col.label, col.width - 6, 7.5);
      lines.forEach((line, i) => {
        w.text(line, {
          x: x + 3,
          y: top - 10 - i * 9 - (lines.length > 1 ? 0 : 2),
          size: 7.5,
          bold: true,
          align: col.align === "left" ? "center" : col.align,
          maxWidth: col.width - 6,
        });
      });
      x += col.width;
    }
    top -= headerHeight;
  };

  drawHeader();

  items.forEach((item, index) => {
    const nameColumn = COLUMNS[1];
    const nameLines = w.wrap(item.name, nameColumn.width - 8, 7.5);
    const rowHeight = Math.max(20, nameLines.length * 9 + 8);
    if (top - rowHeight < FOOTER_RESERVE + 8) {
      w.y = top;
      w.ensure(PAGE_HEIGHT);
      top = w.y;
      drawHeader();
    }
    const values: Record<string, string> = {
      index: String(index + 1),
      name: "",
      quantity: String(item.quantity),
      unit: item.unit,
      price: formatMoney(item.price),
      amount: formatMoney(item.amount),
    };
    let x = MARGIN;
    for (const col of COLUMNS) {
      w.rect(x, top - rowHeight, col.width, rowHeight);
      if (col.key === "name") {
        nameLines.forEach((line, i) => {
          w.text(line, { x: x + 4, y: top - 12 - i * 9, size: 7.5, maxWidth: col.width - 8 });
        });
      } else {
        w.text(values[col.key], {
          x: x + 3,
          y: top - rowHeight / 2 - 3,
          size: 8,
          align: col.align,
          maxWidth: col.width - 6,
        });
      }
      x += col.width;
    }
    top -= rowHeight;
  });

  w.y = top - 8;
}

export async function buildInvoicePdf(data: InvoiceDocumentInput) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });

  const isAct = data.documentKind === "act" || data.documentKind === "upd";

  let logo: PDFImage | null = null;
  // В шапке только логотип исполнителя (перевозчика). Файлы платформы сюда не подставляем.
  const logoBytes = await readOptionalFile(data.logoPath);
  if (logoBytes) {
    try {
      logo = await doc.embedPng(logoBytes);
    } catch {
      try {
        logo = await doc.embedJpg(logoBytes);
      } catch {
        logo = null;
      }
    }
  }

  let qrMatrix: boolean[][] | null = null;
  try {
    qrMatrix = encodeQrMatrix(PLATFORM_QR_URL);
  } catch {
    qrMatrix = null;
  }

  let qrImage: PDFImage | null = null;
  const qrBytes = await readOptionalFile("public/logos/rusinvest-qr.png");
  if (qrBytes) {
    try {
      qrImage = await doc.embedPng(qrBytes);
    } catch {
      qrImage = null;
    }
  }

  let platformLogo: PDFImage | null = null;
  const brandBytes =
    (await readOptionalFile("public/logos/logo-dark.png")) ||
    (await readOptionalFile("public/logos/rusinvest-logo.png"));
  if (brandBytes) {
    try {
      platformLogo = await doc.embedPng(brandBytes);
    } catch {
      platformLogo = null;
    }
  }

  const w = new Writer(doc, font, logo, data.performer.name, qrMatrix, qrImage, platformLogo);

  const titleLine = `${data.title} №${data.documentNumber} от ${formatLongDate(data.documentDate)}${isAct ? "" : " г."}`;
  w.paragraph(titleLine, { align: "center", size: 14, bold: true, maxWidth: CONTENT_WIDTH, leading: 18 });
  w.y -= 8;

  drawPartiesRow(w, data.performer, data.customer);
  w.y -= 4;

  drawMetaRows(w, [
    ["Основание", data.contractBasis || ""],
    ["Период оказания услуг", isAct ? data.servicePeriod || "" : ""],
    ["Содержание работ", isAct ? data.workContent || "" : ""],
  ]);

  drawItemsTable(w, data.items);

  const totalsLeft = MARGIN + CONTENT_WIDTH - 236;
  w.ensure(48);
  w.text("Итого:", { x: totalsLeft, size: 9, bold: true, align: "right", maxWidth: 148 });
  w.text(formatMoney(data.total), { x: totalsLeft + 150, size: 9, bold: true, align: "right", maxWidth: 82 });
  w.y -= 13;
  const vatLabel =
    data.vatRate == null
      ? "Без НДС:"
      : isAct
        ? `Сумма НДС ${data.vatRate}%:`
        : `В т.ч. НДС (${data.vatRate}%):`;
  w.text(vatLabel, { x: totalsLeft, size: 9, bold: true, align: "right", maxWidth: 148 });
  w.text(data.vatRate == null ? "—" : formatMoney(data.vatAmount), {
    x: totalsLeft + 150,
    size: 9,
    bold: true,
    align: "right",
    maxWidth: 82,
  });
  w.y -= 20;

  const itemsWord = pluralForm(data.items.length, ["наименование", "наименования", "наименований"]);
  if (isAct) {
    w.paragraph(`Всего оказано услуг ${data.items.length}, на сумму ${formatMoney(data.total)} руб.`, { size: 8.5 });
    const vatWords =
      data.vatRate == null
        ? "без НДС"
        : `в т.ч.: НДС — ${amountInWords(data.vatAmount)}`;
    w.paragraph(`Всего оказано услуг на сумму: ${amountInWords(data.total)}, ${vatWords}`, {
      size: 9,
      bold: true,
      leading: 13,
    });
    w.y -= 8;
    w.paragraph(
      "Вышеперечисленные услуги выполнены полностью и в срок. Заказчик претензий по объёму, качеству и срокам оказания услуг не имеет.",
      { size: 8.5, color: MUTED, leading: 12 }
    );
  } else {
    w.paragraph(`Всего ${itemsWord} ${data.items.length}, на сумму ${formatMoney(data.total)} руб.`, { size: 8.5 });
    w.paragraph(amountInWords(data.total), { size: 10, bold: true, leading: 14 });
  }

  const footnotes = [
    data.orderNumber ? `Основание: заявка ${data.orderNumber}` : "",
    data.dueDate ? `Срок оплаты: ${formatDate(data.dueDate)}` : "",
    data.edoDeadline ? `Срок получения в ЭДО: ${formatDate(data.edoDeadline)}` : "",
  ].filter(Boolean);
  if (footnotes.length) {
    w.y -= 6;
    w.paragraph(footnotes.join(" · "), { size: 8, color: MUTED, leading: 11 });
  }
  if (data.comment) {
    w.y -= 2;
    w.paragraph(`Комментарий: ${data.comment}`, { size: 8, color: MUTED, leading: 11 });
  }

  w.y -= 24;
  w.ensure(90);
  w.line(MARGIN, PAGE_WIDTH - MARGIN, w.y, 1.2, BRAND_RED);
  w.y -= 22;

  const signatureY = w.y;
  const signer = data.signerName || "";
  if (isAct) {
    w.text("Исполнитель", { x: MARGIN, y: signatureY, size: 9, bold: true });
    w.line(MARGIN + 78, MARGIN + 250, signatureY - 2);
    w.text("Заказчик", { x: MARGIN + 300, y: signatureY, size: 9, bold: true });
    w.line(MARGIN + 360, PAGE_WIDTH - MARGIN, signatureY - 2);
    if (signer) {
      w.text("Руководитель", { x: MARGIN + 100, y: signatureY - 14, size: 7.5, color: MUTED });
      w.text(signer, { x: MARGIN + 100, y: signatureY - 24, size: 7.5, color: MUTED });
    }
  } else {
    w.text("Руководитель", { x: MARGIN, y: signatureY, size: 9, bold: true });
    w.line(MARGIN + 78, MARGIN + 230, signatureY - 2);
    w.text("Бухгалтер", { x: MARGIN + 300, y: signatureY, size: 9, bold: true });
    w.line(MARGIN + 360, PAGE_WIDTH - MARGIN, signatureY - 2);
    if (signer) {
      w.text(signer, { x: MARGIN + 150, y: signatureY - 12, size: 7.5, align: "right", maxWidth: 80, color: MUTED });
      w.text(signer, { x: PAGE_WIDTH - MARGIN - 90, y: signatureY - 12, size: 7.5, align: "right", maxWidth: 90, color: MUTED });
    }
  }

  // Печать ставится только при наличии реального файла скана — фейковую не рисуем.
  const stampBytes = await readOptionalFile(data.stampPath);
  if (stampBytes) {
    try {
      const stamp = await doc.embedPng(stampBytes);
      const scaled = stamp.scale(130 / stamp.width);
      w.page.drawImage(stamp, {
        x: MARGIN + 60,
        y: signatureY - scaled.height + 20,
        width: scaled.width,
        height: scaled.height,
        opacity: 0.9,
      });
    } catch {
      // Некорректный файл печати молча пропускаем.
    }
  }

  w.y = signatureY - 44;
  if (!stampBytes) {
    w.paragraph("Печать организации не загружена — документ действителен с оригинальной подписью и печатью.", {
      size: 7,
      color: MUTED,
      leading: 10,
    });
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
