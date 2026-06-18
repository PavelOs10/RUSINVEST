import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { TableCard } from "@/components/ui/table-card";
import { CarrierDocumentsTable } from "@/components/features/carrier-documents-table";
import { serializeForClient } from "@/lib/serialize";

export default async function CarrierDocumentsPage() {
  const session = await requireSession(["carrier_owner"]);

  const trips = await prisma.trip.findMany({
    where: {
      carrierCompanyId: session!.companyId,
      status: { in: ["unloaded", "returned", "completed"] },
    },
    include: {
      order: true,
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: { select: { truckNumber: true, displayName: true } },
      documents: true,
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Документы</h1>
      <TableCard tableId="carrier-documents" title="Выполненные заявки" defaultFontSize={12}>
        <CarrierDocumentsTable trips={serializeForClient(trips)} />
      </TableCard>
    </div>
  );
}
