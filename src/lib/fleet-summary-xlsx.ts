import JSZip from "jszip";
import type { FleetSummaryPayload } from "@/lib/fleet-summary-service";
import { FLEET_IDLE_REASONS } from "@/lib/fleet-idle-reasons";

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
  "ТС",
  "Госномер",
  "Марка",
  "Статус",
  "Пробег, км",
  "Гружёный, км",
  "Порожний, км",
  "Порожний, %",
  "Рейсы",
  "Выручка, ₽",
  "Расходы, ₽",
  "Маржа, ₽",
  "Маржа, %",
  "₽/км",
  "Топливо, л/100 км",
  "Водитель",
] as const;

export async function buildFleetSummaryXlsx(data: FleetSummaryPayload): Promise<Buffer> {
  const zip = new JSZip();
  const kpiRows: string[][] = [
    ["Показатель", "Значение"],
    ["Период", `${data.period.from} — ${data.period.to}`],
    ["Всего ТС", String(data.fleet.total)],
    ["На линии", String(data.fleet.onLine)],
    ["Свободно", String(data.fleet.free)],
    ["В ремонте", String(data.fleet.repair)],
    ["На ТО", String(data.fleet.maintenance)],
    ["Критическая неисправность", String(data.fleet.critical)],
    ["Без водителя", String(data.fleet.withoutDriver)],
    ["Техническая готовность, %", String(data.fleet.readinessPct)],
    ["Пробег, км", String(data.kpis.km)],
    ["Гружёный, км", String(data.kpis.loadedKm)],
    ["Порожний, км", String(data.kpis.emptyKm)],
    ["Доля порожнего, %", data.kpis.emptyShare == null ? "" : String(data.kpis.emptyShare)],
    ["Рейсы", String(data.kpis.trips)],
    ["Выручка, ₽", String(data.kpis.revenue)],
    ["Расходы, ₽", String(data.kpis.expenses)],
    ["Маржа, ₽", String(data.kpis.margin)],
    ["₽/км", data.kpis.perKm == null ? "" : String(data.kpis.perKm)],
  ];

  const rankingRows: string[][] = [
    [...HEADERS],
    ...data.ranking.map((r) => [
      r.label,
      r.plate,
      r.make || "",
      r.statusLabel,
      String(r.km),
      String(r.loadedKm),
      String(r.emptyKm),
      r.emptyShare == null ? "" : String(r.emptyShare),
      String(r.trips),
      String(r.revenue),
      String(r.expenses),
      String(r.margin),
      r.marginPct == null ? "" : String(r.marginPct),
      r.perKmMargin == null ? "" : String(r.perKmMargin),
      r.fuelPer100 == null ? "" : String(r.fuelPer100),
      r.driverName || "",
    ]),
  ];

  const idleRows: string[][] = [
    ["Дата", "ТС", "Госномер", "Причина", "Локация", "Начало", "Конец", "Часы", "Комментарий"],
    ...(data.idle.events || []).map((e) => [
      e.startAt.slice(0, 10),
      e.vehicleLabel,
      e.plate,
      FLEET_IDLE_REASONS.find((r) => r.key === e.reason)?.label || e.reason,
      e.location || "",
      e.startAt,
      e.endAt,
      String(e.hours),
      e.comment || "",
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
  <Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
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
    <sheet name="Рейтинг ТС" sheetId="2" r:id="rId2"/>
    <sheet name="Простои" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`
  );
  xl.folder("_rels")!.file(
    "workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>
</Relationships>`
  );
  const sheets = xl.folder("worksheets")!;
  sheets.file("sheet1.xml", sheetXml(kpiRows));
  sheets.file("sheet2.xml", sheetXml(rankingRows));
  sheets.file("sheet3.xml", sheetXml(idleRows));
  return zip.generateAsync({ type: "nodebuffer" });
}
