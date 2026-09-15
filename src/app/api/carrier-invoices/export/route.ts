import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import { listCarrierInvoiceRows, type CarrierInvoiceActor } from "@/lib/carrier-invoices";
import { buildSimpleXlsx } from "@/lib/simple-xlsx";
import { formatDate } from "@/lib/utils";
import { UserRole } from "@prisma/client";

const ROLES: UserRole[] = ["carrier_owner", "admin", "dispatcher"];

async function resolveActor(): Promise<CarrierInvoiceActor> {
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
    canManage: isPlatform ? false : perms.canManageFinance,
    isPlatform,
  };
}

export async function GET(request: NextRequest) {
  try {
    const actor = await resolveActor();
    const sp = request.nextUrl.searchParams;
    const ids = (sp.get("tripIds") || "").split(",").map((s) => s.trim()).filter(Boolean);
    const data = await listCarrierInvoiceRows(actor, {
      tab: sp.get("tab") || "all",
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
    const rows = ids.length ? data.rows.filter((r) => ids.includes(r.tripId)) : data.rows;
    const xlsx = await buildSimpleXlsx(
      "Счета и УПД",
      ["№ рейса", "Контейнер", "Дата выполнения", "Сумма", "№ счёта", "№ УПД", "Дата отправки", "Статус"],
      rows.map((r) => [
        r.orderNumber,
        r.container,
        formatDate(r.completedAt),
        String(Math.round(r.amount)),
        r.invoice?.number || "",
        r.upd?.number || "",
        formatDate(r.sentAt),
        r.statusLabel,
      ])
    );
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="invoices-upd-${new Date().toISOString().slice(0, 10)}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
