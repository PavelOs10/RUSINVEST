import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CarrierHomePage } from "@/components/features/carrier-home-page";
import { serializeForClient } from "@/lib/serialize";
import { decimalToNumber } from "@/lib/utils";

export default async function CarrierHomeRoute() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: session.companyId },
    include: {
      order: { select: { orderNumber: true, ratePrice: true } },
      financeRecord: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <CarrierHomePage
      recentTrips={serializeForClient(
        trips.slice(0, 8).map((t) => {
          const revenue = decimalToNumber(t.financeRecord?.revenueAmount ?? t.revenue ?? t.order.ratePrice ?? 0);
          let margin = decimalToNumber(t.financeRecord?.marginFact ?? t.marginEstimate ?? 0);
          if (!margin && t.financeRecord) {
            margin =
              revenue -
              decimalToNumber(t.financeRecord.fuelCostEstimate) -
              decimalToNumber(t.financeRecord.driverPayment) -
              decimalToNumber(t.financeRecord.tollCostEstimate) -
              decimalToNumber(t.financeRecord.extraCosts) -
              decimalToNumber(t.financeRecord.downtimeCost);
          }
          return {
            id: t.id,
            orderNumber: t.order.orderNumber,
            status: t.status,
            revenue,
            margin,
          };
        })
      )}
    />
  );
}
