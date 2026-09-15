import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { FUEL_READ_ROLES, listFuelDashboard } from "@/lib/fuel-control-service";
import { buildFuelXlsx, operationToExportRow } from "@/lib/fuel-control-xlsx";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...FUEL_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "xlsx").toLowerCase();
    const data = await listFuelDashboard(session, {
      from: searchParams.get("from"),
      to: searchParams.get("to"),
      vehicleId: searchParams.get("vehicleId"),
      driverId: searchParams.get("driverId"),
      station: searchParams.get("station"),
      fuelType: searchParams.get("fuelType"),
      tripId: searchParams.get("tripId"),
      source: searchParams.get("source"),
      status: searchParams.get("status"),
      deviation: searchParams.get("deviation"),
      q: searchParams.get("q"),
      page: 1,
      pageSize: 5000,
    });
    const rows = data.operations.map((op) => operationToExportRow(op));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      const headers = [
        "Дата и время",
        "ТС",
        "Водитель",
        "АЗС",
        "Пробег",
        "Км с прошлой",
        "Литры",
        "Цена",
        "Сумма",
        "Расход",
        "Рейс",
        "Источник",
        "Статус",
        "№ операции",
        "Комментарий",
      ];
      const csv = [
        headers,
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
      ]
        .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
        .join("\n");
      return new NextResponse("\uFEFF" + csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="fuel-${stamp}.csv"`,
        },
      });
    }
    if (format !== "xlsx") return apiError("Укажите format=xlsx или csv");
    const xlsx = await buildFuelXlsx(rows);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="fuel-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
