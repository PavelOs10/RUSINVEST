import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  permanentlyDeleteTrashItems,
  restoreTrashItems,
  trashHistory,
  TRASH_ENTITY_TYPES,
  TRASH_ROLES,
  type TrashEntityType,
} from "@/lib/trash-service";

const TRASH_SESSION_ROLES = [...TRASH_ROLES] as UserRole[];

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(TRASH_SESSION_ROLES);
    const { id } = await params;
    const type = request.nextUrl.searchParams.get("type") || "";
    if (!TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) return apiError("Укажите тип объекта");
    const history = await trashHistory(session, type, id);
    return apiSuccess({ history });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(TRASH_SESSION_ROLES);
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const type = String(body.type || request.nextUrl.searchParams.get("type") || "");
    if (!TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) return apiError("Укажите тип объекта");
    const result = await restoreTrashItems(session, [{ type: type as TrashEntityType, id }]);
    if (!result.restored) return apiError("Объект не найден или нет доступа", 404);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(TRASH_SESSION_ROLES);
    const { id } = await params;
    const type = request.nextUrl.searchParams.get("type") || "";
    if (!TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) return apiError("Укажите тип объекта");
    const result = await permanentlyDeleteTrashItems(session, [{ type: type as TrashEntityType, id }]);
    if (result.errors.length && !result.deleted) return apiError(result.errors[0].error, 409);
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
