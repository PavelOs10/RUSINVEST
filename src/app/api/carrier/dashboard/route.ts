import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { tripFinancials } from "@/lib/services";
import { DRIVER_NEXT_STATUS, DRIVER_WORKFLOW_STEPS, TRIP_STATUS_LABELS } from "@/lib/constants";
import { computeTripKit } from "@/lib/trip-document-kit";
import { computeMaintenanceStatus } from "@/lib/planned-maintenance";
import { formatOrderRoute, getContainerShortLabel, MARKETPLACE_ORDER_STATUSES } from "@/lib/order-options";
import { estimateCityDistance } from "@/lib/distances";
import { listSettlements, type SettlementActor } from "@/lib/settlements-service";
import { resolveFleetSummaryPeriod } from "@/lib/fleet-summary-period";
import { ACTIVE_PROBLEM_STATUSES } from "@/lib/fleet-problem-options";
import { decimalToNumber } from "@/lib/utils";
import type { OrderStatus } from "@prisma/client";

function periodStart(period: string) {
  const now = new Date();
  if (period === "year") return new Date(now.getFullYear(), 0, 1);
  if (period === "quarter") {
    const q = Math.floor(now.getMonth() / 3) * 3;
    return new Date(now.getFullYear(), q, 1);
  }
  return new Date(now.getFullYear(), now.getMonth(), 1);
}

function previousPeriodStart(period: string, start: Date) {
  if (period === "year") return new Date(start.getFullYear() - 1, 0, 1);
  if (period === "quarter") return new Date(start.getFullYear(), start.getMonth() - 3, 1);
  return new Date(start.getFullYear(), start.getMonth() - 1, 1);
}

function periodCaption(period: string, fromIso?: string, toIso?: string) {
  if (period === "today") return "за сегодня";
  if (period === "7d") return "за 7 дней";
  if (period === "quarter") return "за квартал";
  if (period === "year") return "за год";
  if (period === "custom" && fromIso && toIso) return `за ${fromIso} — ${toIso}`;
  return "за выбранный период";
}

function nextStage(status: string) {
  const next = DRIVER_NEXT_STATUS[status];
  const step = DRIVER_WORKFLOW_STEPS.find((s) => s.status === (next || status));
  if (status === "awaiting_documents") return { action: "Оформить документы", hint: step?.hint || "" };
  if (status === "issue") return { action: "Разобрать проблему", hint: "Откройте рейс" };
  if (status === "completed") return { action: "Контроль закрытия", hint: "" };
  return { action: step?.label || "Следующий этап", hint: step?.hint || "" };
}

function minutesBetween(a: Date | null | undefined, b: Date) {
  if (!a) return null;
  return Math.round((b.getTime() - a.getTime()) / 60000);
}

type Signal = {
  objectId: string;
  objectType: string;
  objectLabel: string;
  href: string;
  priority: "critical" | "action" | "info";
  problem: string;
  nextAction: string;
  due: string | null;
  owner: string | null;
};

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const url = new URL(request.url);
    const period = url.searchParams.get("period") || "month";
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const now = new Date();

    let start = periodStart(period);
    let prevStart = previousPeriodStart(period, start);
    let rangeEnd = now;
    let fromIso: string | undefined;
    let toIso: string | undefined;
    if (period === "today" || period === "7d" || period === "custom") {
      const resolved = resolveFleetSummaryPeriod({
        period: period === "7d" ? "7d" : period,
        from,
        to,
      });
      start = resolved.start;
      prevStart = resolved.prevStart;
      rangeEnd = resolved.end;
      fromIso = resolved.fromIso;
      toIso = resolved.toIso;
    }

    const trips = await prisma.trip.findMany({
      where: {
        carrierCompanyId: session.companyId,
        order: { orderSource: "platform" },
        createdAt: { gte: prevStart },
      },
      include: {
        order: { select: { orderNumber: true, ratePrice: true } },
        financeRecord: true,
      },
    });

    const inPeriod = trips.filter((t) => t.createdAt >= start && t.createdAt < rangeEnd);
    const prevPeriod = trips.filter((t) => t.createdAt >= prevStart && t.createdAt < start);

    const sumRevenue = (list: typeof trips) => list.reduce((sum, t) => sum + tripFinancials(t).revenue, 0);
    const sumMargin = (list: typeof trips) => list.reduce((sum, t) => sum + tripFinancials(t).margin, 0);
    const sumCosts = (list: typeof trips) => list.reduce((sum, t) => sum + tripFinancials(t).costs, 0);

    const completedInPeriod = inPeriod.filter((t) => t.status === "completed");
    const completedPrevPeriod = prevPeriod.filter((t) => t.status === "completed");

    const revenue = sumRevenue(completedInPeriod);
    const prevRevenue = sumRevenue(completedPrevPeriod);
    const margin = sumMargin(completedInPeriod);
    const prevMargin = sumMargin(completedPrevPeriod);

    const revenueChange = prevRevenue > 0 ? Math.round(((revenue - prevRevenue) / prevRevenue) * 100) : revenue > 0 ? 100 : 0;
    const marginChange = prevMargin > 0 ? Math.round(((margin - prevMargin) / prevMargin) * 100) : margin > 0 ? 100 : 0;

    const monthlyMap = new Map<string, number>();
    const marginMonth = new Map<string, number>();
    const costMonth = new Map<string, number>();
    for (const t of completedInPeriod) {
      const key = `${t.createdAt.getFullYear()}-${String(t.createdAt.getMonth() + 1).padStart(2, "0")}`;
      const f = tripFinancials(t);
      monthlyMap.set(key, (monthlyMap.get(key) || 0) + f.revenue);
      marginMonth.set(key, (marginMonth.get(key) || 0) + f.margin);
      costMonth.set(key, (costMonth.get(key) || 0) + f.costs);
    }
    const revenueByMonth = [...monthlyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));
    const marginByMonth = [...marginMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));
    const costsByMonth = [...costMonth.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, amount]) => ({ month, amount }));

    const statusCounts: Record<string, number> = {};
    for (const t of inPeriod) {
      const label = TRIP_STATUS_LABELS[t.status] || t.status;
      statusCounts[label] = (statusCounts[label] || 0) + 1;
    }
    const tripsByStatus = Object.entries(statusCounts).map(([name, value]) => ({ name, value }));

    const marginByTrip = completedInPeriod.slice(0, 8).map((t) => {
      const f = tripFinancials(t);
      return { name: t.order.orderNumber, margin: f.margin, revenue: f.revenue, costs: f.costs, costsEntered: f.costsEntered };
    });

    const activeTrips = inPeriod.filter((t) => !["completed", "issue"].includes(t.status)).length;
    const completedTrips = completedInPeriod.length;
    const pendingPayment = inPeriod
      .filter((t) => t.financeRecord && ["unpaid", "partial", "overdue"].includes(t.financeRecord.paymentStatus))
      .reduce((sum, t) => sum + tripFinancials(t).revenue, 0);

    const totalCosts = sumCosts(completedInPeriod);
    const pendingCosts = completedInPeriod.filter((t) => {
      const f = tripFinancials(t);
      return f.revenue > 0 && !f.costsEntered;
    }).length;

    const profitability = revenue > 0 ? Math.round((margin / revenue) * 100) : 0;

    const recentTrips = [...inPeriod]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 8)
      .map((t) => {
        const f = tripFinancials(t);
        return {
          id: t.id,
          orderNumber: t.order.orderNumber,
          status: t.status,
          revenue: f.revenue,
          margin: f.margin,
          costsEntered: f.costsEntered,
        };
      });

    const sourceWarnings: string[] = [];
    const actor: SettlementActor = {
      id: session.id,
      fullName: session.fullName,
      role: session.role,
      companyId: session.companyId,
      canView: true,
      canManage: false,
      isPlatform: false,
    };

    let availableToReceive: number | null = null;
    let availableTripCount: number | null = null;
    let rusinvestBalance: number | null = null;
    let periodBalance: number | null = null;
    let financing: Array<{ name: string; received: number; repaid: number; leftover: number; href: string }> = [];
    let forecast: { total: number | null; buckets: Array<{ label: string; amount: number }> } = { total: null, buckets: [] };

    try {
      const [live, hist] = await Promise.all([
        listSettlements(actor, { period: "all" }),
        listSettlements(actor, {
          period: period === "7d" ? "week" : period,
          periodFrom: from || undefined,
          periodTo: to || undefined,
        }),
      ]);
      availableToReceive = live.summary.available;
      availableTripCount = live.counts.available ?? null;
      rusinvestBalance = live.summary.balance;
      periodBalance = hist.summary.balance;
      financing = (live.financingGroups || [])
        .filter((g): g is NonNullable<typeof g> => Boolean(g))
        .slice(0, 4)
        .map((g) => ({
          name: g.title || "Финансирование",
          received: g.received,
          repaid: g.repaid,
          leftover: g.leftover,
          href: g.href || "/carrier/financing/business",
        }));
      const upcoming = live.rows
        .filter((r) => r.remaining > 0 && r.plannedPayoutAt)
        .slice()
        .sort((a, b) => new Date(a.plannedPayoutAt || 0).getTime() - new Date(b.plannedPayoutAt || 0).getTime());
      const horizon = new Date(now.getTime() + 30 * 86400000);
      const in30 = upcoming.filter((r) => r.plannedPayoutAt && new Date(r.plannedPayoutAt) <= horizon);
      if (in30.length) {
        const total = in30.reduce((s, r) => s + r.remaining, 0);
        const t1 = new Date(now.getTime() + 10 * 86400000);
        const t2 = new Date(now.getTime() + 20 * 86400000);
        forecast = {
          total,
          buckets: [
            { label: `до ${t1.toLocaleDateString("ru-RU")}`, amount: in30.filter((r) => new Date(r.plannedPayoutAt || 0) <= t1).reduce((s, r) => s + r.remaining, 0) },
            { label: "10–20 дней", amount: in30.filter((r) => {
              const d = new Date(r.plannedPayoutAt || 0);
              return d > t1 && d <= t2;
            }).reduce((s, r) => s + r.remaining, 0) },
            { label: "20–30 дней", amount: in30.filter((r) => new Date(r.plannedPayoutAt || 0) > t2).reduce((s, r) => s + r.remaining, 0) },
          ],
        };
      }
    } catch {
      sourceWarnings.push("Взаиморасчёты временно недоступны");
    }

    const opsTrips = await prisma.trip.findMany({
      where: { carrierCompanyId: session.companyId, order: { markedForDeletion: false } },
      include: {
        order: {
          select: {
            orderNumber: true,
            pickupCity: true,
            dropoffCity: true,
            portCode: true,
            orderDirection: true,
            customsRegime: true,
            customsAddress: true,
            containerNumbers: true,
            requiredDocumentTypes: true,
            optionalDocumentTypes: true,
            pickupType: true,
            orderSource: true,
            ratePrice: true,
          },
        },
        assignedVehicle: {
          select: {
            id: true,
            truckNumber: true,
            fuelTelematicsState: { select: { lastGlonassAt: true } },
          },
        },
        assignedDriver: { select: { fullName: true } },
        documents: { select: { documentType: true, verificationStatus: true, markedForDeletion: true } },
        financeRecord: true,
        invoices: { select: { id: true, invoiceNumber: true, documentKind: true, edoStatus: true, markedForDeletion: true } },
      },
    });

    const activeNow = opsTrips.filter((t) => !["completed"].includes(t.status));
    const assignedNow = opsTrips.filter((t) => !["completed", "issue"].includes(t.status));

    const inTransit = activeNow
      .filter((t) => !["awaiting_documents"].includes(t.status) || t.status === "en_route" || ["assigned", "accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned", "issue"].includes(t.status))
      .slice(0, 8)
      .map((t) => {
        const telematicsAt = t.assignedVehicle?.fuelTelematicsState?.lastGlonassAt || null;
        const telematicsAgeMin = minutesBetween(telematicsAt, now);
        const stale = telematicsAgeMin != null && telematicsAgeMin > 20;
        const eta = t.etaAt;
        const delayMin =
          t.plannedArrivalAt && eta ? Math.round((eta.getTime() - t.plannedArrivalAt.getTime()) / 60000) : t.plannedArrivalAt && now > t.plannedArrivalAt && !["completed"].includes(t.status)
            ? minutesBetween(t.plannedArrivalAt, now)
            : 0;
        const stage = nextStage(t.status);
        return {
          id: t.id,
          orderNumber: t.order.orderNumber,
          vehicle: t.assignedVehicle?.truckNumber || null,
          driver: t.assignedDriver?.fullName || null,
          route: formatOrderRoute(t.order),
          container: t.order.containerNumbers?.[0] || null,
          status: t.status,
          statusLabel: TRIP_STATUS_LABELS[t.status] || t.status,
          nextAction: stage.action,
          eta: eta ? eta.toISOString() : null,
          etaStale: stale || !telematicsAt,
          delayMinutes: delayMin || 0,
          telematicsAgeMin,
          href: `/carrier/trips/${t.id}`,
        };
      });

    const recentCompleted = opsTrips
      .filter((t) => t.status === "completed" && t.createdAt >= start && t.createdAt < rangeEnd)
      .sort((a, b) => (b.actualArrivalAt || b.createdAt).getTime() - (a.actualArrivalAt || a.createdAt).getTime())
      .slice(0, 8)
      .map((t) => {
        const f = tripFinancials(t);
        const kit = computeTripKit({ order: t.order, documents: t.documents, completedAt: t.actualArrivalAt });
        const pay = t.financeRecord?.paymentStatus || null;
        return {
          id: t.id,
          orderNumber: t.order.orderNumber,
          container: t.order.containerNumbers?.[0] || null,
          route: formatOrderRoute(t.order),
          revenue: f.revenue,
          margin: f.margin,
          costsEntered: f.costsEntered,
          documentsLabel: kit.kitStatusLabel,
          documentsStatus: kit.kitStatus,
          payment: pay,
          status: t.status,
          href: `/carrier/trips/${t.id}`,
          attention: kit.attention || pay === "overdue",
        };
      });

    const vehicles = await prisma.vehicle.findMany({
      where: { companyId: session.companyId, vehicleKind: "truck" },
      select: {
        id: true,
        truckNumber: true,
        availabilityStatus: true,
        fleetStatus: true,
        currentCity: true,
        containerTypesSupported: true,
        vehicleType: true,
      },
    });
    const problems = await prisma.fleetProblem.findMany({
      where: { companyId: session.companyId, status: { in: [...ACTIVE_PROBLEM_STATUSES] } },
      select: {
        id: true,
        vehicleId: true,
        title: true,
        priority: true,
        status: true,
        operationBan: true,
        dueDate: true,
        responsibleName: true,
        vehicle: { select: { truckNumber: true } },
      },
    });
    const reminders = await prisma.serviceReminder.findMany({
      where: { companyId: session.companyId, enabled: true },
      include: { vehicle: { select: { truckNumber: true, odometerKm: true, engineHours: true } } },
    });
    const fines = await prisma.fine.findMany({
      where: { companyId: session.companyId, status: { in: ["unpaid", "overdue"] } },
      select: { id: true, fineNumber: true, dueDate: true, amount: true, vehicle: { select: { truckNumber: true } } },
      take: 20,
    });
    const accidents = await prisma.accident.findMany({
      where: { companyId: session.companyId, status: { notIn: ["closed", "cancelled", "denied"] } },
      select: { id: true, status: true, severity: true, vehiclePlate: true, canContinue: true },
      take: 20,
    });
    const kits = await prisma.financialDocumentKit.findMany({
      where: { companyId: session.companyId, status: { in: ["needs_correction", "under_review"] } },
      select: { id: true, status: true, rejectionReason: true },
      take: 10,
    });
    const proposedAssignments = await prisma.orderAssignment.findMany({
      where: {
        carrierCompanyId: session.companyId,
        status: "proposed",
        order: {
          markedForDeletion: false,
          financialAdmission: "admitted",
          assignments: { none: { status: "confirmed" } },
        },
      },
      select: {
        id: true,
        orderId: true,
        order: { select: { orderNumber: true } },
      },
      take: 20,
    });

    const criticalVehicleIds = new Set(
      problems.filter((p) => p.priority === "critical" || p.operationBan).map((p) => p.vehicleId).filter(Boolean) as string[]
    );
    const repairIds = new Set(vehicles.filter((v) => v.availabilityStatus === "maintenance" || v.fleetStatus === "repair").map((v) => v.id));
    const busyIds = new Set(activeNow.map((t) => t.assignedVehicleId).filter(Boolean) as string[]);
    const fleetNow = {
      onLine: vehicles.filter((v) => busyIds.has(v.id) && !repairIds.has(v.id)).length,
      free: vehicles.filter((v) => v.availabilityStatus === "free" && !busyIds.has(v.id) && !repairIds.has(v.id) && !criticalVehicleIds.has(v.id)).length,
      repair: vehicles.filter((v) => repairIds.has(v.id)).length,
      critical: criticalVehicleIds.size,
      total: vehicles.length,
    };

    const signals: Signal[] = [];
    for (const proposal of proposedAssignments) {
      signals.push({
        objectId: proposal.orderId,
        objectType: "proposal",
        objectLabel: proposal.order.orderNumber,
        href: `/carrier?proposal=${proposal.orderId}`,
        priority: "action",
        problem: "Предложение РУСИНВЕСТ без подтверждения",
        nextAction: "Подтвердить или отклонить с причиной",
        due: null,
        owner: null,
      });
    }
    for (const t of activeNow) {
      const kit = computeTripKit({ order: t.order, documents: t.documents, completedAt: t.actualArrivalAt });
      if (t.plannedArrivalAt && now.getTime() - t.plannedArrivalAt.getTime() > 2 * 3600000 && t.status !== "completed") {
        const delay = minutesBetween(t.plannedArrivalAt, now) || 0;
        signals.push({
          objectId: t.id,
          objectType: "trip",
          objectLabel: t.order.orderNumber,
          href: `/carrier/trips/${t.id}`,
          priority: delay > 120 ? "critical" : "action",
          problem: `Задержка рейса более ${Math.floor(delay / 60)} ч`,
          nextAction: nextStage(t.status).action,
          due: t.plannedArrivalAt.toISOString(),
          owner: t.assignedDriver?.fullName || null,
        });
      }
      const telematicsAt = t.assignedVehicle?.fuelTelematicsState?.lastGlonassAt;
      const age = minutesBetween(telematicsAt || null, now);
      if (t.assignedVehicle && (age == null || age > 30) && !["completed", "awaiting_documents"].includes(t.status)) {
        signals.push({
          objectId: t.id,
          objectType: "trip",
          objectLabel: t.order.orderNumber,
          href: `/carrier/trips/${t.id}`,
          priority: "action",
          problem: age == null ? "Нет данных ГЛОНАСС" : `ГЛОНАСС не обновлялся ${age} мин`,
          nextAction: "Проверить телематику",
          due: null,
          owner: t.assignedVehicle.truckNumber,
        });
      }
      if (kit.kitStatus === "needs_correction" || (t.status === "awaiting_documents" && kit.kitStatus !== "confirmed")) {
        signals.push({
          objectId: t.id,
          objectType: "trip",
          objectLabel: t.order.orderNumber,
          href: `/carrier/documents`,
          priority: kit.kitStatus === "needs_correction" ? "action" : "info",
          problem: kit.kitStatus === "needs_correction" ? "Комплект документов на исправлении" : "Нет полного комплекта документов",
          nextAction: "Загрузить или исправить документы",
          due: null,
          owner: null,
        });
      }
      const upd = t.invoices.find((i) => !i.markedForDeletion && i.edoStatus === "rejected");
      if (upd) {
        signals.push({
          objectId: upd.id,
          objectType: "invoice",
          objectLabel: upd.invoiceNumber,
          href: `/carrier/documents?type=upd`,
          priority: "action",
          problem: "УПД / счёт на исправлении",
          nextAction: "Исправить и отправить повторно",
          due: null,
          owner: null,
        });
      }
    }
    for (const p of problems) {
      signals.push({
        objectId: p.id,
        objectType: "vehicle",
        objectLabel: p.vehicle?.truckNumber || "ТС",
        href: `/carrier/fleet/maintenance`,
        priority: p.priority === "critical" || p.operationBan ? "critical" : "action",
        problem: p.title || "Проблема ТС",
        nextAction: "Открыть карточку проблемы",
        due: p.dueDate ? p.dueDate.toISOString() : null,
        owner: p.responsibleName,
      });
    }
    for (const r of reminders) {
      const st = computeMaintenanceStatus(r, r.vehicle);
      if (st.status === "overdue" || st.status === "due") {
        signals.push({
          objectId: r.id,
          objectType: "vehicle",
          objectLabel: r.vehicle.truckNumber,
          href: `/carrier/fleet/service-reminders`,
          priority: st.status === "overdue" ? "critical" : "action",
          problem: st.status === "overdue" ? `Просрочено ТО: ${r.taskName}` : `Пора ТО: ${r.taskName}`,
          nextAction: "Запланировать или закрыть ТО",
          due: r.nextDueAt ? r.nextDueAt.toISOString() : null,
          owner: r.responsibleName,
        });
      }
    }
    for (const fine of fines) {
      const overdue = fine.dueDate && fine.dueDate < now;
      signals.push({
        objectId: fine.id,
        objectType: "fine",
        objectLabel: fine.fineNumber,
        href: `/carrier/fleet/fines`,
        priority: overdue ? "action" : "info",
        problem: overdue ? "Просроченный штраф" : "Неоплаченный штраф",
        nextAction: "Оплатить или открыть карточку",
        due: fine.dueDate ? fine.dueDate.toISOString() : null,
        owner: fine.vehicle?.truckNumber || null,
      });
    }
    for (const acc of accidents) {
      signals.push({
        objectId: acc.id,
        objectType: "accident",
        objectLabel: acc.vehiclePlate || "ДТП",
        href: `/carrier/fleet/accidents`,
        priority: acc.severity === "critical" || acc.canContinue === "no" ? "critical" : "action",
        problem: "Открытый страховой случай",
        nextAction: "Продолжить урегулирование",
        due: null,
        owner: null,
      });
    }
    for (const kit of kits) {
      signals.push({
        objectId: kit.id,
        objectType: "invoice",
        objectLabel: "Счёт / УПД",
        href: `/carrier/documents?type=upd`,
        priority: "action",
        problem: kit.status === "needs_correction" ? kit.rejectionReason || "УПД на исправлении" : "Счёт на проверке",
        nextAction: kit.status === "needs_correction" ? "Исправить комплект" : "Дождаться проверки",
        due: null,
        owner: null,
      });
    }

    const grouped = new Map<string, { objectId: string; objectType: string; objectLabel: string; href: string; priority: Signal["priority"]; items: Signal[] }>();
    const rank = { critical: 0, action: 1, info: 2 };
    for (const s of signals) {
      const key = `${s.objectType}:${s.objectId}`;
      const cur = grouped.get(key);
      if (!cur) grouped.set(key, { objectId: s.objectId, objectType: s.objectType, objectLabel: s.objectLabel, href: s.href, priority: s.priority, items: [s] });
      else {
        cur.items.push(s);
        if (rank[s.priority] < rank[cur.priority]) cur.priority = s.priority;
      }
    }
    const actionCenter = [...grouped.values()]
      .sort((a, b) => rank[a.priority] - rank[b.priority])
      .slice(0, 12)
      .map((g) => ({
        ...g,
        problem: g.items[0].problem,
        nextAction: g.items[0].nextAction,
        due: g.items[0].due,
        owner: g.items[0].owner,
        extra: g.items.length - 1,
      }));

    const freeVehicles = vehicles.filter((v) => v.availabilityStatus === "free" && !busyIds.has(v.id) && !repairIds.has(v.id));
    let matchingCargo: Array<{
      id: string;
      orderNumber: string;
      pickupCity: string | null;
      dropoffCity: string | null;
      ratePrice: number | null;
      container: string;
      vehiclePlate: string | null;
      emptyKm: number | null;
      why: string;
      estimatedMargin: number | null;
      href: string;
    }> = [];
    try {
      const market = await prisma.order.findMany({
        where: {
          orderSource: "platform",
          markedForDeletion: false,
          status: { in: MARKETPLACE_ORDER_STATUSES as OrderStatus[] },
          financialAdmission: "admitted",
          assignments: { none: { status: "confirmed" } },
        },
        take: 40,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          orderNumber: true,
          pickupCity: true,
          dropoffCity: true,
          ratePrice: true,
          containerType: true,
          containerTypeDetailed: true,
        },
      });
      matchingCargo = market
        .map((order) => {
          const fit = freeVehicles.find((v) => {
            if (order.containerType && v.containerTypesSupported.length) {
              return v.containerTypesSupported.includes(order.containerType);
            }
            return true;
          }) || freeVehicles[0] || null;
          const emptyKm =
            fit?.currentCity && order.pickupCity ? estimateCityDistance(fit.currentCity, order.pickupCity) : null;
          const rate = order.ratePrice != null ? decimalToNumber(order.ratePrice) : null;
          const why = fit
            ? `Подходит для ${fit.truckNumber}${emptyKm != null ? ` · подлёт ${Math.round(emptyKm)} км` : ""}`
            : "Подходит по типу контейнера площадки";
          return {
            id: order.id,
            orderNumber: order.orderNumber,
            pickupCity: order.pickupCity,
            dropoffCity: order.dropoffCity,
            ratePrice: rate,
            container: getContainerShortLabel(order),
            vehiclePlate: fit?.truckNumber || null,
            emptyKm: emptyKm != null ? Math.round(emptyKm) : null,
            why,
            estimatedMargin: rate != null ? Math.round(rate * 0.18) : null,
            href: `/carrier?q=${encodeURIComponent(order.orderNumber)}`,
          };
        })
        .slice(0, 5);
    } catch {
      sourceWarnings.push("Подбор грузов временно недоступен");
    }

    const docsBlock = actionCenter
      .filter((s) => s.href.includes("documents") || s.items?.some((i) => i.objectType === "invoice" || i.problem.includes("документ") || i.problem.includes("УПД") || i.problem.includes("ТТН")))
      .slice(0, 5);

    const documentIssues = opsTrips
      .map((t) => {
        const kit = computeTripKit({ order: t.order, documents: t.documents, completedAt: t.actualArrivalAt });
        if (!kit.attention && kit.kitStatus !== "needs_correction" && kit.kitStatus !== "incomplete" && kit.kitStatus !== "not_uploaded") return null;
        if (t.status === "assigned") return null;
        return {
          id: t.id,
          label: `${kit.kitStatusLabel} · ${t.order.orderNumber}`,
          href: `/carrier/trips/${t.id}`,
        };
      })
      .filter(Boolean)
      .slice(0, 5);

    const costsEntered = completedInPeriod.some((t) => tripFinancials(t).costsEntered);
    const expenseStructure = costsEntered
      ? {
          gsm: completedInPeriod.reduce((s, t) => s + decimalToNumber(t.financeRecord?.fuelCostEstimate), 0),
          platon: completedInPeriod.reduce((s, t) => s + decimalToNumber(t.financeRecord?.platonCost), 0),
          avtodor: completedInPeriod.reduce((s, t) => s + decimalToNumber(t.financeRecord?.avtodorCost), 0),
          repair: completedInPeriod.reduce((s, t) => s + decimalToNumber(t.financeRecord?.repairCost), 0),
          other: completedInPeriod.reduce((s, t) => s + decimalToNumber(t.financeRecord?.extraCosts) + decimalToNumber(t.financeRecord?.tollCostEstimate), 0),
          total: totalCosts,
          noData: false,
        }
      : { gsm: null, platon: null, avtodor: null, repair: null, other: null, total: null, noData: true };

    const isNewCarrier = vehicles.length === 0 && opsTrips.length === 0;

    return apiSuccess({
      period,
      generatedAt: now.toISOString(),
      stats: {
        activeTrips,
        completedTrips,
        totalRevenue: revenue,
        totalMargin: margin,
        totalCosts,
        pendingPayment,
        pendingCosts,
        profitability,
        revenueChange,
        marginChange,
      },
      revenueByMonth,
      tripsByStatus,
      marginByTrip,
      recentTrips,
      labels: {
        period: periodCaption(period, fromIso, toIso),
        now: "сейчас",
        asOf: `на ${now.toLocaleDateString("ru-RU")}`,
        available: availableToReceive == null ? "нет данных из взаиморасчётов" : "на текущий момент · из взаиморасчётов",
        balance: rusinvestBalance == null ? "нет данных из взаиморасчётов" : period === "custom" && toIso ? `баланс на ${toIso}` : "на текущий момент · из взаиморасчётов",
      },
      now: {
        tripsInWork: assignedNow.length,
        assignedTotal: opsTrips.filter((t) => t.status !== "completed").length,
        availableToReceive,
        availableTripCount,
        rusinvestBalance,
        periodBalance,
        fastPayout: Boolean(availableToReceive && availableToReceive > 0),
      },
      actionCenter,
      inTransit,
      recentCompleted,
      fleetNow,
      documentIssues,
      docsBlock,
      financing,
      matchingCargo,
      expenseStructure,
      forecast,
      marginByMonth,
      costsByMonth,
      sourceWarnings,
      isNewCarrier,
      hasFleet: vehicles.length > 0,
      motivation: {
        href: "/carrier/goals",
        label: "Цели и преимущества",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
