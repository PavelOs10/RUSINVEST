import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import {
  contentDisposition,
  invoicePdfFileName,
} from "@/lib/carrier-invoice-options";
import { listCarrierInvoiceRows, type CarrierInvoiceActor } from "@/lib/carrier-invoices";
import { loadInvoiceForPdf, renderInvoicePdfBytes } from "@/lib/render-invoice-pdf";
import { UserRole } from "@prisma/client";
import JSZip from "jszip";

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
    const tripIds = (sp.get("tripIds") || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (!tripIds.length) {
      return new NextResponse("Не выбраны рейсы", { status: 400 });
    }
    const data = await listCarrierInvoiceRows(actor, { tab: "all", companyId: sp.get("companyId") || undefined });
    const rows = data.rows.filter((r) => tripIds.includes(r.tripId));
    const zip = new JSZip();

    for (const row of rows) {
      const docs = [
        row.invoice ? { id: row.invoice.id, kind: row.invoice.kind, number: row.invoice.number } : null,
        row.upd ? { id: row.upd.id, kind: "upd", number: row.upd.number } : null,
      ].filter(Boolean) as Array<{ id: string; kind: string; number: string }>;
      for (const doc of docs) {
        const invoice = await loadInvoiceForPdf(doc.id);
        if (!invoice) continue;
        const pdf = await renderInvoicePdfBytes(invoice);
        zip.file(invoicePdfFileName(row.orderNumber, doc.kind, doc.number), pdf);
      }
    }

    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": contentDisposition(`scheta-upd-${new Date().toISOString().slice(0, 10)}.zip`),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
