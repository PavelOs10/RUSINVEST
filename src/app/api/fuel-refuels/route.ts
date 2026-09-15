import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  FUEL_READ_ROLES,
  FUEL_WRITE_ROLES,
  createFuelOperation,
  listFuelDashboard,
} from "@/lib/fuel-control-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...FUEL_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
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
      marked: searchParams.get("marked"),
      q: searchParams.get("q"),
      page: Number(searchParams.get("page") || 1),
      pageSize: Number(searchParams.get("pageSize") || 10),
      attention: searchParams.get("attention") === "1",
      contextVehicleId: searchParams.get("contextVehicleId"),
    });
    return apiSuccess({ ...data, refuels: data.operations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...FUEL_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const fields: Record<string, string> = {};
    if (!body.vehicleId) fields.vehicleId = "Выберите ТС";
    const volume = Number(String(body.volumeLiters ?? "").replace(",", "."));
    if (!Number.isFinite(volume) || volume <= 0) fields.volumeLiters = "Укажите объём больше нуля";
    if (!body.refueledAt || Number.isNaN(new Date(body.refueledAt).getTime())) {
      fields.refueledAt = "Укажите дату и время";
    }
    if (!String(body.fuelType || "").trim()) fields.fuelType = "Выберите тип топлива";
    if (Object.keys(fields).length) {
      return apiError("Заполните обязательные поля", 400, { fields });
    }
    const operation = await createFuelOperation(session, body);
    return apiSuccess({ refuel: operation, operation }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
