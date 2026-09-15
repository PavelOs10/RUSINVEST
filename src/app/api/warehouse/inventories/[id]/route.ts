import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES, WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { cancelInventory, getInventory, postInventory, saveInventoryLines } from "@/lib/warehouse-docs-service";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const inventory = await getInventory(session.companyId, id);
    if (!inventory) return apiError("Инвентаризация не найдена", 404);
    return apiSuccess({ inventory });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const inventory = await saveInventoryLines(session, id, Array.isArray(body.lines) ? body.lines : []);
    return apiSuccess({ inventory });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "");
    if (action === "post") {
      const inventory = await postInventory(session, id);
      return apiSuccess({ inventory });
    }
    if (action === "cancel") {
      const inventory = await cancelInventory(session, id);
      return apiSuccess({ inventory });
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
