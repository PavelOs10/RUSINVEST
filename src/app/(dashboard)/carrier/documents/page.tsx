import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { Card, Badge } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { formatOrderRoute } from "@/lib/order-options";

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
      <Card title="Выполненные заявки">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-3 pr-3 font-medium">№ заявки</th>
                <th className="pb-3 pr-3 font-medium">Водитель</th>
                <th className="pb-3 pr-3 font-medium">ТС</th>
                <th className="pb-3 pr-3 font-medium">Маршрут</th>
                <th className="pb-3 pr-3 font-medium">ТТН</th>
                <th className="pb-3 pr-3 font-medium">Порожняя ТТН</th>
                <th className="pb-3 font-medium">Статус</th>
              </tr>
            </thead>
            <tbody>
              {trips.map((trip) => {
                const ttn = trip.documents.find((d) => d.documentType === "transport_note");
                const emptyTtn = trip.documents.find((d) => d.documentType === "eir");
                const isImport = trip.order.orderDirection === "import_route";

                return (
                  <tr key={trip.id} className="border-b border-border/50 align-top">
                    <td className="py-3 pr-3 font-medium">{trip.order.orderNumber}</td>
                    <td className="py-3 pr-3">{trip.assignedDriver?.fullName || "—"}</td>
                    <td className="py-3 pr-3">{trip.assignedVehicle?.displayName || trip.assignedVehicle?.truckNumber || "—"}</td>
                    <td className="py-3 pr-3">{formatOrderRoute(trip.order)}</td>
                    <td className="py-3 pr-3">{ttn ? ttn.fileName : "—"}</td>
                    <td className="py-3 pr-3">{isImport ? (emptyTtn ? emptyTtn.fileName : "—") : "—"}</td>
                    <td className="py-3">
                      <Badge
                        status={ttn?.verificationStatus || "missing"}
                        label={VERIFICATION_STATUS_LABELS[ttn?.verificationStatus || "missing"]}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!trips.length && <p className="text-muted-foreground py-8 text-center">Нет выполненных заявок</p>}
        </div>
      </Card>
    </div>
  );
}
