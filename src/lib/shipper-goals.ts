import prisma from "@/lib/prisma";
import { getCreditSnapshot } from "@/lib/credit-limit-service";
import { decimalToNumber } from "@/lib/utils";

function startOfPeriod(period: "month" | "quarter" | "year") {
  const now = new Date();
  if (period === "year") return new Date(now.getFullYear(), 0, 1);
  if (period === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return new Date(now.getFullYear(), q, 1);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

export async function getShipperGoals(companyId: string, period: "month" | "quarter" | "year" = "month") {
  const from = startOfPeriod(period);
  const now = new Date();

  const [orders, invoices, credit] = await Promise.all([
    prisma.order.findMany({
      where: {
        shipperCompanyId: companyId,
        orderSource: "platform",
        markedForDeletion: false,
        createdAt: { gte: from },
      },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        financialAdmission: true,
        ratePrice: true,
        pickupCity: true,
        dropoffCity: true,
        createdAt: true,
        trips: {
          select: { id: true, status: true, actualArrivalAt: true, etaAt: true },
          take: 1,
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.invoice.findMany({
      where: {
        companyId,
        markedForDeletion: false,
        createdAt: { gte: from },
      },
      select: {
        id: true,
        invoiceNumber: true,
        amount: true,
        paidAmount: true,
        status: true,
        dueDate: true,
        paidAt: true,
        trip: { select: { order: { select: { id: true, orderNumber: true } } } },
      },
    }),
    getCreditSnapshot(companyId).catch(() => null),
  ]);

  const closed = orders.filter((o) => ["completed", "docs_pending", "closed"].includes(o.status));
  const inWork = orders.filter((o) => ["assigned", "in_progress", "published", "verified"].includes(o.status));
  const awaitingFinance = orders.filter(
    (o) => o.financialAdmission === "awaiting_decision" || o.status === "awaiting_financial_decision"
  );
  const turnover = invoices.reduce((s, inv) => s + decimalToNumber(inv.amount), 0);
  const paid = invoices.reduce((s, inv) => s + decimalToNumber(inv.paidAmount), 0);
  const overdue = invoices.filter((inv) => {
    if (inv.status === "paid" || inv.status === "cancelled") return false;
    return inv.dueDate && new Date(inv.dueDate) < now && decimalToNumber(inv.amount) - decimalToNumber(inv.paidAmount) > 0.009;
  });
  const onTimePaid = invoices.filter((inv) => {
    if (!inv.paidAt || !inv.dueDate) return false;
    return new Date(inv.paidAt) <= new Date(inv.dueDate);
  });

  const discipline =
    invoices.length === 0
      ? "нет счетов за период"
      : overdue.length === 0
        ? "просрочки нет"
        : `просрочено ${overdue.length} из ${invoices.length}`;

  const cooperation =
    overdue.length > 0
      ? "есть просрочка — сначала закройте счета"
      : closed.length > 0
        ? "сотрудничество по факту закрытых перевозок"
        : inWork.length > 0
          ? "есть перевозки в работе"
          : "за период фактов пока мало";

  const obstacles: Array<{ title: string; href: string; detail: string }> = [];
  if (awaitingFinance.length) {
    obstacles.push({
      title: "Заявки ждут финансовое решение",
      href: "/shipper/credit",
      detail: `${awaitingFinance.length} заявок не ушли в работу из‑за лимита`,
    });
  }
  if (overdue.length) {
    obstacles.push({
      title: "Просроченные счета",
      href: "/shipper/invoices",
      detail: overdue.map((i) => i.invoiceNumber).slice(0, 5).join(", "),
    });
  }

  const recommendations: Array<{ title: string; href: string; detail: string }> = [];
  if (overdue.length === 0 && closed.length > 0) {
    recommendations.push({
      title: "Можно запросить пересмотр лимита или отсрочки",
      href: "/shipper/credit",
      detail: "Запрос уходит на рассмотрение РУСИНВЕСТ. Пороги не задаются в кабинете заказчика.",
    });
  }
  if (inWork.length) {
    recommendations.push({
      title: "Следите за ETA по перевозкам в работе",
      href: "/shipper?group=in_progress",
      detail: `${inWork.length} заявок сейчас в работе`,
    });
  }

  return {
    period: { key: period, from: from.toISOString(), to: now.toISOString() },
    generatedAt: now.toISOString(),
    volume: {
      created: orders.length,
      closed: closed.length,
      inWork: inWork.length,
      awaitingFinance: awaitingFinance.length,
      facts: closed.slice(0, 12).map((o) => ({
        id: o.id,
        label: `${o.orderNumber}: ${o.pickupCity} → ${o.dropoffCity}`,
        href: `/shipper/orders/${o.id}`,
        status: o.status,
      })),
    },
    turnover: {
      invoiced: turnover,
      paid,
      invoiceCount: invoices.length,
      facts: invoices.slice(0, 12).map((inv) => ({
        id: inv.id,
        label: `${inv.invoiceNumber} · ${decimalToNumber(inv.amount)} ₽`,
        href: `/shipper/invoices`,
        status: inv.status,
      })),
    },
    discipline: {
      label: discipline,
      overdueCount: overdue.length,
      onTimePaid: onTimePaid.length,
      facts: overdue.slice(0, 12).map((inv) => ({
        id: inv.id,
        label: `${inv.invoiceNumber} до ${inv.dueDate.toISOString().slice(0, 10)}`,
        href: "/shipper/invoices",
        status: inv.status,
      })),
    },
    cooperation: {
      label: cooperation,
      credit: credit
        ? {
            limit: credit.terms?.limitAmount ?? null,
            free: credit.terms?.freeAmount ?? null,
            defermentDays: credit.terms?.defermentDays ?? null,
          }
        : null,
    },
    obstacles,
    recommendations,
  };
}
