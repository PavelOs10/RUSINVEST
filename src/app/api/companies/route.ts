import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    await requireSession(["admin", "dispatcher"] as import("@prisma/client").UserRole[]);

    const companies = await prisma.company.findMany({
      include: {
        _count: { select: { users: true, vehicles: true, drivers: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(companies);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSession(["admin"] as import("@prisma/client").UserRole[]);
    const body = await request.json();

    const company = await prisma.company.create({ data: body });
    return apiSuccess(company, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
