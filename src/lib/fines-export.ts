import JSZip from "jszip";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "fs/promises";
import path from "path";

export type FineExportRow = {
  fineNumber: string;
  article: string;
  status: string;
  violator: string;
  violationDate: string;
  location: string;
  amount: string;
  discount: string;
  dueDate: string;
  paidAt: string;
};

export const FINE_EXPORT_HEADERS = [
  "Номер постановления",
  "Статья",
  "Статус",
  "Нарушитель",
  "Дата нарушения",
  "Место",
  "Сумма",
  "Скидка",
  "Срок оплаты",
  "Оплачен",
] as const;

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Минимальный .xlsx через Open XML + JSZip */
export async function buildFinesXlsx(rows: FineExportRow[]): Promise<Buffer> {
  const zip = new JSZip();
  const sheetRows: string[] = [];
  const allRows: string[][] = [
    [...FINE_EXPORT_HEADERS],
    ...rows.map((r) => [
      r.fineNumber,
      r.article,
      r.status,
      r.violator,
      r.violationDate,
      r.location,
      r.amount,
      r.discount,
      r.dueDate,
      r.paidAt,
    ]),
  ];

  allRows.forEach((cols, rowIdx) => {
    const cells = cols
      .map((val, colIdx) => {
        const ref = `${colLetter(colIdx)}${rowIdx + 1}`;
        const t = rowIdx === 0 || colIdx !== 6 ? "inlineStr" : "n";
        if (t === "n" && /^-?\d+(\.\d+)?$/.test(val.replace(",", "."))) {
          return `<c r="${ref}"><v>${val.replace(",", ".")}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
      })
      .join("");
    sheetRows.push(`<row r="${rowIdx + 1}">${cells}</row>`);
  });

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`
  );
  zip.folder("_rels")!.file(
    ".rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );
  const xl = zip.folder("xl")!;
  xl.file(
    "workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
 xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="Штрафы" sheetId="1" r:id="rId1"/></sheets>
</workbook>`
  );
  xl.folder("_rels")!.file(
    "workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`
  );
  xl.folder("worksheets")!.file(
    "sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRows.join("")}</sheetData>
</worksheet>`
  );

  return zip.generateAsync({ type: "nodebuffer" });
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

let cachedFontBytes: Uint8Array | null = null;

async function getFontBytes() {
  if (!cachedFontBytes) {
    const fontPath = path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf");
    cachedFontBytes = await readFile(fontPath);
  }
  return cachedFontBytes;
}

export async function buildFinesPdf(rows: FineExportRow[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await getFontBytes(), { subset: true });

  const pageWidth = 842; // A4 landscape
  const pageHeight = 595;
  const margin = 28;
  const colWidths = [90, 55, 70, 110, 70, 100, 60, 50, 70, 70];
  const headers = [...FINE_EXPORT_HEADERS];
  const fontSize = 8;
  const rowH = 16;

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - margin;

  const drawHeader = () => {
    let x = margin;
    headers.forEach((h, i) => {
      page.drawText(h, { x, y, size: fontSize, font, color: rgb(0.1, 0.35, 0.2) });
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

  page.drawText("Реестр штрафов", {
    x: margin,
    y,
    size: 14,
    font,
    color: rgb(0.05, 0.2, 0.1),
  });
  y -= 22;
  drawHeader();

  const clip = (text: string, maxW: number) => {
    let t = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "");
    while (t.length > 0 && font.widthOfTextAtSize(t, fontSize) > maxW - 4) {
      t = t.slice(0, -1);
    }
    return t;
  };

  for (const r of rows) {
    if (y < margin + rowH) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = pageHeight - margin;
      drawHeader();
    }
    const vals = [
      r.fineNumber,
      r.article,
      r.status,
      r.violator,
      r.violationDate,
      r.location,
      r.amount,
      r.discount,
      r.dueDate,
      r.paidAt,
    ];
    let x = margin;
    vals.forEach((v, i) => {
      page.drawText(clip(v || "—", colWidths[i]), {
        x,
        y,
        size: fontSize,
        font,
        color: rgb(0.15, 0.15, 0.15),
      });
      x += colWidths[i];
    });
    y -= rowH;
  }

  if (rows.length === 0) {
    page.drawText("Нет данных для выгрузки", { x: margin, y, size: 10, font });
  }

  return doc.save();
}
