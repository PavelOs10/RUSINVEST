import prisma from "@/lib/prisma";
import { OPEN_TRIP_PROBLEM_STATUSES, ACTIVE_TRIP_STATUSES } from "@/lib/dispatcher-constants";
import { listOpsTeam } from "@/lib/ops-team";

function periodRange(period: string) {
  const to = new Date();
  const from = new Date(to);
  if (period === "day") from.setDate(from.getDate() - 1);
  else if (period === "week") from.setDate(from.getDate() - 7);
  else if (period === "quarter") from.setMonth(from.getMonth() - 3);
  else from.setMonth(from.getMonth() - 1);
  return { from, to };
}

function median(values: number[]) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function loadDispatcherAnalytics(period: string, canViewFinance: boolean) {
  const { from, to } = periodRange(period);
  const [
    ordersInPeriod,
    confirmedAssignments,
    tripsInPeriod,
    completedTrips,
    openProblems,
    closedProblems,
    awaitingDocs,
    backhauls,
    team,
    unassignedNow,
  ] = await Promise.all([
    prisma.order.findMany({
      where: {
        orderSource: "platform",
        createdAt: { gte: from, lte: to },
      },
      select: {
        id: true,
        createdAt: true,
        status: true,
        financialAdmission: true,
        shipperCompany: { select: { companyName: true } },
        assignments: {
          where: { status: "confirmed" },
          select: { confirmedAt: true, proposedAt: true },
          take: 1,
        },
      },
    }),
    prisma.orderAssignment.findMany({
      where: { status: "confirmed", confirmedAt: { gte: from, lte: to } },
      select: { confirmedAt: true, proposedAt: true, createdAt: true },
    }),
    prisma.trip.findMany({
      where: { createdAt: { gte: from, lte: to }, carrierCompanyId: { not: null } },
      select: {
        id: true,
        status: true,
        plannedArrivalAt: true,
        actualArrivalAt: true,
        issueFlag: true,
        carrierCompany: { select: { companyName: true } },
        order: { select: { id: true, orderNumber: true, shipperCompany: { select: { companyName: true } } } },
        financeRecord: canViewFinance ? { select: { revenueAmount: true } } : false,
      },
    }),
    prisma.trip.count({
      where: { status: "completed", actualArrivalAt: { gte: from, lte: to } },
    }),
    prisma.tripProblem.count({ where: { status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } } }),
    prisma.tripProblem.findMany({
      where: { closedAt: { gte: from, lte: to } },
      select: { createdAt: true, closedAt: true },
    }),
    prisma.trip.count({ where: { status: "awaiting_documents" } }),
    prisma.backhaulSuggestion.count({
      where: { createdAt: { gte: from, lte: to } },
    }),
    listOpsTeam(),
    prisma.order.count({
      where: {
        orderSource: "platform",
        markedForDeletion: false,
        financialAdmission: "admitted",
        status: { in: ["verified", "published"] },
        assignments: { none: { status: "confirmed" } },
      },
    }),
  ]);

  const assignMinutes = confirmedAssignments
    .map((a) => {
      const start = a.proposedAt || a.createdAt;
      const end = a.confirmedAt;
      if (!start || !end) return null;
      return (end.getTime() - start.getTime()) / 60000;
    })
    .filter((n): n is number => n != null && Number.isFinite(n) && n >= 0);

  const arrivalFacts = tripsInPeriod.filter((t) => t.plannedArrivalAt && t.actualArrivalAt);
  const lateArrivals = arrivalFacts.filter(
    (t) => t.actualArrivalAt && t.plannedArrivalAt && t.actualArrivalAt > t.plannedArrivalAt
  ).length;

  const closeHours = closedProblems
    .map((p) => (p.closedAt && p.createdAt ? (p.closedAt.getTime() - p.createdAt.getTime()) / 3600000 : null))
    .filter((n): n is number => n != null && n >= 0);

  const shipperCounts = new Map<string, number>();
  const carrierCounts = new Map<string, number>();
  for (const trip of tripsInPeriod) {
    const shipper = trip.order.shipperCompany.companyName;
    shipperCounts.set(shipper, (shipperCounts.get(shipper) || 0) + 1);
    const carrier = trip.carrierCompany?.companyName;
    if (carrier) carrierCounts.set(carrier, (carrierCounts.get(carrier) || 0) + 1);
  }

  const top = (map: Map<string, number>) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([name, count]) => ({ name, count }));

  let gmv: number | null = null;
  if (canViewFinance) {
    gmv = tripsInPeriod.reduce((sum, t) => {
      const rec = t.financeRecord;
      const amount = rec && typeof rec === "object" && "revenueAmount" in rec ? Number(rec.revenueAmount || 0) : 0;
      return sum + (Number.isFinite(amount) ? amount : 0);
    }, 0);
  }

  const admitted = ordersInPeriod.filter((o) => o.financialAdmission === "admitted").length;
  const assigned = ordersInPeriod.filter((o) =>
    ["assigned", "in_progress", "completed", "docs_pending", "closed"].includes(o.status)
  ).length;

  return {
    generatedAt: new Date().toISOString(),
    period,
    from: from.toISOString(),
    to: to.toISOString(),
    sample: {
      orders: ordersInPeriod.length,
      trips: tripsInPeriod.length,
      problemsClosed: closedProblems.length,
    },
    kpis: [
      {
        id: "new_orders",
        label: "Заявки за период",
        value: ordersInPeriod.length,
        href: "/dispatcher/orders",
        formula: "COUNT(orders) где orderSource=platform и createdAt в периоде",
        source: "orders",
      },
      {
        id: "unassigned",
        label: "Без перевозчика (сейчас)",
        value: unassignedNow,
        href: "/dispatcher/orders?queue=assign",
        formula: "COUNT заявок platform, admitted, verified/published, без confirmed assignment. Не рейсы.",
        source: "orders + order_assignments",
      },
      {
        id: "assign_share",
        label: "Доля назначенных",
        value: admitted ? Math.round((assigned / admitted) * 100) : 0,
        suffix: "%",
        href: "/dispatcher/orders",
        formula: "назначенные / допущенные заявки периода × 100",
        source: "orders.status, financialAdmission",
      },
      {
        id: "assign_median",
        label: "Медиана до подтверждения, мин",
        value: assignMinutes.length ? Math.round(median(assignMinutes) || 0) : null,
        href: "/dispatcher/orders?queue=assign",
        formula: "медиана (confirmedAt − proposedAt) по подтверждениям периода",
        source: "order_assignments",
        sample: assignMinutes.length,
      },
      {
        id: "late_arrivals",
        label: "Факт позже плана",
        value: arrivalFacts.length ? lateArrivals : null,
        href: "/dispatcher/trips?filter=active",
        formula: "COUNT рейсов с actualArrivalAt > plannedArrivalAt; без порога SLA",
        source: "trips.plannedArrivalAt / actualArrivalAt",
        sample: arrivalFacts.length,
      },
      {
        id: "active_trips",
        label: "Активные рейсы",
        value: tripsInPeriod.filter((t) => ACTIVE_TRIP_STATUSES.includes(t.status as (typeof ACTIVE_TRIP_STATUSES)[number])).length,
        href: "/dispatcher/trips?filter=active",
        formula: "рейсы периода в рабочих статусах исполнения",
        source: "trips.status",
      },
      {
        id: "open_problems",
        label: "Открытые проблемы",
        value: openProblems,
        href: "/dispatcher/problems",
        formula: "COUNT(trip_problems) в open/in_progress/waiting",
        source: "trip_problems.status",
      },
      {
        id: "problem_speed",
        label: "Медиана закрытия, ч",
        value: closeHours.length ? Math.round((median(closeHours) || 0) * 10) / 10 : null,
        href: "/dispatcher/problems?status=closed",
        formula: "медиана (closedAt − createdAt) по закрытым в периоде",
        source: "trip_problems",
        sample: closeHours.length,
      },
      {
        id: "docs",
        label: "Ждут документы",
        value: awaitingDocs,
        href: "/dispatcher/documents",
        formula: "COUNT(trips) где status=awaiting_documents, сейчас",
        source: "trips.status",
      },
      {
        id: "completed",
        label: "Завершено за период",
        value: completedTrips,
        href: "/dispatcher/trips",
        formula: "COUNT(trips) completed с actualArrivalAt в периоде",
        source: "trips",
      },
      {
        id: "backhaul",
        label: "Предложения обратки",
        value: backhauls,
        href: "/dispatcher/backhaul",
        formula: "COUNT(backhaul_suggestions) createdAt в периоде",
        source: "backhaul_suggestions",
      },
      ...(canViewFinance
        ? [
            {
              id: "gmv",
              label: "Оборот завершённых, ₽",
              value: Math.round(gmv || 0),
              href: "/dispatcher/invoices",
              formula: "SUM(finance_records.revenueAmount) по рейсам периода",
              source: "finance_records",
              money: true,
            },
          ]
        : []),
    ],
    slices: {
      shippers: top(shipperCounts),
      carriers: top(carrierCounts),
      team: team.map((u) => ({
        name: u.fullName,
        zone: u.opsZone,
        status: u.opsStatus,
        load: u.load.total,
        href: "/dispatcher/users",
      })),
    },
  };
}
