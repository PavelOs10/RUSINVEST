import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TableCard } from "@/components/ui/table-card";
import { OrdersTable } from "@/components/features/tables";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import { ORDER_DISPATCH_PRIORITY_LABELS, ORDER_INTAKE_CHANNEL_LABELS } from "@/lib/order-intake";
import Link from "next/link";
import type { OrderStatus, Prisma } from "@prisma/client";

export const dynamic = "force-dynamic";

export default async function DispatcherOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; queue?: string; intakeChannel?: string; dispatchPriority?: string }>;
}) {
  await requireSession(["dispatcher", "admin"]);
  if (!(await requireSession(["dispatcher", "admin"]))) redirect("/login");

  const { status, queue, intakeChannel, dispatchPriority } = await searchParams;
  const awaiting = status === "awaiting_financial_decision";
  const where: Prisma.OrderWhereInput = {
    orderSource: "platform",
    ...(intakeChannel === "cabinet" || intakeChannel === "api" || intakeChannel === "rusinvest_manual"
      ? { intakeChannel }
      : {}),
    ...(dispatchPriority === "normal" || dispatchPriority === "high" || dispatchPriority === "urgent"
      ? { dispatchPriority }
      : {}),
  };

  if (queue === "assign") {
    where.financialAdmission = "admitted";
    where.status = { in: ["verified", "published"] };
    where.assignments = { none: { status: "confirmed" } };
  } else if (awaiting) {
    where.status = "awaiting_financial_decision";
  } else if (status) {
    where.status = status as OrderStatus;
    where.financialAdmission = "admitted";
  } else {
    where.financialAdmission = "admitted";
    where.status = { not: "awaiting_financial_decision" };
  }

  const orders = await prisma.order.findMany({
    where,
    include: { shipperCompany: { select: { companyName: true } } },
    orderBy: { createdAt: "desc" },
  });

  const statuses = [
    "new",
    "verified",
    "awaiting_financial_decision",
    "published",
    "assigned",
    "in_progress",
    "completed",
    "docs_pending",
    "closed",
  ];

  const filterQs = (extra: Record<string, string>) => {
    const params = new URLSearchParams();
    Object.entries({ intakeChannel: intakeChannel || "", dispatchPriority: dispatchPriority || "", ...extra }).forEach(
      ([k, v]) => {
        if (v) params.set(k, v);
      }
    );
    const q = params.toString();
    return q ? `?${q}` : "";
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Заявки</h1>
        <Link
          href="/dispatcher/orders/new"
          className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white hover:bg-brand/90"
        >
          Создать вручную
        </Link>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link
          href={`/dispatcher/orders${filterQs({})}`}
          className={`rounded-lg px-3 py-1.5 text-sm ${!status && queue !== "assign" ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}
        >
          Допущенные
        </Link>
        <Link
          href={`/dispatcher/orders${filterQs({ queue: "assign" })}`}
          className={`rounded-lg px-3 py-1.5 text-sm ${queue === "assign" ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}
        >
          К назначению
        </Link>
        {statuses.map((s) => (
          <Link
            key={s}
            href={`/dispatcher/orders${filterQs({ status: s })}`}
            className={`rounded-lg px-3 py-1.5 text-sm ${status === s ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}
          >
            {ORDER_STATUS_LABELS[s] || s}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {Object.entries(ORDER_INTAKE_CHANNEL_LABELS).map(([value, label]) => (
          <Link
            key={value}
            href={`/dispatcher/orders${filterQs({
              ...(status ? { status } : {}),
              ...(queue ? { queue } : {}),
              intakeChannel: intakeChannel === value ? "" : value,
            })}`}
            className={`rounded-lg px-3 py-1.5 ${intakeChannel === value ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:bg-surface-hover"}`}
          >
            {label}
          </Link>
        ))}
        {Object.entries(ORDER_DISPATCH_PRIORITY_LABELS).map(([value, label]) => (
          <Link
            key={value}
            href={`/dispatcher/orders${filterQs({
              ...(status ? { status } : {}),
              ...(queue ? { queue } : {}),
              dispatchPriority: dispatchPriority === value ? "" : value,
            })}`}
            className={`rounded-lg px-3 py-1.5 ${dispatchPriority === value ? "bg-surface-hover text-foreground" : "text-muted-foreground hover:bg-surface-hover"}`}
          >
            {label}
          </Link>
        ))}
      </div>

      <TableCard tableId="dispatcher-orders" title="Рабочий реестр" defaultFontSize={12}>
        <OrdersTable orders={orders} basePath="/dispatcher" showShipper tableId="dispatcher-orders" />
      </TableCard>
    </div>
  );
}
