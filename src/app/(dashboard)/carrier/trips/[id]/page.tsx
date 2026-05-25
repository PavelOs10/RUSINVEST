import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { TripTimeline } from "@/components/features/tables";
import { DocumentUpload, DocumentListItem } from "@/components/features/document-upload";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { serializeForClient, toTripActionProps } from "@/lib/serialize";

export default async function CarrierTripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner"]);
  const { id } = await params;

  const trip = await prisma.trip.findUnique({
    where: { id },
    include: {
      order: true,
      carrierCompany: true,
      assignedDriver: true,
      assignedVehicle: true,
      events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
      documents: { include: { uploadedBy: { select: { fullName: true } } } },
    },
  });

  if (!trip) notFound();
  const isAvailable = !trip.carrierCompanyId && trip.order.status === "published";
  const isOwn = trip.carrierCompanyId === session!.companyId;
  if (!isAvailable && !isOwn) notFound();

  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({ where: { companyId: session!.companyId } }),
    prisma.driver.findMany({ where: { companyId: session!.companyId } }),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold">Рейс {trip.order.orderNumber}</h1>
          <p className="text-muted-foreground">{trip.startCity} → {trip.endCity}</p>
        </div>
        <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
      </div>

      <TripDetailActions trip={toTripActionProps(trip)} vehicles={vehicles} drivers={drivers} role="carrier_owner" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Детали">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-muted-foreground inline">Ставка: </dt><dd className="inline text-brand font-semibold">{formatCurrency(Number(trip.revenue || trip.order.ratePrice))}</dd></div>
            <div><dt className="text-muted-foreground inline">Погрузка: </dt><dd className="inline">{trip.order.pickupAddress}</dd></div>
            <div><dt className="text-muted-foreground inline">Выгрузка: </dt><dd className="inline">{trip.order.dropoffAddress}</dd></div>
          </dl>
        </Card>
        <Card title="Таймлайн"><TripTimeline events={trip.events} /></Card>
      </div>

      {isOwn && (
        <Card title="Документы">
          <DocumentUpload entityType="trip" entityId={trip.id} tripId={trip.id} />
          <div className="mt-4 space-y-2">
            {trip.documents.map((d) => <DocumentListItem key={d.id} doc={serializeForClient(d)} />)}
          </div>
        </Card>
      )}
    </div>
  );
}
