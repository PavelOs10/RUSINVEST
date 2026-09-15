import JSZip from "jszip";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "fs/promises";
import path from "path";

export type TripExportRow = {
  status: string;
  source: string;
  number: string;
  pickupDate: string;
  customer: string;
  route: string;
  driver: string;
  vehicle: string;
  cost: string;
  dueDate: string;
  overdue: string;
};

export const TRIP_EXPORT_HEADERS = [
  "Статус",
  "Источник",
  "№",
  "Дата погрузки",
  "Заказчик",
  "Маршрут",
  "Водитель",
  "ТС + прицеп",
  "Стоимость",
  "Срок оплаты",
  "Просрочка",
] as const;

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colLetter(index: number): string {
  let n = index;
  let s = "";
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export async function buildTripsXlsx(rows: TripExportRow[]): Promise<Buffer> {
  const zip = new JSZip();
  const allRows: string[][] = [
    [...TRIP_EXPORT_HEADERS],
    ...rows.map((r) => [
      r.status,
      r.source,
      r.number,
      r.pickupDate,
      r.customer,
      r.route,
      r.driver,
      r.vehicle,
      r.cost,
      r.dueDate,
      r.overdue,
    ]),
  ];
  const sheetRows = allRows.map((cols, rowIdx) => {
    const cells = cols
      .map((val, colIdx) => {
        const ref = `${colLetter(colIdx)}${rowIdx + 1}`;
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(val || "")}</t></is></c>`;
      })
      .join("");
    return `<row r="${rowIdx + 1}">${cells}</row>`;
  });

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Заявки" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRows.join("")}</sheetData>
</worksheet>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
}

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    const fontPath = path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf");
    cachedFontBytes = await readFile(fontPath);
  }
  return cachedFontBytes;
}

export async function buildTripsPdf(rows: TripExportRow[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 24;
  const colWidths = [72, 70, 70, 70, 110, 110, 90, 90, 60, 70, 80];
  const fontSize = 8;
  const rowH = 15;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const clip = (text: string, maxW: number) => {
    let t = (text || "").replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
    while (t.length > 0 && font.widthOfTextAtSize(t, fontSize) > maxW - 4) t = t.slice(0, -1);
    return t;
  };

  const drawHeader = () => {
    let x = margin;
    TRIP_EXPORT_HEADERS.forEach((h, i) => {
      page.drawText(h, { x, y, size: fontSize, font, color: rgb(0.45, 0.12, 0.12) });
      x += colWidths[i];
    });
    y -= 4;
    page.drawLine({
      start: { x: margin, y },
      end: { x: pageWidth - margin, y },
      thickness: 0.5,
      color: rgb(0.7, 0.7, 0.7),
    });
    y -= rowH;
  };

  page.drawText("Журнал заявок перевозчика", { x: margin, y, size: 13, font, color: rgb(0.2, 0.08, 0.08) });
  y -= 20;
  drawHeader();

  for (const r of rows) {
    if (y < margin + rowH) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawHeader();
    }
    const vals = [
      r.status,
      r.source,
      r.number,
      r.pickupDate,
      r.customer,
      r.route,
      r.driver,
      r.vehicle,
      r.cost,
      r.dueDate,
      r.overdue,
    ];
    let x = margin;
    vals.forEach((v, i) => {
      page.drawText(clip(v || "—", colWidths[i]), { x, y, size: fontSize, font, color: rgb(0.15, 0.15, 0.15) });
      x += colWidths[i];
    });
    y -= rowH;
  }

  if (!rows.length) {
    page.drawText("Нет данных для выгрузки", { x: margin, y, size: 10, font });
  }

  return doc.save();
}
