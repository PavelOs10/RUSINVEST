import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { createWarehouseLocation, ensureWarehouseReady } from "@/lib/warehouse-service";
import prisma from "@/lib/prisma";

export async function GET() {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    await ensureWarehouseReady(session.companyId);
    const list = await prisma.warehouseLocation.findMany({
      where: { companyId: session.companyId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    });
    return apiSuccess({ warehouses: list });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const item = await createWarehouseLocation(session, String(body.name || ""), body.address);
    return apiSuccess({ warehouse: item }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const id = String(body.id || "");
    if (!id) return apiError("Не указан склад");
    const existing = await prisma.warehouseLocation.findFirst({ where: { id, companyId: session.companyId } });
    if (!existing) return apiError("Склад не найден", 404);
    const warehouse = await prisma.warehouseLocation.update({
      where: { id },
      data: {
        name: body.name != null ? String(body.name).trim() : undefined,
        address: body.address !== undefined ? String(body.address || "").trim() || null : undefined,
        isActive: body.isActive !== undefined ? !!body.isActive : undefined,
      },
    });
    return apiSuccess({ warehouse });
  } catch (error) {
    return handleApiError(error);
  }
}
