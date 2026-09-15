import JSZip from "jszip";
import { formatDate } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { daysUntil, isPassExpired, passObjectLabel, passPaymentLabel, passStatusLabel, passTypeLabel, remainingLabel } from "@/lib/port-pass-options";

export const PORT_PASS_EXPORT_HEADERS = [
  "№ заявки",
  "Создана",
  "Тип",
  "Объект",
  "Водитель",
  "ТС",
  "Прицеп",
  "Период с",
  "Период по",
  "Осталось",
  "Стоимость",
  "Оплачено",
  "Оплата",
  "Статус",
  "Рейс",
] as const;

function xmlEscape(value: string) {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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

export function passToExportRow(p: {
  passNumber: string;
  createdAt: Date | string;
  passType: string;
  portObject?: string | null;
  objectLabel: string;
  driver?: { fullName: string } | null;
  vehicle?: { truckNumber: string } | null;
  trailer?: { truckNumber?: string | null; trailerNumber?: string | null } | null;
  validFrom: Date | string;
  validTo: Date | string;
  amount: number | null;
  amountPaid: number | null;
  paymentStatus: string;
  status: string;
  daysLeft?: number | null;
  expired?: boolean;
  trip?: { order?: { orderNumber?: string | null; carrierInternalNumber?: string | null } | null } | null;
  tripNumber?: string | null;
}): string[] {
  const plate = p.vehicle?.truckNumber ? maskPlateRu(p.vehicle.truckNumber) : "";
  const trailerPlate = p.trailer?.trailerNumber || p.trailer?.truckNumber || "";
  const expired = p.expired ?? isPassExpired(p.validTo, p.status);
  const left = p.daysLeft ?? daysUntil(p.validTo);
  return [
    p.passNumber,
    formatDate(p.createdAt),
    passTypeLabel(p.passType),
    passObjectLabel(p.passType, p.portObject) !== "—" ? passObjectLabel(p.passType, p.portObject) : p.objectLabel,
    p.driver?.fullName || "",
    plate,
    trailerPlate ? maskPlateRu(trailerPlate) : "",
    formatDate(p.validFrom),
    formatDate(p.validTo),
    remainingLabel(left, expired),
    p.amount != null ? String(p.amount) : "",
    p.amountPaid != null ? String(p.amountPaid) : "",
    passPaymentLabel(p.paymentStatus),
    passStatusLabel(p.status),
    p.tripNumber || p.trip?.order?.carrierInternalNumber || p.trip?.order?.orderNumber || "",
  ];
}

export async function buildPortPassXlsx(rows: string[][]): Promise<Buffer> {
  const zip = new JSZip();
  const allRows = [[...PORT_PASS_EXPORT_HEADERS], ...rows];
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
  <sheets><sheet name="Пропуска" sheetId="1" r:id="rId1"/></sheets>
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

export function toCsv(rows: string[][]) {
  const all = [[...PORT_PASS_EXPORT_HEADERS], ...rows];
  return all
    .map((cols) =>
      cols
        .map((v) => {
          const s = String(v ?? "");
          return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(";")
    )
    .join("\n");
}
