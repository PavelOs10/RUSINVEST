import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { TIRE_READ_ROLES, TIRE_WRITE_ROLES, createTireSet } from "@/lib/tire-service";

export async function GET() {
  try {
    const session = await requireSession([...TIRE_READ_ROLES] as UserRole[]);
    const sets = await prisma.tireSet.findMany({
      where: { companyId: session.companyId },
      include: {
        tires: { select: { id: true, number: true, status: true, mileageAccumulatedKm: true, mileageFromStartKm: true } },
        vehicle: { select: { truckNumber: true, displayName: true } },
      },
      orderBy: { name: "asc" },
    });
    return apiSuccess({ sets });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const set = await createTireSet(session, body);
    return apiSuccess({ set }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
