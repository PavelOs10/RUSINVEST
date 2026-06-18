import { readFile } from "fs/promises";
import path from "path";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatOrderRoute } from "@/lib/order-options";

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    const fontPath = path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf");
    cachedFontBytes = await readFile(fontPath);
  }
  return cachedFontBytes;
}

export function buildServiceDescription(params: {
  orderNumber: string;
  pickupCity: string;
  dropoffCity: string;
  portCode?: string | null;
  customsRegime?: string | null;
  customsAddress?: string | null;
  orderDirection?: string | null;
  driverName?: string | null;
  truckMakeModel?: string | null;
  truckNumber?: string | null;
  trailerNumber?: string | null;
}) {
  const route = formatOrderRoute({
    pickupCity: params.pickupCity,
    dropoffCity: params.dropoffCity,
    portCode: params.portCode,
    customsRegime: params.customsRegime,
    customsAddress: params.customsAddress,
    orderDirection: params.orderDirection,
  });
  const routeLong = `г ${params.pickupCity} (Краснодарский край), Россия - г ${params.dropoffCity} (Краснодарский край), Россия`;
  const driver = params.driverName || "—";
  const truck = params.truckMakeModel || "ТС";
  const truckPlate = params.truckNumber || "—";
  const trailerPlate = params.trailerNumber || "";
  const plates = trailerPlate ? `${truckPlate} / ${trailerPlate}` : truckPlate;

  return (
    `Транспортные услуги ${params.orderNumber}, маршрут: ${routeLong}, ` +
    `(${route}), водитель: ${driver}, авт.: ${truck}, г/н: ${plates}`
  );
}

export async function buildInvoicePdf(data: {
  title: string;
  invoiceNumber: string;
  updNumber?: string | null;
  amount: number;
  companyName: string;
  description: string;
  orderNumber?: string;
  dueDate?: Date | string | null;
  edoDeadline?: Date | string | null;
}) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const fontBytes = await getFontBytes();
  const font = await doc.embedFont(fontBytes);
  const fontBold = font;

  const page = doc.addPage([595, 842]);
  const margin = 50;
  let y = 780;

  const line = (text: string, size = 11, bold = false) => {
    const lines = wrapText(text, 495, size);
    for (const ln of lines) {
      page.drawText(ln, { x: margin, y, size, font: bold ? fontBold : font, color: rgb(0.1, 0.1, 0.1) });
      y -= size + 6;
    }
  };

  line(data.title, 16, true);
  y -= 8;
  line(`№ счёта: ${data.invoiceNumber}`, 12, true);
  if (data.updNumber) line(`УПД: ${data.updNumber}`);
  if (data.orderNumber) line(`Заявка: ${data.orderNumber}`);
  line(`Заказчик / исполнитель: ${data.companyName}`);
  y -= 6;
  line("Описание услуги:", 12, true);
  line(data.description, 10);
  y -= 10;
  line(`Сумма: ${formatCurrency(data.amount)}`, 14, true);
  if (data.edoDeadline) line(`Срок получения в ЭДО: ${formatDate(data.edoDeadline)}`);
  if (data.dueDate) line(`Срок оплаты: ${formatDate(data.dueDate)}`);
  line(`Дата формирования: ${formatDate(new Date())}`, 10);

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

function wrapText(text: string, maxWidth: number, fontSize: number) {
  const approxChar = fontSize * 0.5;
  const maxChars = Math.floor(maxWidth / approxChar);
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars) {
      if (cur) lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
