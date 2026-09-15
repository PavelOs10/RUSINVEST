import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import {
  acceptKit,
  archiveKit,
  cancelKit,
  changeKitDate,
  fixKit,
  generateKits,
  getKitDetail,
  listCarrierInvoiceRows,
  previewGenerate,
  returnKit,
  sendKit,
  type CarrierInvoiceActor,
} from "@/lib/carrier-invoices";
import { UserRole } from "@prisma/client";

const ROLES: UserRole[] = ["carrier_owner", "admin", "dispatcher"];

async function resolveActor(): Promise<CarrierInvoiceActor> {
  const session = await requireSession(ROLES);
  const isPlatform = session.role === "admin" || session.role === "dispatcher";
  const perms = isPlatform
    ? { canViewFinance: true, canManageFinance: true }
    : await getFinancePermission(session.id);
  if (!perms.canViewFinance && !isPlatform) {
    throw new Error("FORBIDDEN");
  }
  return {
    id: session.id,
    fullName: session.fullName,
    role: session.role,
    companyId: session.companyId,
    canView: true,
    canManage: isPlatform ? false : perms.canManageFinance,
    isPlatform,
  };
}

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveActor();
    const sp = request.nextUrl.searchParams;
    const kitId = sp.get("kitId");
    if (kitId) {
      return apiSuccess(await getKitDetail(actor, kitId));
    }
    const data = await listCarrierInvoiceRows(actor, {
      tab: sp.get("tab") || undefined,
      q: sp.get("q") || undefined,
      periodFrom: sp.get("periodFrom") || undefined,
      periodTo: sp.get("periodTo") || undefined,
      status: sp.get("status") || undefined,
      hasInvoice: sp.get("hasInvoice") || undefined,
      hasUpd: sp.get("hasUpd") || undefined,
      docsState: sp.get("docsState") || undefined,
      invoiceStatus: sp.get("invoiceStatus") || undefined,
      updStatus: sp.get("updStatus") || undefined,
      formedFrom: sp.get("formedFrom") || undefined,
      formedTo: sp.get("formedTo") || undefined,
      sentFrom: sp.get("sentFrom") || undefined,
      sentTo: sp.get("sentTo") || undefined,
      mergedOnly: sp.get("mergedOnly") || undefined,
      companyId: sp.get("companyId") || undefined,
    });
    return apiSuccess(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const actor = await resolveActor();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "");
    const tripIds = Array.isArray(body.tripIds) ? body.tripIds.map((id) => String(id)) : [];
    const kinds = Array.isArray(body.kinds) ? body.kinds.map((k) => String(k)) : [];
    const kitId = body.kitId ? String(body.kitId) : "";
    const merge = Boolean(body.merge);

    switch (action) {
      case "preview":
        return apiSuccess(await previewGenerate(actor, tripIds, kinds, merge));
      case "generate":
        return apiSuccess(await generateKits(actor, tripIds, kinds, merge, Boolean(body.asDraft)));
      case "send":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await sendKit(actor, kitId));
      case "return":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await returnKit(actor, kitId, String(body.reason || ""), body.code ? String(body.code) : undefined));
      case "accept":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await acceptKit(actor, kitId));
      case "cancel":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await cancelKit(actor, kitId, body.reason ? String(body.reason) : undefined));
      case "fix":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await fixKit(actor, kitId, kinds.length ? kinds : undefined));
      case "change_date":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await changeKitDate(actor, kitId, String(body.documentDate || ""), String(body.reason || "")));
      case "archive":
        if (!kitId) return apiError("Не указан комплект");
        return apiSuccess(await archiveKit(actor, kitId));
      default:
        return apiError("Неизвестное действие");
    }
  } catch (error) {
    return handleApiError(error);
  }
}
