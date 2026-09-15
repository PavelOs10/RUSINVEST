import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  countTrash,
  listTrash,
  permanentlyDeleteTrashItems,
  restoreTrashItems,
  trashRetentionDays,
  TRASH_ENTITY_TYPES,
  TRASH_ROLES,
  type TrashEntityType,
} from "@/lib/trash-service";

const TRASH_SESSION_ROLES = [...TRASH_ROLES] as UserRole[];

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(TRASH_SESSION_ROLES);
    const sp = request.nextUrl.searchParams;
    if (sp.get("count") === "1") {
      const counts = await countTrash(session);
      return apiSuccess({ count: counts.total, ...counts, retentionDays: trashRetentionDays() });
    }
    const data = await listTrash(session, {
      tab: sp.get("tab"),
      type: sp.get("type"),
      q: sp.get("q"),
      who: sp.get("who"),
      from: sp.get("from"),
      to: sp.get("to"),
      mine: sp.get("mine"),
      organization: sp.get("organization"),
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}

function parseIds(body: Record<string, unknown>): Array<{ type: TrashEntityType; id: string }> {
  const raw = Array.isArray(body.ids) ? body.ids : body.id && body.type ? [{ type: body.type, id: body.id }] : [];
  return raw
    .map((row) => {
      if (!row || typeof row !== "object") return null;
      const rec = row as { type?: unknown; id?: unknown };
      const type = String(rec.type || "");
      const id = String(rec.id || "");
      if (!id || !TRASH_ENTITY_TYPES.includes(type as TrashEntityType)) return null;
      return { type: type as TrashEntityType, id };
    })
    .filter((row): row is { type: TrashEntityType; id: string } => Boolean(row));
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(TRASH_SESSION_ROLES);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const ids = parseIds(body);
    if (!ids.length) return apiError("Выберите объекты");
    if (action === "restore") {
      const result = await restoreTrashItems(session, ids);
      return apiSuccess(result);
    }
    if (action === "delete_forever") {
      const result = await permanentlyDeleteTrashItems(session, ids);
      return apiSuccess(result);
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
