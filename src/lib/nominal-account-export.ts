import JSZip from "jszip";
import { formatDateTime } from "@/lib/utils";
import { ledgerStatusLabel, ledgerTypeLabel } from "@/lib/nominal-account-types";

export type NominalExportRow = {
  operationNumber: string;
  occurredAt: Date | string;
  type: string;
  status: string;
  amount: number;
  counterparty: string | null;
  tripNumber: string | null;
  vehicleLabel: string | null;
  purpose: string;
  source: string;
};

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

const HEADERS = [
  "Дата и время",
  "Тип операции",
  "Рейс",
  "Контрагент",
  "ТС",
  "Назначение",
  "Приход",
  "Расход",
  "Сумма",
  "Статус",
] as const;

function moneyCell(n: number) {
  if (!n) return "";
  return String(n);
}

function toCells(row: NominalExportRow): string[] {
  const amount = Number(row.amount) || 0;
  const inflow = amount > 0 ? amount : 0;
  const outflow = amount < 0 ? Math.abs(amount) : 0;
  return [
    formatDateTime(row.occurredAt),
    ledgerTypeLabel(row.type),
    row.tripNumber || "",
    row.counterparty || "",
    row.vehicleLabel || "",
    row.purpose || "",
    moneyCell(inflow),
    moneyCell(outflow),
    String(amount),
    ledgerStatusLabel(row.status, row.type),
  ];
}

export function buildNominalCsv(rows: NominalExportRow[]) {
  const lines = [[...HEADERS], ...rows.map(toCells)];
  return "\uFEFF" + lines.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
}

export async function buildNominalXlsx(rows: NominalExportRow[]): Promise<Buffer> {
  const zip = new JSZip();
  const allRows: string[][] = [[...HEADERS], ...rows.map(toCells)];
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
  <sheets><sheet name="Операции" sheetId="1" r:id="rId1"/></sheets>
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

function stampDate(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(d);
  const g = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${g("day")}-${g("month")}-${g("year")}`;
}

export function nominalExportFilename(ext: "xlsx" | "csv", from: Date | null, to: Date | null) {
  if (from && to) {
    const a = stampDate(from);
    const b = stampDate(to);
    if (a === b) return `История_операций_${a}.${ext}`;
    return `История_операций_${a}_${b}.${ext}`;
  }
  return `История_операций_${stampDate(new Date())}.${ext}`;
}

export function contentDispositionAttachment(filename: string) {
  const ascii = filename.replace(/[^\x20-\x7E]/g, "_");
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
