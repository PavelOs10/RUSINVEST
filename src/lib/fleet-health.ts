import prisma from "@/lib/prisma";
import { ACTIVE_PROBLEM_STATUSES } from "@/lib/fleet-problem-options";
import { computeMaintenanceStatus } from "@/lib/planned-maintenance";
import {
  moscowTodayIso,
  resolveFleetSummaryPeriod,
  type ResolvedPeriod,
} from "@/lib/fleet-summary-period";

export type FleetHealthSettingsValues = {
  safetyWeight: number;
  maintenanceWeight: number;
  reliabilityWeight: number;
  banCap: number;
  criticalCap: number;
  overdueToCap: number;
  reactionCriticalMin: number;
  reactionHighMin: number;
  reactionMediumMin: number;
  reactionLowMin: number;
  repairMinorHours: number;
  repairStandardHours: number;
  repairComplexHours: number;
  repairMajorHours: number;
};

export const DEFAULT_FLEET_HEALTH_SETTINGS: FleetHealthSettingsValues = {
  safetyWeight: 0.4,
  maintenanceWeight: 0.35,
  reliabilityWeight: 0.25,
  banCap: 20,
  criticalCap: 40,
  overdueToCap: 40,
  reactionCriticalMin: 15,
  reactionHighMin: 60,
  reactionMediumMin: 240,
  reactionLowMin: 480,
  repairMinorHours: 24,
  repairStandardHours: 72,
  repairComplexHours: 168,
  repairMajorHours: 336,
};

export type HealthGrade = "excellent" | "good" | "watch" | "poor" | "critical";

export function healthGrade(score: number): { key: HealthGrade; label: string; tone: string } {
  if (score >= 90) return { key: "excellent", label: "Отличное", tone: "text-emerald-700" };
  if (score >= 75) return { key: "good", label: "Хорошее", tone: "text-emerald-700" };
  if (score >= 60) return { key: "watch", label: "Требует внимания", tone: "text-amber-700" };
  if (score >= 40) return { key: "poor", label: "Плохое", tone: "text-orange-700" };
  return { key: "critical", label: "Критическое", tone: "text-red-700" };
}

export function reactionSlaMinutes(priority: string, settings: FleetHealthSettingsValues) {
  if (priority === "critical") return settings.reactionCriticalMin;
  if (priority === "high") return settings.reactionHighMin;
  if (priority === "low") return settings.reactionLowMin;
  return settings.reactionMediumMin;
}

export function repairSlaMinutes(repairClass: string | null | undefined, settings: FleetHealthSettingsValues) {
  switch (repairClass) {
    case "minor":
      return settings.repairMinorHours * 60;
    case "complex":
      return settings.repairComplexHours * 60;
    case "major_unit":
      return settings.repairMajorHours * 60;
    case "planned_to":
    case "custom":
      return null;
    default:
      return settings.repairStandardHours * 60;
  }
}

export type Pause = { startedAt: Date; endedAt: Date | null };
export type ProblemLite = {
  status: string;
  priority: string;
  operationBan?: boolean;
  operationPermission?: string | null;
  discoveredAt: Date;
  acceptedAt?: Date | null;
  resolvedAt?: Date | null;
  repairStartedAt?: Date | null;
  reactionSlaMinutes?: number | null;
  repairSlaMinutes?: number | null;
  slaPauses?: Pause[];
};

export function hasOpenSlaPause(pauses?: Pause[] | null) {
  return (pauses || []).some((p) => p.endedAt == null);
}

export function reactionSlaOutcome(problem: ProblemLite, now = new Date()) {
  const timing = problemTiming(problem, now);
  if (problem.reactionSlaMinutes == null || timing.reactionMinutes == null) return null;
  return timing.reactionMinutes <= problem.reactionSlaMinutes;
}

export function repairSlaOutcome(problem: ProblemLite, now = new Date()) {
  if (problem.repairSlaMinutes == null) return null;
  return problemTiming(problem, now).activeMinutes <= problem.repairSlaMinutes;
}

/** Просрочка SLA по активному времени, без учёта пауз «в рейсе / запчасти / сервис». */
export function isRealSlaOverdue(problem: ProblemLite, now = new Date()) {
  if (!ACTIVE_PROBLEM_STATUSES.includes(problem.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])) return false;
  if (hasOpenSlaPause(problem.slaPauses)) return false;
  if (problem.repairSlaMinutes == null) return false;
  return problemTiming(problem, now).activeMinutes > problem.repairSlaMinutes;
}

export function slaRemainingMinutes(problem: ProblemLite, now = new Date()) {
  if (problem.repairSlaMinutes == null) return null;
  return problem.repairSlaMinutes - problemTiming(problem, now).activeMinutes;
}

export function problemTiming(problem: ProblemLite, now = new Date()) {
  const end = problem.resolvedAt || now;
  const totalMs = Math.max(0, end.getTime() - problem.discoveredAt.getTime());
  const pausedMs = (problem.slaPauses || []).reduce((sum, pause) => {
    const from = pause.startedAt.getTime();
    const to = (pause.endedAt || now).getTime();
    return sum + Math.max(0, to - from);
  }, 0);
  const reactionMs =
    problem.acceptedAt != null ? Math.max(0, problem.acceptedAt.getTime() - problem.discoveredAt.getTime()) : null;
  return {
    totalMinutes: Math.round(totalMs / 60000),
    pausedMinutes: Math.round(pausedMs / 60000),
    activeMinutes: Math.round(Math.max(0, totalMs - pausedMs) / 60000),
    reactionMinutes: reactionMs == null ? null : Math.round(reactionMs / 60000),
  };
}

export function vehicleHealthScore(input: {
  settings: FleetHealthSettingsValues;
  banned: boolean;
  criticalOpen: boolean;
  overdueInspection: boolean;
  openProblems: number;
  overdueMaintenance: boolean;
  approachingMaintenance: boolean;
  breakdowns30d: number;
  repeatRepairs: number;
}) {
  let safety = 100;
  if (input.banned) safety = 0;
  else if (input.criticalOpen) safety = 35;
  else if (input.overdueInspection) safety = 55;
  else if (input.openProblems > 0) safety = Math.max(50, 100 - input.openProblems * 8);

  let maintenance = 100;
  if (input.overdueMaintenance) maintenance = 40;
  else if (input.approachingMaintenance) maintenance = 70;
  else if (input.openProblems > 0) maintenance = Math.max(55, 100 - input.openProblems * 6);

  let reliability = 100;
  reliability -= Math.min(50, input.breakdowns30d * 8);
  reliability -= Math.min(25, input.repeatRepairs * 10);
  reliability = Math.max(0, reliability);

  const s = input.settings;
  let score = safety * s.safetyWeight + maintenance * s.maintenanceWeight + reliability * s.reliabilityWeight;
  if (input.banned) score = Math.min(score, s.banCap);
  if (input.criticalOpen) score = Math.min(score, s.criticalCap);
  if (input.overdueMaintenance) score = Math.min(score, s.overdueToCap);
  return {
    score: Math.round(Math.max(0, Math.min(100, score))),
    safety: Math.round(safety),
    maintenance: Math.round(maintenance),
    reliability: Math.round(reliability),
  };
}

export async function loadFleetHealthSettings(companyId: string): Promise<FleetHealthSettingsValues> {
  const row = await prisma.fleetHealthSettings.findUnique({ where: { companyId } });
  if (!row) return { ...DEFAULT_FLEET_HEALTH_SETTINGS };
  return {
    safetyWeight: row.safetyWeight,
    maintenanceWeight: row.maintenanceWeight,
    reliabilityWeight: row.reliabilityWeight,
    banCap: row.banCap,
    criticalCap: row.criticalCap,
    overdueToCap: row.overdueToCap,
    reactionCriticalMin: row.reactionCriticalMin,
    reactionHighMin: row.reactionHighMin,
    reactionMediumMin: row.reactionMediumMin,
    reactionLowMin: row.reactionLowMin,
    repairMinorHours: row.repairMinorHours,
    repairStandardHours: row.repairStandardHours,
    repairComplexHours: row.repairComplexHours,
    repairMajorHours: row.repairMajorHours,
  };
}

function vehicleTitle(v: { displayName: string | null; truckNumber: string; makeModel?: string | null }) {
  return v.displayName || v.makeModel || v.truckNumber;
}

function asProblemLite(p: {
  status: string;
  priority: string;
  operationBan: boolean;
  operationPermission: string;
  discoveredAt: Date;
  acceptedAt: Date | null;
  resolvedAt: Date | null;
  repairStartedAt: Date | null;
  reactionSlaMinutes: number | null;
  repairSlaMinutes: number | null;
  slaPauses: Pause[];
}): ProblemLite {
  return p;
}

export type FleetHealthQuery = {
  period?: string | null;
  from?: string | null;
  to?: string | null;
  days?: number | null;
  kind?: string | null;
};

function shiftIsoDays(iso: string, days: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function inWindow(at: Date | null | undefined, start: Date, end: Date) {
  if (!at) return false;
  return at >= start && at < end;
}

export function resolveHealthPeriod(query: FleetHealthQuery, now = new Date()): ResolvedPeriod {
  const today = moscowTodayIso(now);
  const from = query.from?.trim() || "";
  const to = query.to?.trim() || "";
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (iso.test(from) && iso.test(to)) {
    const [a, b] = from <= to ? [from, to] : [to, from];
    return resolveFleetSummaryPeriod({ period: "custom", from: a, to: b, now });
  }
  const raw = (query.period || "").toLowerCase();
  if (raw === "year") {
    return resolveFleetSummaryPeriod({ period: "custom", from: `${today.slice(0, 4)}-01-01`, to: today, now });
  }
  if (raw && ["today", "7d", "30d", "90d", "month", "quarter", "custom"].includes(raw)) {
    return resolveFleetSummaryPeriod({ period: raw, from: query.from, to: query.to, now });
  }
  const days = Number(query.days);
  if (Number.isFinite(days) && days > 0) {
    const span = Math.min(3650, Math.max(1, Math.round(days)));
    return resolveFleetSummaryPeriod({
      period: "custom",
      from: shiftIsoDays(today, -(span - 1)),
      to: today,
      now,
    });
  }
  return resolveFleetSummaryPeriod({ period: "30d", now });
}

function kindWhere(kind: string | null | undefined) {
  if (kind === "trailer") return { vehicleKind: "trailer" as const };
  if (kind === "truck") return { vehicleKind: { not: "trailer" as const } };
  return {};
}

export async function buildFleetHealthReport(companyId: string, query: FleetHealthQuery | number = 30) {
  const q: FleetHealthQuery = typeof query === "number" ? { days: query } : query || {};
  const period = resolveHealthPeriod(q);
  const periodDays = period.days;
  const now = new Date();
  const periodStart = period.start;
  const periodEnd = period.end;
  const kind = q.kind === "trailer" ? "trailer" : q.kind === "truck" ? "truck" : "all";
  const settings = await loadFleetHealthSettings(companyId);
  const asOf = periodEnd > now ? now : new Date(periodEnd.getTime() - 1);

  const vehicles = await prisma.vehicle.findMany({
    where: { companyId, fleetStatus: "active", ...kindWhere(kind) },
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      makeModel: true,
      make: true,
      vehicleKind: true,
      fleetStatus: true,
      odometerKm: true,
      engineHours: true,
      gpsEnabled: true,
      odometerSource: true,
      odometerUpdatedAt: true,
      engineHoursUpdatedAt: true,
      avgDailyKm: true,
      counterType: true,
    },
    orderBy: { displayName: "asc" },
  });
  const vehicleIds = vehicles.map((v) => v.id);
  const [problems, reminders, inspectionDocs] = await Promise.all([
    prisma.fleetProblem.findMany({
      where: { companyId },
      include: {
        slaPauses: true,
        vehicle: { select: { id: true, truckNumber: true, displayName: true, makeModel: true } },
        trailer: { select: { id: true, truckNumber: true, displayName: true, makeModel: true } },
      },
    }),
    prisma.serviceReminder.findMany({ where: { companyId } }),
    vehicleIds.length
      ? prisma.document.findMany({
          where: {
            entityType: "vehicle",
            documentType: "diagnostic_card",
            expiryDate: { lt: now },
            entityId: { in: vehicleIds },
          },
          select: { entityId: true },
        })
      : Promise.resolve([]),
  ]);

  const idSet = new Set(vehicleIds);
  const scoped = problems.filter((p) => {
    const vid = p.vehicleId || p.trailerId;
    return vid != null && idSet.has(vid);
  });

  const expiredInspection = new Set(inspectionDocs.map((d) => d.entityId).filter((id) => idSet.has(id)));
  const reminderByVehicle = new Map<string, typeof reminders>();
  for (const r of reminders) {
    if (!idSet.has(r.vehicleId)) continue;
    const list = reminderByVehicle.get(r.vehicleId) || [];
    list.push(r);
    reminderByVehicle.set(r.vehicleId, list);
  }

  const activeProblems = scoped.filter((p) =>
    ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])
  );
  const byVehicle = new Map<string, typeof scoped>();
  for (const p of scoped) {
    const vid = p.vehicleId || p.trailerId;
    if (!vid) continue;
    const list = byVehicle.get(vid) || [];
    list.push(p);
    byVehicle.set(vid, list);
  }

  const vehicleRows = vehicles.map((v) => {
    const list = byVehicle.get(v.id) || [];
    const open = list.filter((p) =>
      ACTIVE_PROBLEM_STATUSES.includes(p.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])
    );
    const banned = open.some((p) => p.operationBan || p.operationPermission === "banned");
    const criticalOpen = open.some((p) => p.priority === "critical");
    const reminderList = reminderByVehicle.get(v.id) || [];
    const statusesNow = reminderList.map((r) => computeMaintenanceStatus(r, v, now).status);
    const overdueMaintenance = statusesNow.some((s) => s === "overdue");
    const approachingMaintenance = statusesNow.some((s) => s === "soon" || s === "due");
    const overdueInPeriod = reminderList.some((r) => computeMaintenanceStatus(r, v, asOf).status === "overdue");
    const recent = list.filter(
      (p) =>
        inWindow(p.discoveredAt, periodStart, periodEnd) &&
        p.source !== "planned_maintenance" &&
        p.repairClass !== "planned_to"
    );
    const closedRecent = list.filter(
      (p) =>
        inWindow(p.resolvedAt || p.closedAt, periodStart, periodEnd) &&
        p.source !== "planned_maintenance" &&
        p.repairClass !== "planned_to"
    );
    const byCat = new Map<string, number>();
    for (const p of closedRecent) {
      byCat.set(p.category, (byCat.get(p.category) || 0) + 1);
    }
    const repeatRepairs = [...byCat.values()].filter((n) => n > 1).length;
    const health = vehicleHealthScore({
      settings,
      banned,
      criticalOpen,
      overdueInspection: expiredInspection.has(v.id),
      openProblems: open.length,
      overdueMaintenance,
      approachingMaintenance,
      breakdowns30d: recent.length,
      repeatRepairs,
    });
    const grade = healthGrade(health.score);
    let status: "banned" | "critical" | "overdue_to" | "ok" = "ok";
    if (banned) status = "banned";
    else if (criticalOpen) status = "critical";
    else if (overdueMaintenance) status = "overdue_to";
    return {
      id: v.id,
      title: vehicleTitle(v),
      plate: v.truckNumber,
      score: health.score,
      grade: grade.label,
      gradeKey: grade.key,
      tone: grade.tone,
      openProblems: open.length,
      overdueTo: overdueInPeriod,
      overdueToNow: overdueMaintenance,
      kind: v.vehicleKind,
      status,
      banned,
      criticalOpen,
      fleetStatus: v.fleetStatus,
    };
  });

  const fleetScore =
    vehicleRows.length === 0 ? null : Math.round(vehicleRows.reduce((s, r) => s + r.score, 0) / vehicleRows.length);
  const grade =
    fleetScore == null ? { key: "watch" as const, label: "Нет данных", tone: "text-muted-foreground" } : healthGrade(fleetScore);

  const problemVehicle = (p: (typeof scoped)[number]) =>
    p.vehicle ? vehicleTitle(p.vehicle) : p.trailer ? vehicleTitle(p.trailer) : "—";

  const closedInPeriod = scoped.filter((p) => {
    const at = p.resolvedAt || p.closedAt;
    return inWindow(at, periodStart, periodEnd) && (p.status === "resolved" || p.status === "closed");
  });

  const closedWithRepairSla = closedInPeriod.filter((p) => p.repairSlaMinutes != null);
  const closedMetRepair = closedWithRepairSla.filter((p) => repairSlaOutcome(asProblemLite(p), p.resolvedAt || now) === true);
  const closedWithReaction = closedInPeriod.filter((p) => p.reactionSlaMinutes != null && p.acceptedAt);
  const closedMetReaction = closedWithReaction.filter((p) => reactionSlaOutcome(asProblemLite(p), p.resolvedAt || now) === true);

  const avg = (values: number[]) => (values.length ? Math.round(values.reduce((s, n) => s + n, 0) / values.length) : null);
  const timings = closedInPeriod.map((p) => problemTiming(asProblemLite(p), p.resolvedAt || now));

  const realOverdueProblems = activeProblems.filter((p) => isRealSlaOverdue(asProblemLite(p), now));
  const hurt = [
    ...closedWithRepairSla
      .filter((p) => repairSlaOutcome(asProblemLite(p), p.resolvedAt || now) === false)
      .map((p) => ({
        id: p.id,
        number: p.number,
        title: p.title,
        vehicle: problemVehicle(p),
        reason: "repair_sla",
      })),
    ...closedWithReaction
      .filter((p) => reactionSlaOutcome(asProblemLite(p), p.resolvedAt || now) === false)
      .map((p) => ({
        id: p.id,
        number: p.number,
        title: p.title,
        vehicle: problemVehicle(p),
        reason: "reaction_sla",
      })),
    ...realOverdueProblems.map((p) => ({
      id: p.id,
      number: p.number,
      title: p.title,
      vehicle: problemVehicle(p),
      reason: "overdue",
    })),
  ].filter((row, i, arr) => arr.findIndex((x) => x.id === row.id) === i);

  const unplanned = (p: (typeof scoped)[number]) =>
    p.source !== "planned_maintenance" && p.repairClass !== "planned_to";

  const unplannedRepairs = scoped.filter((p) => {
    if (!unplanned(p)) return false;
    return inWindow(p.discoveredAt, periodStart, periodEnd) || inWindow(p.resolvedAt || p.closedAt, periodStart, periodEnd);
  }).length;

  const criticalInPeriod = scoped.filter(
    (p) => p.priority === "critical" && p.status !== "cancelled" && inWindow(p.discoveredAt, periodStart, periodEnd)
  ).length;

  const bansInPeriod = new Set(
    scoped
      .filter(
        (p) =>
          (p.operationBan || p.operationPermission === "banned") &&
          p.status !== "cancelled" &&
          inWindow(p.discoveredAt, periodStart, periodEnd)
      )
      .map((p) => p.vehicleId || p.trailerId)
      .filter(Boolean)
  ).size;

  const overdueToVehicles = vehicleRows.filter((v) => v.overdueTo).length;
  const facts = {
    open: activeProblems.length,
    critical: criticalInPeriod,
    overdue: realOverdueProblems.length,
    bans: bansInPeriod,
    overdueMaintenance: overdueToVehicles,
    repairs30d: unplannedRepairs,
    repairsInPeriod: unplannedRepairs,
  };

  return {
    fleetScore,
    grade: { key: grade.key, label: grade.label, tone: grade.tone },
    periodDays,
    period: {
      key: period.key,
      from: period.fromIso,
      to: period.toIso,
      days: period.days,
      label: period.label,
    },
    kind,
    vehicles: vehicleRows,
    sla: {
      inNorm: closedWithRepairSla.length
        ? Math.round((closedMetRepair.length / closedWithRepairSla.length) * 100)
        : null,
      overdue: realOverdueProblems.length,
      avgReactionMin: avg(timings.map((t) => t.reactionMinutes).filter((n): n is number => n != null)),
      avgActiveMin: avg(timings.map((t) => t.activeMinutes)),
      avgTotalMin: avg(timings.map((t) => t.totalMinutes)),
      reactionInSla: closedWithReaction.length
        ? Math.round((closedMetReaction.length / closedWithReaction.length) * 100)
        : null,
      closedInPeriod: closedInPeriod.length,
      hurt,
    },
    breakdown: {
      inRepair: activeProblems.filter((p) => p.status === "in_repair").length,
      awaitingReturn: activeProblems.filter((p) => p.status === "awaiting_trip_return").length,
      waitingParts: activeProblems.filter((p) => p.status === "waiting_parts").length,
      waitingService: activeProblems.filter((p) => p.status === "waiting_service").length,
      realOverdue: realOverdueProblems.length,
    },
    facts,
  };
}
