import JSZip from "jszip";
import { formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { fuelOperationStatusLabel, fuelSourceLabel } from "@/lib/fuel-control-options";

export const FUEL_EXPORT_HEADERS = [
  "Дата и время",
  "ТС",
  "Водитель",
  "АЗС / поставщик",
  "Пробег, км",
  "Км с прошлой",
  "Литры",
  "Цена, ₽/л",
  "Сумма, ₽",
  "Расход, л/100 км",
  "Рейс",
  "Источник",
  "Статус",
  "№ операции",
  "Комментарий",
] as const;

export type FuelExportRow = {
  refueledAt: string;
  plate: string;
  driver: string;
  station: string;
  odometer: string;
  mileageDelta: string;
  liters: string;
  price: string;
  amount: string;
  consumption: string;
  trip: string;
  source: string;
  status: string;
  transactionId: string;
  comment: string;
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

export async function buildFuelXlsx(rows: FuelExportRow[]): Promise<Buffer> {
  const zip = new JSZip();
  const allRows: string[][] = [
    [...FUEL_EXPORT_HEADERS],
    ...rows.map((r) => [
      r.refueledAt,
      r.plate,
      r.driver,
      r.station,
      r.odometer,
      r.mileageDelta,
      r.liters,
      r.price,
      r.amount,
      r.consumption,
      r.trip,
      r.source,
      r.status,
      r.transactionId,
      r.comment,
    ]),
  ];
  const sheetRows = allRows.map((cols, rowIdx) => {
    const cells = cols
      .map((val, colIdx) => {
        const ref = `${colLetter(colIdx)}${rowIdx + 1}`;
        const numeric = rowIdx > 0 && [4, 5, 6, 7, 8, 9].includes(colIdx) && /^-?\d+([.,]\d+)?$/.test(val);
        if (numeric) {
          return `<c r="${ref}"><v>${val.replace(",", ".")}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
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
  <sheets><sheet name="Топливо" sheetId="1" r:id="rId1"/></sheets>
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

export function operationToExportRow(op: {
  refueledAt: Date | string;
  vehicle?: { truckNumber: string } | null;
  driver?: { fullName: string } | null;
  stationName: string | null;
  providerName: string | null;
  odometerKm: number | null;
  mileageDeltaKm: number | null;
  volumeLiters: number;
  pricePerLiter: number | null;
  totalAmount: number | null;
  consumptionLPer100km: number | null;
  trip?: { orderNumber?: string | null } | null;
  source: string;
  status: string;
  kind?: string | null;
  flags?: Record<string, unknown> | null;
  discrepancyLiters?: number | null;
  transactionId: string | null;
  comment: string | null;
}): FuelExportRow {
  return {
    refueledAt: formatDateTime(op.refueledAt),
    plate: op.vehicle ? maskPlateRu(op.vehicle.truckNumber) : "",
    driver: op.driver?.fullName || "",
    station: op.providerName || op.stationName || "",
    odometer: op.odometerKm != null ? String(op.odometerKm) : "",
    mileageDelta: op.mileageDeltaKm != null ? String(op.mileageDeltaKm) : "",
    liters: String(op.volumeLiters),
    price: op.pricePerLiter != null ? String(op.pricePerLiter) : "",
    amount: op.totalAmount != null ? String(op.totalAmount) : "",
    consumption: op.consumptionLPer100km != null ? String(op.consumptionLPer100km) : "",
    trip: op.trip?.orderNumber || "",
    source: fuelSourceLabel(op.source),
    status: fuelOperationStatusLabel(op),
    transactionId: op.transactionId || "",
    comment: op.comment || "",
  };
}

function decodeXmlEntities(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Читает первую таблицу простого .xlsx (shared strings + inlineStr). */
export async function readXlsxFirstSheet(buf: Buffer): Promise<string[][]> {
  const zip = await JSZip.loadAsync(buf);
  const sheetFile =
    zip.file("xl/worksheets/sheet1.xml") ||
    Object.values(zip.files).find((f) => f.name.startsWith("xl/worksheets/sheet") && !f.dir);
  if (!sheetFile) throw new Error("В файле Excel не найден лист");
  const xml = await sheetFile.async("string");
  const shared: string[] = [];
  const ssFile = zip.file("xl/sharedStrings.xml");
  if (ssFile) {
    const ss = await ssFile.async("string");
    const siRe = /<si>([\s\S]*?)<\/si>/g;
    let m: RegExpExecArray | null;
    while ((m = siRe.exec(ss))) {
      const texts = [...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((x) => decodeXmlEntities(x[1]));
      shared.push(texts.join(""));
    }
  }
  const rows: string[][] = [];
  const rowRe = /<row[^>]*>([\s\S]*?)<\/row>/g;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(xml))) {
    const cells: string[] = [];
    const cellRe = /<c([^>]*)>([\s\S]*?)<\/c>/g;
    let cellMatch: RegExpExecArray | null;
    let maxCol = 0;
    const byCol = new Map<number, string>();
    while ((cellMatch = cellRe.exec(rowMatch[1]))) {
      const attrs = cellMatch[1];
      const inner = cellMatch[2];
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)?.[1] || "";
      let col = 0;
      for (const ch of ref) col = col * 26 + (ch.charCodeAt(0) - 64);
      col = Math.max(0, col - 1);
      const t = /t="([^"]+)"/.exec(attrs)?.[1];
      let val = "";
      if (t === "s") {
        const idx = Number(/<v>([^<]*)<\/v>/.exec(inner)?.[1] || 0);
        val = shared[idx] || "";
      } else if (t === "inlineStr") {
        val = decodeXmlEntities((/<t[^>]*>([\s\S]*?)<\/t>/.exec(inner)?.[1] || "").replace(/<[^>]+>/g, ""));
      } else {
        val = /<v>([^<]*)<\/v>/.exec(inner)?.[1] || "";
      }
      byCol.set(col, val);
      maxCol = Math.max(maxCol, col);
    }
    for (let i = 0; i <= maxCol; i++) cells.push(byCol.get(i) || "");
    if (cells.some((c) => c)) rows.push(cells);
  }
  return rows;
}
