import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { CarrierTripsTable, type CarrierTripRow } from "@/components/features/carrier-trips-table";
import { serializeForClient } from "@/lib/serialize";

export default async function CarrierTripsPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const trips = await prisma.trip.findMany({
    where: { carrierCompanyId: session.companyId },
    include: {
      order: true,
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: { select: { truckNumber: true, displayName: true } },
      dispatcher: { select: { fullName: true } },
      financeRecord: true,
      invoices: { select: { amount: true, paidAmount: true, status: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Мои заявки</h1>
        <p className="text-muted-foreground">Принятые и выполняемые перевозки</p>
      </div>

      <Card>
        <CarrierTripsTable trips={serializeForClient(trips) as CarrierTripRow[]} />
      </Card>
    </div>
  );
}
