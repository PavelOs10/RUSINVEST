import { createPlatformOrders } from "@/lib/create-platform-order";
import type { OrderIntakeChannel } from "@prisma/client";

const HEADER_MAP: Record<string, string> = {
  pickupcity: "pickupCity",
  pickupaddress: "pickupAddress",
  dropoffcity: "dropoffCity",
  dropoffaddress: "dropoffAddress",
  cargoname: "cargoName",
  cargoweight: "cargoWeight",
  containertype: "containerTypeDetailed",
  containertypedetailed: "containerTypeDetailed",
  readydate: "readyDate",
  rateprice: "ratePrice",
  orderdirection: "orderDirection",
  portcode: "portCode",
  paymentterms: "paymentTerms",
  specialrequirements: "specialRequirements",
  vatmode: "vatMode",
};

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";" || ch === ",") {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) {
    row.push(cell.trim());
    if (row.some((c) => c)) rows.push(row);
  }
  return rows;
}

export async function importPlatformOrdersCsv(params: {
  session: { id: string; companyId: string; role: string; fullName: string };
  csv: string;
  intakeChannel: OrderIntakeChannel;
  shipperCompanyId: string;
}) {
  const rows = parseCsv(params.csv);
  if (rows.length < 2) throw new Error("В файле нет строк данных");
  const headers = rows[0].map((h) => HEADER_MAP[h.toLowerCase().replace(/[^a-zа-я0-9]/gi, "")] || h);
  const dataRows = rows.slice(1, 21);
  const created = [];
  const errors: Array<{ row: number; error: string }> = [];

  for (let i = 0; i < dataRows.length; i++) {
    const cells = dataRows[i];
    const body: Record<string, unknown> = {};
    headers.forEach((key, idx) => {
      if (!key || cells[idx] == null || cells[idx] === "") return;
      body[key] = cells[idx];
    });
    if (body.cargoWeight) body.cargoWeight = Number(String(body.cargoWeight).replace(",", "."));
    if (body.ratePrice) body.ratePrice = Number(String(body.ratePrice).replace(",", "."));
    if (!body.orderDirection) body.orderDirection = "import_route";
    try {
      const batch = await createPlatformOrders({
        session: params.session,
        body,
        intakeChannel: params.intakeChannel,
        shipperCompanyId: params.shipperCompanyId,
      });
      created.push(...batch);
    } catch (error) {
      errors.push({ row: i + 2, error: error instanceof Error ? error.message : "Ошибка строки" });
    }
  }

  return { created, errors, count: created.length };
}
