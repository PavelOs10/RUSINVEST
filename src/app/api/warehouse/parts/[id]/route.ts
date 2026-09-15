import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { getPartCard, updatePartCard, deleteOrArchivePart } from "@/lib/warehouse-service";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const warehouseId = new URL(request.url).searchParams.get("warehouseId");
    const part = await getPartCard(session.companyId, id, warehouseId);
    if (!part) return apiError("Позиция не найдена", 404);
    return apiSuccess({ part });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const part = await updatePartCard(session, id, body);
    return apiSuccess({ part });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const result = await deleteOrArchivePart(session, id);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
