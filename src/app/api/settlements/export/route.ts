import { NextRequest, NextResponse } from "next/server";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { getFinancePermission } from "@/lib/nominal-account";
import { listSettlements, settlementQueryFromParams, type SettlementActor } from "@/lib/settlements-service";
import { buildSimpleXlsx } from "@/lib/simple-xlsx";
import { buildSettlementsPdf } from "@/lib/settlements-export";
import { formatCurrency, formatDate } from "@/lib/utils";

const ROLES: UserRole[] = ["carrier_owner", "admin", "dispatcher"];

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
    const format = sp.get("format") === "pdf" ? "pdf" : "xlsx";
    const data = await listSettlements(actor, settlementQueryFromParams(sp));

    const headers = [
      "№ рейса",
      "Контейнер",
      "Маршрут",
      "Дата выполнения",
      "Начислено",
      "Финансирование/зачёты",
      "Выплачено",
      "Остаток",
      "Статус",
    ];
    const table = data.rows.map((r) => [
      r.orderNumber,
      r.container,
      r.route,
      formatDate(r.completedAt),
      String(r.accrued),
      String(r.offsets),
      String(r.paid),
      String(r.remaining),
      r.statusLabel,
    ]);
    const report = [
      ["Отчёт по взаиморасчётам", ""],
      ["Баланс на начало", formatCurrency(data.summary.openingBalance || 0)],
      ["Начислено", formatCurrency(data.summary.accrued)],
      ["Финансирование и зачёты", formatCurrency(data.summary.offsets)],
      ["Выплачено", formatCurrency(data.summary.paid)],
      ["Корректировки", formatCurrency(data.summary.adjustments || 0)],
      ["Баланс на конец", formatCurrency(data.summary.closingBalance ?? data.summary.balance)],
      ["Доступно к выплате (сейчас)", formatCurrency(data.summary.available)],
      [],
    ];

    if (format === "pdf") {
      const bytes = await buildSettlementsPdf({
        title: "Выписка взаиморасчётов",
        summary: data.summary,
        rows: data.rows,
        operations: data.operations,
      });
      return new NextResponse(new Uint8Array(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": 'attachment; filename="settlements.pdf"',
        },
      });
    }

    const xlsx = await buildSimpleXlsx("Взаиморасчёты", headers, [
      ...report.map((r) => [r[0] || "", r[1] || "", "", "", "", "", "", "", ""]),
      ...table,
    ]);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": 'attachment; filename="settlements.xlsx"',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
