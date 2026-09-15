import { NextRequest } from "next/server";
import type { Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { isFleetProblemOverdue, FLEET_PROBLEM_STATUSES, ACTIVE_PROBLEM_STATUSES } from "@/lib/fleet-problem-options";
import {
  PROBLEM_READ_ROLES,
  PROBLEM_WRITE_ROLES,
  companyProblemFacts,
  createFleetProblem,
  listCompanyStaff,
  listOperationBans,
  maybeNotifyDueDates,
  problemInclude,
  serializeProblem,
} from "@/lib/fleet-problem-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...PROBLEM_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const vehicleId = searchParams.get("vehicleId");
    const category = searchParams.get("category");
    const priority = searchParams.get("priority");
    const responsible = searchParams.get("responsible");
    const sort = searchParams.get("sort") || "new";

    const where: Prisma.FleetProblemWhereInput = { companyId: session.companyId };
    if (vehicleId) where.vehicleId = vehicleId;
    if (category) where.category = category;
    if (priority) where.priority = priority;
    if (responsible) {
      where.OR = [
        { responsibleUserId: responsible },
        { responsibleName: { contains: responsible, mode: "insensitive" } },
      ];
    }
    if (q) {
      where.AND = [
        ...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []),
        {
          OR: [
            { title: { contains: q, mode: "insensitive" } },
            { description: { contains: q, mode: "insensitive" } },
            { number: { contains: q, mode: "insensitive" } },
            { responsibleName: { contains: q, mode: "insensitive" } },
            { discoveredByName: { contains: q, mode: "insensitive" } },
            { vehicle: { truckNumber: { contains: q, mode: "insensitive" } } },
            { vehicle: { displayName: { contains: q, mode: "insensitive" } } },
            { driver: { fullName: { contains: q, mode: "insensitive" } } },
          ],
        },
      ];
    }
    if (from || to) {
      const discoveredAt: { gte?: Date; lte?: Date } = {};
      if (from) discoveredAt.gte = new Date(from);
      if (to) {
        const end = new Date(to);
        end.setHours(23, 59, 59, 999);
        discoveredAt.lte = end;
      }
      where.discoveredAt = discoveredAt;
    }

    const [items, staff, bans, facts] = await Promise.all([
      prisma.fleetProblem.findMany({
        where,
        include: problemInclude,
        orderBy: sort === "old" ? { discoveredAt: "asc" } : { discoveredAt: "desc" },
      }),
      listCompanyStaff(session.companyId),
      listOperationBans(session.companyId),
      companyProblemFacts(session.companyId),
    ]);

    maybeNotifyDueDates(session.companyId).catch(() => undefined);

    const all = items.map(serializeProblem);
    const counts: Record<string, number> = {
      overdue: all.filter((i) => i.overdue).length,
      critical: all.filter((i) => i.priority === "critical" && i.status !== "closed" && i.status !== "cancelled").length,
      active: all.filter((i) => ACTIVE_PROBLEM_STATUSES.includes(i.status as (typeof ACTIVE_PROBLEM_STATUSES)[number])).length,
    };
    for (const s of FLEET_PROBLEM_STATUSES) {
      counts[s.value] = all.filter((i) => i.status === s.value).length;
    }
    counts.open = (counts.open || 0) + (counts.detected || 0);

    let list = all;
    if (status === "overdue") list = all.filter((i) => isFleetProblemOverdue(i));
    else if (status) list = all.filter((i) => i.status === status);

    const [vehicles, drivers, trips, parts] = await Promise.all([
      prisma.vehicle.findMany({
        where: { companyId: session.companyId },
        select: {
          id: true,
          truckNumber: true,
          displayName: true,
          makeModel: true,
          vehicleKind: true,
          odometerKm: true,
          defaultProblemResponsibleUserId: true,
          defaultProblemResponsibleName: true,
          assignedTrailerId: true,
          driverId: true,
        },
        orderBy: { displayName: "asc" },
      }),
      prisma.driver.findMany({
        where: { companyId: session.companyId },
        select: { id: true, fullName: true },
        orderBy: { fullName: "asc" },
      }),
      prisma.trip.findMany({
        where: { carrierCompanyId: session.companyId, status: { not: "completed" } },
        select: {
          id: true,
          startCity: true,
          endCity: true,
          status: true,
          assignedVehicleId: true,
          assignedDriverId: true,
        },
        take: 50,
        orderBy: { createdAt: "desc" },
      }),
      prisma.sparePart.findMany({
        where: { companyId: session.companyId, isActive: true },
        select: {
          id: true,
          name: true,
          article: true,
          unit: true,
          quantity: true,
          reservedQuantity: true,
          price: true,
          warehouse: true,
        },
        orderBy: { name: "asc" },
        take: 200,
      }),
    ]);

    return apiSuccess({
      problems: list,
      counts,
      facts,
      bans,
      me: { fullName: session.fullName },
      staff,
      vehicles,
      drivers,
      trips,
      parts: parts.map((p) => ({
        ...p,
        price: p.price != null ? Number(p.price) : null,
        available: Math.max(0, (p.quantity || 0) - (p.reservedQuantity || 0)),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...PROBLEM_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const result = await createFleetProblem(session, body);
    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
