import { NextRequest } from "next/server";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

function parseCsv(text: string) {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const header = lines[0].split(/[;,]/).map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const idx = (name: string, aliases: string[]) =>
    header.findIndex((h) => h === name || aliases.includes(h));
  const col = {
    operator: idx("operator_code", ["operator", "оператор"]),
    road: idx("road_ref", ["road", "дорога"]),
    roadName: idx("road_name", ["name", "название"]),
    entry: idx("entry_code", ["entry", "въезд"]),
    exit: idx("exit_code", ["exit", "выезд"]),
    category: idx("vehicle_category", ["category", "кат", "категория"]),
    price: idx("price_rub", ["price", "цена"]),
    from: idx("valid_from", ["from", "с"]),
    to: idx("valid_to", ["to", "по"]),
    source: idx("source_url", ["source", "источник"]),
  };
  if (col.road < 0 || col.entry < 0 || col.exit < 0 || col.price < 0) return [];
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = line.split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const price = Number(String(cells[col.price] || "").replace(/\s/g, "").replace(",", "."));
    if (!Number.isFinite(price) || price <= 0) continue;
    const entry = cells[col.entry];
    const exit = cells[col.exit];
    const roadRef = cells[col.road];
    if (!entry || !exit || !roadRef) continue;
    rows.push({
      operatorCode: cells[col.operator] || "AVTODOR",
      roadRef,
      roadName: col.roadName >= 0 ? cells[col.roadName] || null : null,
      entryCode: entry,
      exitCode: exit,
      vehicleCategory: (col.category >= 0 ? cells[col.category] : "") || "IV",
      priceRub: price,
      validFrom: col.from >= 0 && cells[col.from] ? new Date(cells[col.from]) : new Date(),
      validTo: col.to >= 0 && cells[col.to] ? new Date(cells[col.to]) : null,
      sourceUrl: col.source >= 0 ? cells[col.source] || null : null,
    });
  }
  return rows;
}

export async function POST(request: NextRequest) {
  try {
    await requireSession(["admin"]);
    const body = await request.json();
    const kind = String(body.kind || "");

    if (kind === "platon") {
      const rate = Number(body.ratePerKm);
      if (!Number.isFinite(rate) || rate <= 0) return apiError("Укажите ставку Платона", 422);
      const validFrom = body.validFrom ? new Date(body.validFrom) : new Date();
      if (Number.isNaN(validFrom.getTime())) return apiError("Некорректная дата начала", 422);
      const row = await prisma.platonTariff.create({
        data: {
          id: randomUUID(),
          ratePerKm: rate,
          validFrom,
          validTo: body.validTo ? new Date(body.validTo) : null,
          sourceUrl: body.sourceUrl || "https://platon.ru",
          status: "PUBLISHED",
          note: body.note || null,
        },
      });
      return apiSuccess({ tariff: row }, 201);
    }

    if (kind === "toll-csv") {
      const rows = parseCsv(String(body.csv || ""));
      if (!rows.length) {
        return apiError(
          "Не удалось разобрать CSV. Нужны колонки: road_ref, entry_code, exit_code, price_rub",
          422
        );
      }
      let created = 0;
      for (const row of rows) {
        await prisma.tollRate.create({
          data: {
            id: randomUUID(),
            operatorCode: row.operatorCode,
            roadRef: row.roadRef,
            roadName: row.roadName,
            scheme: "CLOSED_ENTRY_EXIT",
            direction: "BOTH",
            entryCode: row.entryCode,
            exitCode: row.exitCode,
            vehicleCategory: row.vehicleCategory,
            dayType: "ANY",
            paymentMethod: "BASE",
            priceRub: row.priceRub,
            validFrom: Number.isNaN(row.validFrom.getTime()) ? new Date() : row.validFrom,
            validTo: row.validTo && !Number.isNaN(row.validTo.getTime()) ? row.validTo : null,
            sourceUrl: row.sourceUrl,
            status: "PUBLISHED",
          },
        });
        created += 1;
      }
      return apiSuccess({ created });
    }

    return apiError("Неизвестный тип", 422);
  } catch (error) {
    return handleApiError(error);
  }
}
