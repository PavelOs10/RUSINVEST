import JSZip from "jszip";
import { formatDate } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { positionLabel, tireConditionLabel, tireStatusLabel } from "@/lib/tire-options";

export const TIRE_EXPORT_HEADERS = [
  "№ шины",
  "Производитель",
  "Модель",
  "Размер",
  "Сезонность",
  "Назначение",
  "Статус",
  "ТС",
  "Позиция",
  "Пробег, км",
  "Норма, км",
  "Остаток, км",
  "Протектор, мм",
  "Мин. протектор, мм",
  "Состояние",
  "Цена, ₽",
  "₽/км",
  "DOT",
  "Склад",
  "Серийный №",
] as const;

export type TireExportRow = Record<(typeof TIRE_EXPORT_HEADERS)[number], string>;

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

export function tireToExportRow(t: {
  number: string;
  manufacturer: string | null;
  model: string | null;
  size: string | null;
  seasonalityLabel?: string | null;
  tireTypeLabel?: string | null;
  status: string;
  vehicle?: { truckNumber: string } | null;
  positionCode: string | null;
  mileage: number;
  mileageNormKm: number | null;
  remainingKm: number | null;
  currentTreadMm: number | null;
  minTreadDepthMm: number | null;
  condition: string | null;
  price: number | null;
  costPerKm: number | null;
  dotCode: string | null;
  warehouse: string | null;
  serialNumber: string | null;
}): string[] {
  return [
    t.number,
    t.manufacturer || "",
    t.model || "",
    t.size || "",
    t.seasonalityLabel || "",
    t.tireTypeLabel || "",
    tireStatusLabel(t.status),
    t.vehicle ? maskPlateRu(t.vehicle.truckNumber) : "",
    positionLabel(t.positionCode),
    String(Math.round(t.mileage || 0)),
    t.mileageNormKm != null ? String(t.mileageNormKm) : "",
    t.remainingKm != null ? String(t.remainingKm) : "",
    t.currentTreadMm != null ? String(t.currentTreadMm) : "",
    t.minTreadDepthMm != null ? String(t.minTreadDepthMm) : "",
    tireConditionLabel(t.condition),
    t.price != null ? String(t.price) : "",
    t.costPerKm != null ? String(t.costPerKm) : "",
    t.dotCode || "",
    t.warehouse || "",
    t.serialNumber || "",
  ];
}

export async function buildTireXlsx(rows: string[][], sheetName = "Шины"): Promise<Buffer> {
  const zip = new JSZip();
  const allRows = [[...TIRE_EXPORT_HEADERS], ...rows];
  const sheetRows = allRows.map((cols, rowIdx) => {
    const cells = cols
      .map((val, colIdx) => {
        const ref = `${colLetter(colIdx)}${rowIdx + 1}`;
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(String(val ?? ""))}</t></is></c>`;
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
  <sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets>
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
  void formatDate;
  return zip.generateAsync({ type: "nodebuffer" });
}
