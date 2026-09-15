import prisma from "@/lib/prisma";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

/**
 * Публичные агрегаты для маркетинговых экранов.
 * periodLabel обязателен вместе с source — без периода цифры нельзя показывать на login.
 */
export async function GET() {
  try {
    const [shippers, carriers, containers] = await Promise.all([
      prisma.company.count({ where: { companyType: "shipper", status: "active" } }),
      prisma.company.count({ where: { companyType: "carrier", status: "active" } }),
      prisma.trip.count({ where: { status: "completed" } }),
    ]);

    return apiSuccess({
      shippers,
      carriers,
      containers,
      source: "production" as const,
      // Накопительные счётчики без среза по датам — явная подпись, чтобы UI не врал.
      periodLabel: "за всё время",
      generatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
