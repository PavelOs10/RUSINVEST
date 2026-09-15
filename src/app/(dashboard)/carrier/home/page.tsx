import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CarrierHomePage } from "@/components/features/carrier-home-page";
import { serializeForClient } from "@/lib/serialize";
import { tripFinancials } from "@/lib/services";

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
          const f = tripFinancials(t);
          return {
            id: t.id,
            orderNumber: t.order.orderNumber,
            status: t.status,
            revenue: f.revenue,
            margin: f.margin,
            costsEntered: f.costsEntered,
          };
        })
      )}
    />
  );
}
