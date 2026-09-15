import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_READ_ROLES, TIRE_WRITE_ROLES, createTire, listTires } from "@/lib/tire-service";

function filtersOf(searchParams: URLSearchParams) {
  return {
    q: searchParams.get("q"),
    status: searchParams.get("status"),
    vehicleId: searchParams.get("vehicleId"),
    trailerId: searchParams.get("trailerId"),
    manufacturer: searchParams.get("manufacturer"),
    model: searchParams.get("model"),
    size: searchParams.get("size"),
    seasonality: searchParams.get("seasonality"),
    warehouseId: searchParams.get("warehouseId"),
    condition: searchParams.get("condition"),
    tab: searchParams.get("tab"),
    attention: searchParams.get("attention"),
    page: Number(searchParams.get("page") || 1),
    pageSize: Number(searchParams.get("pageSize") || 20),
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...TIRE_READ_ROLES] as UserRole[]);
    const data = await listTires(session, filtersOf(new URL(request.url).searchParams));
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const tire = await createTire(session, body);
    return apiSuccess({ tire }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
