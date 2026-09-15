import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { computeTripKit } from "@/lib/trip-document-kit";
import { computeMaintenanceStatus } from "@/lib/planned-maintenance";
import { resolveFleetSummaryPeriod } from "@/lib/fleet-summary-period";
import { listSettlements, type SettlementActor } from "@/lib/settlements-service";
import {
  CATALOG_GOALS,
  LEVELS,
  LEVEL_PATHS,
  MANDATORY_CONDITIONS,
  MOTIVATION_PROGRAM_VERSION,
  catalogById,
  type CatalogGoal,
  type MotivationLevelId,
} from "@/lib/motivation-catalog";

export type GoalRuntimeStatus =
  | "not_started"
  | "in_progress"
  | "review"
  | "done"
  | "expired"
  | "unavailable"
  | "no_data"
  | "error";

export type ComputedGoal = {
  id: string;
  code: string;
  title: string;
  action: string;
  category: CatalogGoal["category"];
  status: GoalRuntimeStatus;
  statusLabel: string;
  fact: number | null;
  threshold: number;
  unit: string;
  remaining: number | null;
  percent: number | null;
  href: string;
  hrefLabel: string;
  rewardTitle: string;
  rewardNote: string;
  source: string;
  events: Array<{ id: string; label: string; href: string; accepted: boolean; reason?: string }>;
  draft: true;
  unavailableReason?: string;
  updatedAt: string;
};

const STATUS_LABEL: Record<GoalRuntimeStatus, string> = {
  not_started: "Не начата",
  in_progress: "В процессе",
  review: "На проверке",
  done: "Выполнена",
  expired: "Срок завершён",
  unavailable: "Недоступна",
  no_data: "Нет данных",
  error: "Ошибка обновления",
};

const SETTINGS_ACTION = "motivation_catalog_settings";
const CLAIM_ACTION = "motivation_reward_claim";

function clampPercent(fact: number, threshold: number) {
  if (threshold <= 0) return null;
  return Math.min(100, Math.round((fact / threshold) * 100));
}

function goalStatus(fact: number | null, threshold: number, unavailable?: string | null, noData?: boolean): GoalRuntimeStatus {
  if (unavailable) return "unavailable";
  if (noData || fact == null) return "no_data";
  if (fact >= threshold) return "done";
  if (fact > 0) return "in_progress";
  return "not_started";
}

async function loadDisabledGoalIds(companyId: string) {
  const log = await prisma.platformActionLog.findFirst({
    where: { action: SETTINGS_ACTION, entityType: "motivation_program" },
    orderBy: { createdAt: "desc" },
    select: { payload: true },
  });
  const payload = log?.payload && typeof log.payload === "object" ? (log.payload as { disabledGoalIds?: unknown; companyDisabled?: Record<string, string[]> }) : {};
  const global = Array.isArray(payload.disabledGoalIds) ? payload.disabledGoalIds.map(String) : [];
  const perCompany = payload.companyDisabled?.[companyId] || [];
  return new Set([...global, ...perCompany]);
}

export async function saveMotivationSettings(input: {
  actorId: string;
  actorCompanyId: string;
  disabledGoalIds: string[];
}) {
  await prisma.platformActionLog.create({
    data: {
      companyId: input.actorCompanyId,
      userId: input.actorId,
      action: SETTINGS_ACTION,
      entityType: "motivation_program",
      entityId: "catalog",
      summary: "Обновлены активные цели программы мотивации",
      payload: { disabledGoalIds: input.disabledGoalIds, version: MOTIVATION_PROGRAM_VERSION } as Prisma.InputJsonValue,
    },
  });
}

export async function claimMotivationReward(input: {
  companyId: string;
  userId: string;
  userName: string;
  goalId: string;
  periodKey: string;
}) {
  const existing = await prisma.platformActionLog.findFirst({
    where: {
      companyId: input.companyId,
      action: CLAIM_ACTION,
      entityType: "motivation_reward",
      entityId: `${input.goalId}:${input.periodKey}`,
    },
  });
  if (existing) return { ok: true, already: true, id: existing.id };
  const created = await prisma.platformActionLog.create({
    data: {
      companyId: input.companyId,
      userId: input.userId,
      action: CLAIM_ACTION,
      entityType: "motivation_reward",
      entityId: `${input.goalId}:${input.periodKey}`,
      summary: `${input.userName} запросил применение награды ${input.goalId}`,
      payload: { goalId: input.goalId, periodKey: input.periodKey, status: "available" } as Prisma.InputJsonValue,
    },
  });
  return { ok: true, already: false, id: created.id };
}

function monthKey(date: Date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function computeMotivationProgram(
  session: { id: string; companyId: string; fullName: string; role: string },
  query: { period?: string | null; from?: string | null; to?: string | null }
) {
  const period = resolveFleetSummaryPeriod({
    period: query.period || "month",
    from: query.from,
    to: query.to,
  });
  const companyId = session.companyId;
  const disabled = await loadDisabledGoalIds(companyId);
  const generatedAt = new Date().toISOString();

  const [
    company,
    vehicles,
    drivers,
    trips,
    ownOrders,
    workOrders,
    passes,
    fuelRows,
    inspections,
    inspectionTasks,
    reminders,
    completions,
    photos,
    bankTx,
    claims,
  ] = await Promise.all([
    prisma.company.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        companyName: true,
        inn: true,
        kpp: true,
        phone: true,
        email: true,
        address: true,
        city: true,
        status: true,
        bankBik: true,
        settlementAccount: true,
      },
    }),
    prisma.vehicle.findMany({
      where: { companyId },
      select: {
        id: true,
        truckNumber: true,
        vin: true,
        stsNumber: true,
        vehicleKind: true,
        odometerKm: true,
        engineHours: true,
      },
    }),
    prisma.driver.findMany({
      where: { companyId },
      select: { id: true, fullName: true, phone: true, licenseNumber: true, identityDocuments: { select: { id: true } } },
    }),
    prisma.trip.findMany({
      where: { carrierCompanyId: companyId, order: { markedForDeletion: false } },
      include: {
        order: {
          select: {
            id: true,
            orderNumber: true,
            orderSource: true,
            orderDirection: true,
            returnContainerRequired: true,
            requiredDocumentTypes: true,
            optionalDocumentTypes: true,
            pickupType: true,
            containerNumbers: true,
          },
        },
        documents: {
          select: { id: true, documentType: true, verificationStatus: true, markedForDeletion: true, tripId: true },
        },
        assignedVehicle: { select: { id: true, truckNumber: true } },
        assignedDriver: { select: { id: true } },
        financeRecord: { select: { paymentStatus: true } },
      },
    }),
    prisma.order.findMany({
      where: { ownerCarrierCompanyId: companyId, orderSource: "carrier_own", markedForDeletion: false },
      select: {
        id: true,
        orderNumber: true,
        status: true,
        trips: {
          select: {
            id: true,
            status: true,
            actualArrivalAt: true,
            documents: { select: { documentType: true, verificationStatus: true, markedForDeletion: true } },
          },
        },
      },
    }),
    prisma.workOrder.findMany({
      where: { companyId, status: "done", workEndedAt: { gte: period.start, lt: period.end } },
      select: { id: true, orderNumber: true, vehicleId: true },
    }),
    prisma.portPass.findMany({
      where: { companyId, status: "done", issuedAt: { gte: period.start, lt: period.end } },
      select: { id: true, passNumber: true, tripId: true },
    }),
    prisma.fuelRefuel.findMany({
      where: {
        companyId,
        markedForDeletion: false,
        source: "rusinvest_finance",
        status: { notIn: ["cancelled"] },
        refueledAt: { gte: period.start, lt: period.end },
      },
      select: { id: true, volumeLiters: true, kind: true, status: true },
    }),
    prisma.driverInspection.findMany({
      where: { companyId, createdAt: { gte: period.start, lt: period.end } },
      select: { id: true, lifecycle: true, result: true, vehicleId: true },
    }),
    prisma.inspectionTask.findMany({
      where: { companyId, dueAt: { gte: period.start, lt: period.end } },
      select: { id: true, status: true, dueAt: true },
    }),
    prisma.serviceReminder.findMany({
      where: { companyId, enabled: true },
      include: { vehicle: { select: { odometerKm: true, engineHours: true } } },
    }),
    prisma.serviceReminderCompletion.findMany({
      where: { companyId, performedAt: { gte: period.start, lt: period.end } },
      select: { id: true, reminderId: true },
    }),
    prisma.document.findMany({
      where: {
        documentType: "container_photo",
        markedForDeletion: false,
        uploadedAt: { gte: period.start, lt: period.end },
        trip: { carrierCompanyId: companyId },
      },
      select: { id: true, tripId: true, verificationStatus: true },
    }),
    prisma.bankTransaction.findMany({
      where: {
        account: { companyId },
        status: "executed",
        isReversal: false,
        occurredAt: { gte: period.start, lt: period.end },
        type: { notIn: ["transfer"] },
      },
      select: { id: true, type: true, title: true, operationNumber: true },
      take: 200,
    }),
    prisma.platformActionLog.findMany({
      where: { companyId, action: CLAIM_ACTION, entityType: "motivation_reward" },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { user: { select: { fullName: true } } },
    }),
  ]);

  let overdueToPlatform: boolean | null = null;
  try {
    const actor: SettlementActor = {
      id: session.id,
      fullName: session.fullName,
      role: session.role,
      companyId,
      canView: true,
      canManage: false,
      isPlatform: false,
    };
    const settlements = await listSettlements(actor, { period: "all" });
    overdueToPlatform = settlements.summary.balance < -0.009;
  } catch {
    overdueToPlatform = null;
  }

  const inPeriod = (d: Date | null | undefined) => Boolean(d && d >= period.start && d < period.end);
  const completedAt = (t: (typeof trips)[number]) => t.actualArrivalAt || (t.status === "completed" ? t.createdAt : null);
  const platformCompleted = trips.filter(
    (t) => t.order.orderSource === "platform" && t.status === "completed" && inPeriod(completedAt(t))
  );
  const ownCompleted = ownOrders.filter((o) =>
    o.trips.some((t) => t.status === "completed" && inPeriod(t.actualArrivalAt || null))
  );

  const profileChecks = [
    Boolean(company?.companyName),
    Boolean(company?.inn),
    Boolean(company?.phone),
    Boolean(company?.email),
    Boolean(company?.address || company?.city),
    company?.status === "active",
  ];
  const fleetDocReady =
    vehicles.filter((v) => v.truckNumber && (v.vin || v.stsNumber)).length +
    drivers.filter((d) => d.licenseNumber || d.identityDocuments.length).length;
  const fleetDocTotal = vehicles.length + drivers.length;

  const mandatory = MANDATORY_CONDITIONS.map((c) => {
    if (c.id === "profile") {
      const ok = profileChecks.every(Boolean);
      return { ...c, done: ok, detail: `${profileChecks.filter(Boolean).length} из ${profileChecks.length}` };
    }
    if (c.id === "fleet_docs") {
      const ok = fleetDocTotal > 0 && fleetDocReady >= Math.max(1, Math.ceil(fleetDocTotal * 0.7));
      return { ...c, done: ok, detail: fleetDocTotal ? `${fleetDocReady} из ${fleetDocTotal}` : "Нет данных" };
    }
    if (c.id === "no_overdue") {
      if (overdueToPlatform == null) return { ...c, done: false, detail: "Нет данных", pending: true };
      return { ...c, done: !overdueToPlatform, detail: overdueToPlatform ? "Есть просрочка" : "Просрочки нет" };
    }
    const withSchedule = new Set(reminders.map((r) => r.vehicleId));
    const participating = vehicles.filter((v) => v.vehicleKind !== "trailer");
    const ok = participating.length === 0 ? false : participating.every((v) => withSchedule.has(v.id));
    return {
      ...c,
      done: ok,
      detail: participating.length ? `${withSchedule.size} из ${participating.length} ТС с графиком` : "Нет ТС",
    };
  });

  const trucks = vehicles.filter((v) => v.vehicleKind !== "trailer");
  const firstTripByVehicle = new Map<string, Date>();
  for (const t of trips) {
    if (t.status !== "completed" || !t.assignedVehicleId) continue;
    const at = completedAt(t);
    if (!at) continue;
    const prev = firstTripByVehicle.get(t.assignedVehicleId);
    if (!prev || at < prev) firstTripByVehicle.set(t.assignedVehicleId, at);
  }

  const kitOk = (t: (typeof trips)[number]) => {
    const kit = computeTripKit({
      order: t.order,
      documents: t.documents,
      completedAt: completedAt(t),
    });
    return kit.kitStatus === "confirmed";
  };

  const fullCycle = platformCompleted.filter((t) => {
    if (t.order.returnContainerRequired && t.status !== "completed") return false;
    if (t.order.returnContainerRequired && !["returned", "completed"].includes(t.status) && t.status !== "completed") {
      return false;
    }
    return kitOk(t) && (!t.order.returnContainerRequired || t.status === "completed");
  });

  const returnTrips = trips.filter((t) => t.order.returnContainerRequired && t.status === "completed" && inPeriod(completedAt(t)));
  const returnOnTime = returnTrips.filter((t) => {
    if (!t.plannedArrivalAt || !t.actualArrivalAt) return false;
    return t.actualArrivalAt.getTime() <= t.plannedArrivalAt.getTime() + 2 * 3600_000;
  });

  const terminalTrips = trips.filter((t) => !["assigned"].includes(t.status) && inPeriod(t.createdAt));
  const terminalReady = terminalTrips.filter((t) => t.assignedVehicleId && t.assignedDriverId);

  const photoTripIds = new Set(photos.filter((p) => p.verificationStatus === "approved" || p.verificationStatus === "uploaded").map((p) => p.tripId));

  const backhaul = platformCompleted.filter(
    (t) => t.order.orderDirection === "export_backhaul" || t.tripType === "backhaul_trip" || t.tripType === "container_return"
  );

  const monthsWithTrips = new Set(
    trips
      .filter((t) => t.order.orderSource === "platform" && t.status === "completed")
      .map((t) => monthKey(completedAt(t) || t.createdAt))
  );
  let streak = 0;
  const cursor = new Date(Date.UTC(period.start.getUTCFullYear(), period.start.getUTCMonth(), 1));
  for (let i = 0; i < 12; i++) {
    const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}`;
    if (monthsWithTrips.has(key)) streak += 1;
    else break;
    cursor.setUTCMonth(cursor.getUTCMonth() - 1);
  }

  const remindersDue = reminders.filter((r) => {
    const st = computeMaintenanceStatus(r, r.vehicle);
    return st.status === "due" || st.status === "overdue" || st.status === "soon";
  });
  const toShareDenom = remindersDue.length || reminders.length;
  const toShareFact = toShareDenom
    ? Math.round((completions.length / Math.max(remindersDue.length, 1)) * 100)
    : null;

  const inspectionDenom = inspectionTasks.length || inspections.length;
  const inspectionDone = inspectionTasks.length
    ? inspectionTasks.filter((t) => t.status === "completed").length
    : inspections.filter((i) => i.lifecycle === "completed").length;
  const inspectionShare = inspectionDenom ? Math.round((inspectionDone / inspectionDenom) * 100) : null;

  const fuelLiters = fuelRows
    .filter((r) => r.kind !== "adjustment" && r.status !== "cancelled")
    .reduce((s, r) => s + (r.volumeLiters || 0), 0);

  const makeGoal = (
    goal: CatalogGoal,
    fact: number | null,
    events: ComputedGoal["events"] = [],
    extra?: { unavailable?: string; noData?: boolean }
  ): ComputedGoal => {
    const status = goalStatus(fact, goal.threshold, extra?.unavailable, extra?.noData || fact == null);
    const remaining = fact == null ? null : Math.max(goal.threshold - fact, 0);
    return {
      id: goal.id,
      code: goal.code,
      title: goal.title,
      action: goal.action,
      category: goal.category,
      status,
      statusLabel: STATUS_LABEL[status],
      fact,
      threshold: goal.threshold,
      unit: goal.unit,
      remaining,
      percent: fact == null || extra?.unavailable ? null : goal.metricKind === "share" ? Math.min(100, fact) : clampPercent(fact, goal.threshold),
      href: goal.href,
      hrefLabel: goal.hrefLabel,
      rewardTitle: goal.rewardTitle,
      rewardNote: goal.rewardNote,
      source: goal.source,
      events: events.slice(0, 8),
      draft: true,
      unavailableReason: extra?.unavailable,
      updatedAt: generatedAt,
    };
  };

  const computed: ComputedGoal[] = [];
  for (const goal of CATALOG_GOALS) {
    if (disabled.has(goal.id)) continue;
    if (goal.requiresEvent === "carrier_invite_qualified") {
      computed.push(makeGoal(goal, null, [], { unavailable: "Сервис приглашений перевозчиков ещё не подключён" }));
      continue;
    }
    if (goal.id === "G01") {
      computed.push(
        makeGoal(
          goal,
          platformCompleted.length,
          platformCompleted.map((t) => ({
            id: t.id,
            label: t.order.orderNumber,
            href: `/carrier/trips/${t.id}`,
            accepted: true,
          }))
        )
      );
      continue;
    }
    if (goal.id === "G02") {
      const withDocs = ownCompleted.filter((o) =>
        o.trips.some((t) => {
          const kit = computeTripKit({ order: { orderSource: "carrier_own" }, documents: t.documents, completedAt: t.actualArrivalAt });
          return kit.kitStatus === "confirmed" || t.documents.some((d) => d.verificationStatus === "approved");
        })
      );
      computed.push(
        makeGoal(
          goal,
          withDocs.length,
          withDocs.map((o) => ({ id: o.id, label: o.orderNumber, href: `/carrier/trips`, accepted: true }))
        )
      );
      continue;
    }
    if (goal.id === "G03") {
      computed.push(makeGoal(goal, streak));
      continue;
    }
    if (goal.id === "G04") {
      computed.push(makeGoal(goal, profileChecks.filter(Boolean).length));
      continue;
    }
    if (goal.id === "G05") {
      const connected = trucks.filter((v) => {
        const first = firstTripByVehicle.get(v.id);
        return first && inPeriod(first);
      }).length;
      computed.push(makeGoal(goal, connected));
      continue;
    }
    if (goal.id === "G06") {
      computed.push(makeGoal(goal, toShareFact, [], { noData: toShareFact == null }));
      continue;
    }
    if (goal.id === "G07") {
      computed.push(
        makeGoal(
          goal,
          workOrders.length,
          workOrders.map((w) => ({ id: w.id, label: `Заказ ${w.orderNumber}`, href: "/carrier/fleet/maintenance", accepted: true }))
        )
      );
      continue;
    }
    if (goal.id === "G08") {
      computed.push(
        makeGoal(
          goal,
          passes.length,
          passes.map((p) => ({ id: p.id, label: p.passNumber, href: "/carrier/fleet/port-pass", accepted: true }))
        )
      );
      continue;
    }
    if (goal.id === "G09") {
      computed.push(
        makeGoal(
          goal,
          bankTx.length,
          bankTx.slice(0, 8).map((tx) => ({
            id: tx.id,
            label: tx.title || tx.operationNumber,
            href: "/carrier/bank",
            accepted: true,
          }))
        )
      );
      continue;
    }
    if (goal.id === "G10") {
      computed.push(makeGoal(goal, Math.round(fuelLiters)));
      continue;
    }
    if (goal.id === "G11") {
      const denom = platformCompleted.length;
      const fact = denom ? Math.round((platformCompleted.filter(kitOk).length / denom) * 100) : null;
      computed.push(makeGoal(goal, fact, [], { noData: denom === 0 }));
      continue;
    }
    if (goal.id === "G12") {
      computed.push(makeGoal(goal, inspectionShare, [], { noData: inspectionShare == null }));
      continue;
    }
    if (goal.id === "G13") {
      computed.push(
        makeGoal(
          goal,
          fullCycle.length,
          fullCycle.map((t) => ({ id: t.id, label: t.order.orderNumber, href: `/carrier/trips/${t.id}`, accepted: true }))
        )
      );
      continue;
    }
    if (goal.id === "G14") {
      const denom = returnTrips.length;
      const timed = returnTrips.filter((t) => t.plannedArrivalAt && t.actualArrivalAt);
      if (!denom) {
        computed.push(makeGoal(goal, null, [], { noData: true }));
      } else if (!timed.length) {
        computed.push(makeGoal(goal, null, [], { unavailable: "Нет согласованного срока возврата — на проверке" }));
      } else {
        computed.push(makeGoal(goal, Math.round((returnOnTime.length / timed.length) * 100)));
      }
      continue;
    }
    if (goal.id === "G15") {
      const denom = terminalTrips.length;
      computed.push(makeGoal(goal, denom ? Math.round((terminalReady.length / denom) * 100) : null, [], { noData: denom === 0 }));
      continue;
    }
    if (goal.id === "G16") {
      computed.push(makeGoal(goal, photoTripIds.size));
      continue;
    }
    if (goal.id === "G17") {
      computed.push(
        makeGoal(
          goal,
          backhaul.length,
          backhaul.map((t) => ({ id: t.id, label: t.order.orderNumber, href: `/carrier/trips/${t.id}`, accepted: true }))
        )
      );
      continue;
    }
    if (goal.id === "G18") {
      computed.push(
        makeGoal(
          goal,
          platformCompleted.length,
          platformCompleted.map((t) => ({
            id: t.id,
            label: t.order.orderNumber,
            href: `/carrier/trips/${t.id}`,
            accepted: true,
          }))
        )
      );
      continue;
    }
    computed.push(makeGoal(goal, 0));
  }

  const baseReady = mandatory.filter((m) => m.id !== "maintenance").every((m) => m.done);
  const pathProgress = LEVEL_PATHS.map((path) => {
    const goals = computed.filter((g) => path.goalIds.includes(g.id));
    const available = goals.filter((g) => g.status !== "unavailable");
    const done = available.length > 0 && available.every((g) => g.status === "done");
    return {
      id: path.id,
      title: path.title,
      hint: path.hint,
      done,
      unavailable: available.length === 0,
      goals: available.map((g) => ({ id: g.id, title: g.title, status: g.status, remaining: g.remaining, unit: g.unit, fact: g.fact, threshold: g.threshold })),
    };
  });
  const anyPath = pathProgress.some((p) => p.done);
  const platformTripCountAll = trips.filter((t) => t.order.orderSource === "platform" && t.status === "completed").length;

  let currentLevel: MotivationLevelId = "base";
  for (const level of LEVELS) {
    if (level.id === "base") continue;
    if (baseReady && anyPath && platformTripCountAll >= level.minPlatformTrips) currentLevel = level.id;
    else break;
  }

  const levelView = LEVELS.map((level) => ({
    ...level,
    current: level.id === currentLevel,
    locked: LEVELS.findIndex((l) => l.id === currentLevel) < level.order,
  }));

  const missing = [
    ...mandatory.filter((m) => !m.done).map((m) => ({ title: m.title, href: m.href, detail: m.detail })),
    ...pathProgress
      .filter((p) => !p.done && !p.unavailable)
      .flatMap((p) =>
        p.goals
          .filter((g) => g.status !== "done")
          .map((g) => ({
            title: `${p.title}: ${g.title}`,
            href: catalogById(g.id)?.href || "/carrier/goals",
            detail: g.remaining != null ? `Осталось ${g.remaining} ${g.unit}` : g.status,
          }))
      ),
  ];

  const rewards = computed
    .filter((g) => g.status === "done")
    .map((g) => {
      const claimed = claims.find((c) => String(c.entityId).startsWith(`${g.id}:`));
      return {
        goalId: g.id,
        title: g.rewardTitle,
        note: g.rewardNote,
        status: claimed ? "available" : "ready_to_claim",
        claimedAt: claimed?.createdAt.toISOString() || null,
      };
    });

  const history = claims.map((c) => ({
    at: c.createdAt.toISOString(),
    user: c.user?.fullName || "Система",
    summary: c.summary,
    goalId: String(c.entityId).split(":")[0],
  }));

  const nearest = [...computed]
    .filter((g) => g.status === "in_progress" || g.status === "not_started")
    .sort((a, b) => (b.percent || 0) - (a.percent || 0))[0];

  return {
    program: {
      version: MOTIVATION_PROGRAM_VERSION,
      draft: true as const,
      title: "Цели и преимущества",
      subtitle: "Работайте через РУСИНВЕСТ и открывайте больше выгод",
      notice: "Программа в деморежиме: коммерческие пороги и размеры наград не утверждены.",
    },
    period: {
      key: period.key,
      label: period.label,
      from: period.fromIso,
      to: period.toIso,
      intervalLabel: `за ${period.label.toLowerCase()}`,
    },
    generatedAt,
    level: {
      current: currentLevel,
      title: LEVELS.find((l) => l.id === currentLevel)?.title || "Базовый",
      benefit: LEVELS.find((l) => l.id === currentLevel)?.benefit,
      intervalLabel: "сейчас",
      levels: levelView,
      mandatory,
      paths: pathProgress,
      missing,
    },
    goals: computed.sort((a, b) => (b.percent || 0) - (a.percent || 0)),
    rewards,
    history,
    nearest: nearest
      ? { id: nearest.id, title: nearest.title, remaining: nearest.remaining, unit: nearest.unit, href: "/carrier/goals" }
      : null,
  };
}
