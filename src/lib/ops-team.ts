import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import type { SessionUser } from "@/lib/auth";
import { OPEN_TRIP_PROBLEM_STATUSES, ACTIVE_TRIP_STATUSES } from "@/lib/dispatcher-constants";
import { writePlatformActionLog } from "@/lib/nominal-account";

const TEAM_ROLES = ["dispatcher", "admin"] as const;

export async function listOpsTeam() {
  const users = await prisma.user.findMany({
    where: { role: { in: [...TEAM_ROLES] }, status: "active" },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      opsStatus: true,
      opsZone: true,
      autoAssignNewOrders: true,
      substituteUserId: true,
      substitute: { select: { id: true, fullName: true } },
    },
    orderBy: { fullName: "asc" },
  });

  const ids = users.map((u) => u.id);
  const [orderCounts, tripCounts, problemCounts] = await Promise.all([
    prisma.order.groupBy({
      by: ["opsOwnerUserId"],
      where: {
        opsOwnerUserId: { in: ids },
        financialAdmission: "admitted",
        status: { in: ["verified", "published", "assigned", "in_progress"] },
      },
      _count: { _all: true },
    }),
    prisma.trip.groupBy({
      by: ["dispatcherId"],
      where: { dispatcherId: { in: ids }, status: { in: [...ACTIVE_TRIP_STATUSES] } },
      _count: { _all: true },
    }),
    prisma.tripProblem.groupBy({
      by: ["ownerUserId"],
      where: { ownerUserId: { in: ids }, status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } },
      _count: { _all: true },
    }),
  ]);

  const ordersBy = new Map(orderCounts.map((r) => [r.opsOwnerUserId, r._count._all]));
  const tripsBy = new Map(tripCounts.map((r) => [r.dispatcherId, r._count._all]));
  const problemsBy = new Map(problemCounts.map((r) => [r.ownerUserId, r._count._all]));

  return users.map((u) => {
    const orders = ordersBy.get(u.id) || 0;
    const trips = tripsBy.get(u.id) || 0;
    const problems = problemsBy.get(u.id) || 0;
    return {
      ...u,
      load: { orders, trips, problems, total: orders + trips + problems },
    };
  });
}

export async function patchOpsMember(
  session: SessionUser,
  userId: string,
  body: {
    opsStatus?: string;
    opsZone?: string | null;
    autoAssignNewOrders?: boolean;
    substituteUserId?: string | null;
  }
) {
  if (session.role !== "admin" && session.role !== "dispatcher") {
    throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");
  }
  const target = await prisma.user.findUnique({ where: { id: userId } });
  if (!target || !TEAM_ROLES.includes(target.role as (typeof TEAM_ROLES)[number])) {
    throw new DomainError("Сотрудник не из операционной команды РУСИНВЕСТ", 404, "NOT_FOUND");
  }
  if (session.role === "dispatcher" && session.id !== userId && body.autoAssignNewOrders !== undefined) {
    // диспетчер может менять свой статус/зону; автоназначение коллеге — тоже (смена), RBAC нет
  }
  return prisma.user.update({
    where: { id: userId },
    data: {
      ...(body.opsStatus ? { opsStatus: body.opsStatus as never } : {}),
      ...(body.opsZone !== undefined ? { opsZone: body.opsZone?.trim() || null } : {}),
      ...(typeof body.autoAssignNewOrders === "boolean" ? { autoAssignNewOrders: body.autoAssignNewOrders } : {}),
      ...(body.substituteUserId !== undefined
        ? { substituteUserId: body.substituteUserId || null }
        : {}),
    },
    select: {
      id: true,
      fullName: true,
      opsStatus: true,
      opsZone: true,
      autoAssignNewOrders: true,
      substituteUserId: true,
    },
  });
}

export async function assignOpsOwnerIfEmpty(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { id: true, opsOwnerUserId: true, financialAdmission: true, orderSource: true },
  });
  if (!order || order.orderSource !== "platform" || order.financialAdmission !== "admitted") return;
  if (order.opsOwnerUserId) return;

  const candidates = await prisma.user.findMany({
    where: {
      role: "dispatcher",
      status: "active",
      autoAssignNewOrders: true,
      opsStatus: { in: ["on_shift", "available"] },
    },
    select: { id: true, substituteUserId: true, opsStatus: true },
  });
  if (!candidates.length) return;

  const loads = await prisma.order.groupBy({
    by: ["opsOwnerUserId"],
    where: {
      opsOwnerUserId: { in: candidates.map((c) => c.id) },
      status: { in: ["verified", "published", "assigned", "in_progress"] },
    },
    _count: { _all: true },
  });
  const loadMap = new Map(loads.map((r) => [r.opsOwnerUserId, r._count._all]));
  const sorted = [...candidates].sort((a, b) => (loadMap.get(a.id) || 0) - (loadMap.get(b.id) || 0));
  const pick = sorted[0];
  await prisma.order.update({
    where: { id: orderId },
    data: { opsOwnerUserId: pick.id },
  });
}

export async function transferWork(params: {
  session: SessionUser;
  fromUserId: string;
  toUserId: string;
  reason: string;
}) {
  if (params.session.role !== "admin" && params.session.role !== "dispatcher") {
    throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");
  }
  const reason = params.reason.trim();
  if (reason.length < 5) throw new DomainError("Укажите причину передачи", 400, "REASON");
  if (params.fromUserId === params.toUserId) {
    throw new DomainError("Нельзя передать работу самому себе", 400, "SAME_USER");
  }
  const [from, to] = await Promise.all([
    prisma.user.findUnique({ where: { id: params.fromUserId } }),
    prisma.user.findUnique({ where: { id: params.toUserId } }),
  ]);
  if (!from || !to) throw new DomainError("Сотрудник не найден", 404, "NOT_FOUND");
  if (!TEAM_ROLES.includes(to.role as (typeof TEAM_ROLES)[number])) {
    throw new DomainError("Получатель должен быть из операционной команды", 400, "NOT_TEAM");
  }

  const [orders, trips, problems] = await Promise.all([
    prisma.order.findMany({
      where: {
        opsOwnerUserId: from.id,
        status: { in: ["draft", "new", "verified", "published", "assigned", "in_progress", "awaiting_financial_decision"] },
      },
      select: { id: true },
    }),
    prisma.trip.findMany({
      where: { dispatcherId: from.id, status: { notIn: ["completed"] } },
      select: { id: true },
    }),
    prisma.tripProblem.findMany({
      where: { ownerUserId: from.id, status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } },
      select: { id: true },
    }),
  ]);

  const orderIds = orders.map((o) => o.id);
  const tripIds = trips.map((t) => t.id);
  const problemIds = problems.map((p) => p.id);

  await prisma.$transaction([
    prisma.order.updateMany({ where: { id: { in: orderIds } }, data: { opsOwnerUserId: to.id } }),
    prisma.trip.updateMany({ where: { id: { in: tripIds } }, data: { dispatcherId: to.id } }),
    prisma.tripProblem.updateMany({ where: { id: { in: problemIds } }, data: { ownerUserId: to.id } }),
    prisma.workTransfer.create({
      data: {
        fromUserId: from.id,
        toUserId: to.id,
        actorUserId: params.session.id,
        reason,
        orderIds,
        tripIds,
        problemIds,
      },
    }),
  ]);

  await writePlatformActionLog(prisma, {
    companyId: params.session.companyId,
    userId: params.session.id,
    action: "ops_work_transfer",
    entityType: "user",
    entityId: from.id,
    summary: `${params.session.fullName} передал работу ${from.fullName} → ${to.fullName}. ${reason}`,
    payload: { orderIds, tripIds, problemIds },
  });

  return {
    fromUserId: from.id,
    toUserId: to.id,
    orders: orderIds.length,
    trips: tripIds.length,
    problems: problemIds.length,
  };
}
