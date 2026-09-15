import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import { validateDocumentBuffer } from "@/lib/document-file";
import {
  listSettlements,
  getSettlementDetail,
  previewPayout,
  executePayout,
  reportDiscrepancy,
  updateDiscrepancy,
  createManualAdjustment,
  settlementQueryFromParams,
  type SettlementActor,
} from "@/lib/settlements-service";

const ROLES: UserRole[] = ["carrier_owner", "admin", "dispatcher"];
const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

async function resolveActor(): Promise<SettlementActor> {
  const session = await requireSession(ROLES);
  const isPlatform = session.role === "admin" || session.role === "dispatcher";
  const perms = isPlatform
    ? { canViewFinance: true, canManageFinance: true }
    : await getFinancePermission(session.id);
  if (!perms.canViewFinance && !isPlatform) throw new Error("FORBIDDEN");
  return {
    id: session.id,
    fullName: session.fullName,
    role: session.role,
    companyId: session.companyId,
    canView: true,
    canManage: isPlatform ? true : perms.canManageFinance,
    isPlatform,
  };
}

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveActor();
    const sp = request.nextUrl.searchParams;
    const tripId = sp.get("tripId");
    if (tripId) {
      const detail = await getSettlementDetail(actor, tripId);
      return apiSuccess(detail);
    }
    const data = await listSettlements(actor, settlementQueryFromParams(sp));
    return apiSuccess({ ...data, permissions: { canManage: actor.canManage, isPlatform: actor.isPlatform } });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveActor();
    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const action = String(form.get("action") || "");
      if (action === "discrepancy") {
        const file = form.get("file");
        let saved: { path: string; name: string; size: number; mime: string } | undefined;
        if (file instanceof File && file.size > 0) {
          const buffer = Buffer.from(await file.arrayBuffer());
          const invalid = validateDocumentBuffer({
            originalName: file.name,
            mimeType: file.type,
            size: file.size,
            buffer,
          });
          if (invalid) return apiError(invalid);
          const dir = path.resolve(UPLOAD_DIR, "settlements");
          await mkdir(dir, { recursive: true });
          const ext = path.extname(file.name).toLowerCase() || ".bin";
          const stored = `${randomUUID()}${ext}`;
          await writeFile(path.join(dir, stored), buffer);
          saved = {
            path: `settlements/${stored}`,
            name: file.name,
            size: file.size,
            mime: file.type || "application/octet-stream",
          };
        }
        const row = await reportDiscrepancy(actor, {
          tripId: String(form.get("tripId") || ""),
          amount: Number(form.get("amount")),
          description: String(form.get("description") || ""),
          file: saved,
        });
        return apiSuccess({ id: row.id });
      }
      return apiError("Неизвестное действие");
    }

    const body = await request.json();
    const action = String(body.action || "");
    const tripIds = Array.isArray(body.tripIds) ? body.tripIds.map(String) : body.tripId ? [String(body.tripId)] : [];

    if (action === "preview_payout") {
      const quote = await previewPayout(actor, tripIds);
      return apiSuccess(quote);
    }
    if (action === "payout") {
      const result = await executePayout(actor, tripIds, body.mode ? String(body.mode) : undefined);
      return apiSuccess(result);
    }
    if (action === "discrepancy_update") {
      const updated = await updateDiscrepancy(actor, String(body.id || ""), {
        action: body.next as "taken" | "checking" | "adjusted" | "rejected" | "closed",
        comment: body.comment ? String(body.comment) : undefined,
        amount: body.amount != null ? Number(body.amount) : undefined,
      });
      return apiSuccess(updated);
    }
    if (action === "adjustment") {
      const row = await createManualAdjustment(actor, {
        tripId: body.tripId ? String(body.tripId) : undefined,
        amount: Number(body.amount),
        basis: String(body.basis || ""),
        comment: body.comment ? String(body.comment) : undefined,
        category: body.category ? String(body.category) : undefined,
        kind: body.kind ? String(body.kind) : undefined,
      });
      return apiSuccess(row);
    }
    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}
