import prisma from "@/lib/prisma";
import { lastKnownPosition } from "@/lib/trip-geo";
import { ACTIVE_TRIP_STATUSES, OPEN_TRIP_PROBLEM_STATUSES } from "@/lib/dispatcher-constants";
import { listOpsTeam } from "@/lib/ops-team";

const UNASSIGNED_WHERE = {
  orderSource: "platform" as const,
  markedForDeletion: false,
  financialAdmission: "admitted" as const,
  status: { in: ["verified", "published"] as ("verified" | "published")[] },
  assignments: { none: { status: "confirmed" as const } },
};

function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

export async function loadDispatcherHome() {
  const todayStart = startOfDay();
  const todayEnd = endOfDay();
  const now = new Date();

  const [
    newOrders,
    unassignedOrders,
    openProblems,
    activeTrips,
    pendingDocs,
    routeProposals,
    actionOrders,
    actionProblems,
    todayTrips,
    upcomingTrips,
    activeTripRows,
    backhauls,
    team,
  ] = await Promise.all([
    prisma.order.count({
      where: {
        orderSource: "platform",
        markedForDeletion: false,
        financialAdmission: "admitted",
        status: { in: ["new", "verified"] },
      },
    }),
    prisma.order.count({ where: UNASSIGNED_WHERE }),
    prisma.tripProblem.count({ where: { status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } } }),
    prisma.trip.count({
      where: { status: { in: [...ACTIVE_TRIP_STATUSES] }, carrierCompanyId: { not: null } },
    }),
    prisma.document.count({
      where: {
        verificationStatus: { in: ["uploaded", "under_review"] },
        markedForDeletion: false,
      },
    }),
    prisma.routeChangeProposal.count({ where: { status: "proposed" } }),
    prisma.order.findMany({
      where: UNASSIGNED_WHERE,
      select: {
        id: true,
        orderNumber: true,
        pickupCity: true,
        dropoffCity: true,
        readyDate: true,
        dispatchPriority: true,
        opsOwner: { select: { fullName: true } },
      },
      orderBy: [{ dispatchPriority: "desc" }, { createdAt: "asc" }],
      take: 8,
    }),
    prisma.tripProblem.findMany({
      where: { status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } },
      select: {
        id: true,
        title: true,
        severity: true,
        status: true,
        createdAt: true,
        trip: {
          select: {
            id: true,
            order: { select: { orderNumber: true } },
          },
        },
        owner: { select: { fullName: true } },
      },
      orderBy: [{ severity: "desc" }, { createdAt: "asc" }],
      take: 8,
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: { not: null },
        status: { in: [...ACTIVE_TRIP_STATUSES, "awaiting_documents"] },
        OR: [
          { plannedDepartureAt: { gte: todayStart, lte: todayEnd } },
          { plannedArrivalAt: { gte: todayStart, lte: todayEnd } },
          { order: { readyDate: { gte: todayStart, lte: todayEnd } } },
        ],
      },
      select: {
        id: true,
        status: true,
        startCity: true,
        endCity: true,
        plannedDepartureAt: true,
        plannedArrivalAt: true,
        etaAt: true,
        order: { select: { orderNumber: true, readyDate: true } },
        carrierCompany: { select: { companyName: true } },
        assignedDriver: { select: { fullName: true } },
      },
      orderBy: { plannedDepartureAt: "asc" },
      take: 12,
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: { not: null },
        status: { in: [...ACTIVE_TRIP_STATUSES] },
        OR: [{ etaAt: { gte: now } }, { plannedArrivalAt: { gte: now } }],
      },
      select: {
        id: true,
        status: true,
        etaAt: true,
        plannedArrivalAt: true,
        startCity: true,
        endCity: true,
        order: { select: { orderNumber: true } },
        assignedDriver: { select: { fullName: true } },
        events: {
          where: { geoLat: { not: null } },
          orderBy: { eventTime: "desc" },
          take: 1,
          select: { geoLat: true, geoLng: true, eventTime: true, source: true, comment: true },
        },
      },
      orderBy: { etaAt: "asc" },
      take: 8,
    }),
    prisma.trip.findMany({
      where: { status: { in: [...ACTIVE_TRIP_STATUSES] }, carrierCompanyId: { not: null } },
      select: {
        id: true,
        status: true,
        startCity: true,
        endCity: true,
        etaAt: true,
        order: { select: { orderNumber: true, pickupCoordinates: true, dropoffCoordinates: true } },
        assignedDriver: { select: { fullName: true } },
        events: {
          where: { geoLat: { not: null } },
          orderBy: { eventTime: "asc" },
          select: { geoLat: true, geoLng: true, eventTime: true, source: true, eventType: true, comment: true },
        },
      },
      take: 40,
    }),
    prisma.backhaulSuggestion.findMany({
      where: { status: { in: ["suggested", "viewed"] } },
      select: {
        id: true,
        score: true,
        baseTrip: { select: { id: true, order: { select: { orderNumber: true } }, endCity: true } },
        candidateOrder: { select: { id: true, orderNumber: true, pickupCity: true, dropoffCity: true } },
      },
      orderBy: { score: "desc" },
      take: 6,
    }),
    listOpsTeam(),
  ]);

  const mapPoints = activeTripRows
    .map((trip) => {
      const pos = lastKnownPosition(trip.events);
      if (!pos) return null;
      return {
        tripId: trip.id,
        orderNumber: trip.order.orderNumber,
        coords: pos.point.coords,
        label: `${trip.order.orderNumber} · ${pos.label}`,
        isCurrent: pos.isCurrent,
        sourceLabel: pos.sourceLabel,
        ageMinutes: pos.ageMinutes,
      };
    })
    .filter(Boolean);

  const queue = [
    ...actionOrders.map((o) => ({
      kind: "order" as const,
      href: `/dispatcher/orders/${o.id}`,
      title: `Заявка без перевозчика · ${o.orderNumber}`,
      detail: `${o.pickupCity} → ${o.dropoffCity}${o.opsOwner?.fullName ? ` · ${o.opsOwner.fullName}` : ""}`,
      at: o.readyDate,
    })),
    ...actionProblems.map((p) => ({
      kind: "problem" as const,
      href: `/dispatcher/problems/${p.id}`,
      title: `${p.trip.order.orderNumber} · ${p.title}`,
      detail: p.owner?.fullName ? `Ответственный: ${p.owner.fullName}` : "Без ответственного",
      at: p.createdAt,
    })),
  ].slice(0, 12);

  return {
    kpis: {
      newOrders,
      unassignedOrders,
      openProblems,
      activeTrips,
      pendingDocs,
      routeProposals,
    },
    queue,
    todayTrips,
    upcomingTrips: upcomingTrips.map((t) => ({
      ...t,
      position: lastKnownPosition(t.events),
    })),
    mapPoints,
    backhauls,
    team: team.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      opsStatus: u.opsStatus,
      opsZone: u.opsZone,
      load: u.load.total,
    })),
  };
}
