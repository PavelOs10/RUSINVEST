import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import type { SessionUser } from "@/lib/auth";
import { writePlatformActionLog } from "@/lib/nominal-account";
import { derivePickupDropoff } from "@/lib/carrier-own-order-options";

export type RoutePointInput = Record<string, unknown>;

export function serializeRoutePoints(points: Array<{
  pointType: string;
  plannedDate?: Date | string | null;
  timeFrom?: string | null;
  timeTo?: string | null;
  portCode?: string | null;
  city?: string | null;
  address?: string | null;
  containerType?: string | null;
  weightTons?: number | null;
  cargoName?: string | null;
  extras?: string | null;
  notes?: string | null;
}>) {
  return points.map((p, index) => ({
    sortOrder: index,
    pointType: p.pointType,
    plannedDate: p.plannedDate ? new Date(p.plannedDate).toISOString() : null,
    timeFrom: p.timeFrom || null,
    timeTo: p.timeTo || null,
    portCode: p.portCode || null,
    city: p.city || null,
    address: p.address || null,
    containerType: p.containerType || null,
    weightTons: p.weightTons ?? null,
    cargoName: p.cargoName || null,
    extras: p.extras || null,
    notes: p.notes || null,
  }));
}

export async function applyRoutePointsToOrder(
  orderId: string,
  parsed: RoutePointInput[],
  orderDirection: string | null,
  db: Prisma.TransactionClient | typeof prisma = prisma
) {
  await db.orderRoutePoint.deleteMany({ where: { orderId } });
  if (!parsed.length) return;
  await db.orderRoutePoint.createMany({
    data: parsed.map((p, index) => ({
      orderId,
      sortOrder: index,
      pointType: String(p.pointType || "loading"),
      plannedDate: p.plannedDate ? new Date(String(p.plannedDate)) : null,
      timeFrom: p.timeFrom ? String(p.timeFrom) : null,
      timeTo: p.timeTo ? String(p.timeTo) : null,
      portCode: p.portCode ? String(p.portCode) : null,
      city: p.city ? String(p.city) : null,
      address: p.address ? String(p.address) : null,
      containerType: p.containerType ? String(p.containerType) : null,
      weightTons: p.weightTons !== undefined && p.weightTons !== "" ? Number(p.weightTons) : null,
      cargoName: p.cargoName ? String(p.cargoName) : null,
      extras: p.extras ? String(p.extras) : null,
      notes: p.notes ? String(p.notes) : null,
    })),
  });
  const derived = derivePickupDropoff(
    parsed.map((p) => ({
      pointType: String(p.pointType || ""),
      city: p.city ? String(p.city) : "",
      address: p.address ? String(p.address) : "",
    })),
    orderDirection || "import_route"
  );
  const patch: Prisma.OrderUpdateInput = {};
  const tripPatch: Prisma.TripUpdateInput = {};
  if (derived.pickupCity) {
    patch.pickupCity = derived.pickupCity;
    patch.pickupAddress = derived.pickupAddress;
    tripPatch.startCity = derived.pickupCity;
  }
  if (derived.dropoffCity) {
    patch.dropoffCity = derived.dropoffCity;
    patch.dropoffAddress = derived.dropoffAddress;
    tripPatch.endCity = derived.dropoffCity;
  }
  if (Object.keys(patch).length) {
    await db.order.update({ where: { id: orderId }, data: patch });
  }
  if (Object.keys(tripPatch).length) {
    await db.trip.updateMany({ where: { orderId }, data: tripPatch });
  }
}

export async function proposeRouteChange(params: {
  session: SessionUser;
  tripId: string;
  points: RoutePointInput[];
  reason: string;
}) {
  const reason = params.reason.trim();
  if (reason.length < 5) {
    throw new DomainError("Для предложения смены маршрута укажите причину", 400, "REASON");
  }
  const trip = await prisma.trip.findUnique({
    where: { id: params.tripId },
    include: {
      order: { include: { routePoints: { orderBy: { sortOrder: "asc" } } } },
    },
  });
  if (!trip) throw new DomainError("Рейс не найден", 404, "TRIP_NOT_FOUND");
  if (trip.order.orderSource === "carrier_own") {
    throw new DomainError("Собственная заявка перевозчика меняется напрямую, без предложения", 400, "OWN_ORDER");
  }
  const staff = params.session.role === "admin" || params.session.role === "dispatcher";
  const own = params.session.role === "carrier_owner" && trip.carrierCompanyId === params.session.companyId;
  if (!staff && !own) throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");

  await prisma.routeChangeProposal.updateMany({
    where: { tripId: trip.id, status: "proposed" },
    data: { status: "superseded" },
  });

  const created = await prisma.routeChangeProposal.create({
    data: {
      tripId: trip.id,
      orderId: trip.orderId,
      reason,
      proposedPoints: params.points as Prisma.InputJsonValue,
      currentSnapshot: serializeRoutePoints(trip.order.routePoints) as Prisma.InputJsonValue,
      proposedByUserId: params.session.id,
    },
  });
  await writePlatformActionLog(prisma, {
    companyId: trip.carrierCompanyId || params.session.companyId,
    userId: params.session.id,
    action: "route_change_proposed",
    entityType: "trip",
    entityId: trip.id,
    summary: `${params.session.fullName} предложил смену маршрута по заявке ${trip.order.orderNumber}`,
    payload: { proposalId: created.id, reason },
  });
  return created;
}

export async function listRouteChangeProposals(params: {
  session: SessionUser;
  tripId?: string;
  status?: string;
}) {
  const staff = params.session.role === "admin" || params.session.role === "dispatcher";
  const where: Prisma.RouteChangeProposalWhereInput = {};
  if (params.tripId) where.tripId = params.tripId;
  if (params.status && params.status !== "all") where.status = params.status as never;
  else if (!params.tripId) where.status = "proposed";

  if (!staff) {
    if (params.session.role !== "carrier_owner") {
      throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");
    }
    where.trip = { carrierCompanyId: params.session.companyId };
  }

  return prisma.routeChangeProposal.findMany({
    where,
    include: {
      proposedBy: { select: { id: true, fullName: true } },
      reviewedBy: { select: { id: true, fullName: true } },
      trip: {
        select: {
          id: true,
          status: true,
          startCity: true,
          endCity: true,
          carrierCompanyId: true,
          order: { select: { orderNumber: true, orderSource: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
}

export async function reviewRouteChange(params: {
  session: SessionUser;
  proposalId: string;
  decision: "approved" | "rejected";
  comment?: string | null;
}) {
  if (params.session.role !== "admin" && params.session.role !== "dispatcher") {
    throw new DomainError("Применить маршрут может только диспетчер РУСИНВЕСТ", 403, "FORBIDDEN");
  }
  const proposal = await prisma.routeChangeProposal.findUnique({
    where: { id: params.proposalId },
    include: { order: { select: { orderDirection: true, orderNumber: true } }, trip: true },
  });
  if (!proposal) throw new DomainError("Предложение не найдено", 404, "NOT_FOUND");
  if (proposal.status !== "proposed") {
    throw new DomainError("Предложение уже рассмотрено", 409, "ALREADY_REVIEWED");
  }
  if (params.decision === "rejected") {
    return prisma.routeChangeProposal.update({
      where: { id: proposal.id },
      data: {
        status: "rejected",
        reviewComment: params.comment?.trim() || null,
        reviewedByUserId: params.session.id,
        reviewedAt: new Date(),
      },
    });
  }
  const points = (Array.isArray(proposal.proposedPoints) ? proposal.proposedPoints : []) as RoutePointInput[];
  await prisma.$transaction(async (tx) => {
    await applyRoutePointsToOrder(proposal.orderId, points, proposal.order.orderDirection, tx);
    await tx.routeChangeProposal.update({
      where: { id: proposal.id },
      data: {
        status: "approved",
        reviewComment: params.comment?.trim() || null,
        reviewedByUserId: params.session.id,
        reviewedAt: new Date(),
      },
    });
  });
  await writePlatformActionLog(prisma, {
    companyId: proposal.trip.carrierCompanyId || params.session.companyId,
    userId: params.session.id,
    action: "route_change_approved",
    entityType: "trip",
    entityId: proposal.tripId,
    summary: `${params.session.fullName} применил смену маршрута по заявке ${proposal.order.orderNumber}`,
  });
  return prisma.routeChangeProposal.findUnique({ where: { id: proposal.id } });
}
