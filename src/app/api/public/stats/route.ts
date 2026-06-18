import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    const [shippers, carriers, containers] = await Promise.all([
      prisma.company.count({ where: { companyType: "shipper" } }),
      prisma.company.count({ where: { companyType: "carrier" } }),
      prisma.trip.count({ where: { status: "completed" } }),
    ]);

    return apiSuccess({ shippers, carriers, containers });
  } catch (error) {
    return handleApiError(error);
  }
}
