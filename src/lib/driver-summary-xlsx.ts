import JSZip from "jszip";
import type { DriverSummaryPayload } from "@/lib/driver-summary-service";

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
  "Водитель",
  "ТС",
  "Статус",
  "Рейсы",
  "Пробег, км",
  "Гружёный, км",
  "Порожний, км",
  "Часы работы",
  "Выручка, ₽",
  "Расходы, ₽",
  "Маржа, ₽",
  "₽/км",
  "Расход, л/100 км",
  "Простои, ч",
  "Нарушения",
  "ДТП",
  "Рейтинг",
] as const;

export async function buildDriverSummaryXlsx(data: DriverSummaryPayload): Promise<Buffer> {
  const zip = new JSZip();
  const kpiRows: string[][] = [
    ["Показатель", "Значение"],
    ["Период", `${data.period.from} — ${data.period.to}`],
    ["Активных водителей", String(data.staff.active)],
    ["Сейчас в рейсе", String(data.staff.onTrip)],
    ["Без назначенного ТС", String(data.staff.noVehicle)],
    ["Требуют внимания", String(data.staff.attention)],
    ["Средний рейтинг", data.staff.avgRating == null ? "" : String(data.staff.avgRating)],
    ["Рейсы", String(data.kpis.trips)],
    ["Пробег, км", String(data.kpis.km)],
    ["Гружёный, км", String(data.kpis.loadedKm)],
    ["Порожний, км", String(data.kpis.emptyKm)],
    ["Выручка компании, ₽", String(data.kpis.revenue)],
    ["Расходы, ₽", String(data.kpis.expenses)],
    ["Маржа, ₽", String(data.kpis.margin)],
    ["Веса рейтинга: безопасность", String(Math.round(data.weights.safetyWeight * 100))],
    ["экономичность", String(Math.round(data.weights.economyWeight * 100))],
    ["дисциплина", String(Math.round(data.weights.disciplineWeight * 100))],
    ["выполнение рейсов", String(Math.round(data.weights.fulfillmentWeight * 100))],
  ];

  const rankingRows: string[][] = [
    [...HEADERS],
    ...data.ranking.map((r) => [
      r.name,
      r.vehicleLabel,
      r.statusLabel,
      String(r.tripsCompleted),
      String(r.km),
      String(r.loadedKm),
      String(r.emptyKm),
      String(r.hoursWorked),
      String(r.revenue),
      String(r.expenses),
      String(r.margin),
      r.perKmMargin == null ? "" : String(r.perKmMargin),
      r.fuelPer100 == null ? "" : String(r.fuelPer100),
      String(r.hoursIdleOn + r.idle.client + r.idle.technical),
      String(r.violations),
      String(r.accidents),
      String(r.rating),
    ]),
  ];

  function sheetXml(rows: string[][]) {
    const sheetRows = rows.map((cols, rowIdx) => {
      const cells = cols
        .map((val, colIdx) => {
          const ref = `${colLetter(colIdx)}${rowIdx + 1}`;
          const numeric = rowIdx > 0 && /^-?\d+([.,]\d+)?$/.test(val);
          if (numeric) return `<c r="${ref}"><v>${val.replace(",", ".")}</v></c>`;
          return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(val)}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIdx + 1}">${cells}</row>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>${sheetRows.join("")}</sheetData>
</worksheet>`;
  }

  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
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
  <sheets>
    <sheet name="Сводка" sheetId="1" r:id="rId1"/>
    <sheet name="Водители" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );
  xl.folder("_rels")!.file(
    "workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
</Relationships>`
  );
  const sheets = xl.folder("worksheets")!;
  sheets.file("sheet1.xml", sheetXml(kpiRows));
  sheets.file("sheet2.xml", sheetXml(rankingRows));
  return zip.generateAsync({ type: "nodebuffer" });
}
