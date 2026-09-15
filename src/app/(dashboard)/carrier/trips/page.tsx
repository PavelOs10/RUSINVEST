import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CarrierTripsPage } from "@/components/features/carrier-trips-page";
import type { CarrierTripRow } from "@/components/features/carrier-trips-table";
import { serializeForClient } from "@/lib/serialize";

export default async function CarrierTripsRoute() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: session.companyId },
    include: {
      order: {
        include: { shipperCompany: { select: { companyName: true } } },
      },
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: {
        select: {
          truckNumber: true,
          displayName: true,
          makeModel: true,
          assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
        },
      },
      dispatcher: { select: { fullName: true } },
      financeRecord: {
        select: {
          paymentStatus: true,
          clientDueDate: true,
          revenueAmount: true,
          payments: { select: { amountKopecks: true } },
        },
      },
      invoices: { select: { amount: true, paidAmount: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return <CarrierTripsPage trips={serializeForClient(trips) as CarrierTripRow[]} />;
}
