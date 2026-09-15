import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { FUEL_WRITE_ROLES, createFuelOperation, parseCsvText } from "@/lib/fuel-control-service";
import { guessImportMapping } from "@/lib/fuel-control-options";
import { readXlsxFirstSheet } from "@/lib/fuel-control-xlsx";
import { maskPlateRu } from "@/lib/formatters";

function cell(row: string[], idx: number | null | undefined) {
  if (idx == null || idx < 0) return "";
  return (row[idx] || "").trim();
}

function parseNum(v: string) {
  if (!v) return null;
  const n = Number(v.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const form = await request.formData();
    const file = form.get("file") as File | null;
    const mappingRaw = form.get("mapping");
    const confirm = form.get("confirm") === "1" || form.get("confirm") === "true";
    if (!file) return apiError("Выберите файл XLS/CSV");

    const buf = Buffer.from(await file.arrayBuffer());
    const name = file.name.toLowerCase();
    let table: string[][];
    if (name.endsWith(".xlsx") || name.endsWith(".xls")) {
      table = await readXlsxFirstSheet(buf);
    } else {
      table = parseCsvText(buf.toString("utf8"));
    }
    if (table.length < 2) return apiError("В файле нет строк данных");

    const headers = table[0].map((h) => h.trim());
    const mapping = mappingRaw
      ? (JSON.parse(String(mappingRaw)) as Record<string, number | null>)
      : guessImportMapping(headers);

    const vehicles = await prisma.vehicle.findMany({
      where: { companyId: session.companyId, vehicleKind: { not: "trailer" } },
      select: { id: true, truckNumber: true, displayName: true },
    });
    const normalizePlate = (s: string) => s.replace(/[\s-]/g, "").toUpperCase();

    const preview = table.slice(1).map((row, index) => {
      const plate = cell(row, mapping.plate);
      const liters = parseNum(cell(row, mapping.liters));
      const vehicle = vehicles.find((v) => normalizePlate(v.truckNumber) === normalizePlate(plate) || v.truckNumber.includes(plate));
      const transactionId = cell(row, mapping.transactionId) || null;
      return {
        row: index + 2,
        plate,
        vehicleId: vehicle?.id || null,
        vehicleLabel: vehicle ? `${vehicle.displayName || ""} ${maskPlateRu(vehicle.truckNumber)}`.trim() : null,
        driver: cell(row, mapping.driver),
        refueledAt: cell(row, mapping.refueledAt),
        station: cell(row, mapping.station),
        provider: cell(row, mapping.provider),
        fuelType: cell(row, mapping.fuelType) || "ДТ",
        liters,
        price: parseNum(cell(row, mapping.price)),
        amount: parseNum(cell(row, mapping.amount)),
        odometer: parseNum(cell(row, mapping.odometer)),
        transactionId,
        source: cell(row, mapping.source) || "import_xls",
        comment: cell(row, mapping.comment),
        error: !vehicle ? "ТС не найдено" : liters == null || liters <= 0 ? "Нет объёма" : null,
      };
    });

    const existingTx = new Set(
      (
        await prisma.fuelRefuel.findMany({
          where: {
            companyId: session.companyId,
            transactionId: { in: preview.map((p) => p.transactionId).filter((x): x is string => !!x) },
          },
          select: { transactionId: true },
        })
      )
        .map((r) => r.transactionId)
        .filter((x): x is string => !!x)
    );
    const rows = preview.map((p) => {
      const duplicate = !!(p.transactionId && existingTx.has(p.transactionId));
      return {
        ...p,
        duplicate,
        error: p.error || (duplicate ? "Дубль транзакции" : null),
      };
    });

    if (!confirm) {
      return apiSuccess({
        preview: true,
        headers,
        mapping,
        rows: rows.slice(0, 200),
        total: rows.length,
        valid: rows.filter((r) => !r.error).length,
        duplicates: rows.filter((r) => r.duplicate).length,
      });
    }

    const created: string[] = [];
    const skipped: Array<{ row: number; reason: string }> = [];
    for (const r of rows) {
      if (r.error || !r.vehicleId || r.liters == null) {
        skipped.push({ row: r.row, reason: r.error || "пропуск" });
        continue;
      }
      try {
        const op = await createFuelOperation(session, {
          vehicleId: r.vehicleId,
          source: "import_xls",
          volumeLiters: r.liters,
          pricePerLiter: r.price,
          totalAmount: r.amount,
          odometerKm: r.odometer,
          stationName: r.station || null,
          providerName: r.provider || null,
          fuelType: r.fuelType,
          transactionId: r.transactionId,
          comment: r.comment || null,
          refueledAt: r.refueledAt || new Date(),
        });
        created.push(op.id);
      } catch (e) {
        skipped.push({ row: r.row, reason: e instanceof Error ? e.message : "ошибка" });
      }
    }
    return apiSuccess({ preview: false, created: created.length, skipped });
  } catch (error) {
    return handleApiError(error);
  }
}
