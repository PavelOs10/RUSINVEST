import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { DriverWorkflowPanel } from "@/components/features/driver-workflow-panel";
import { TripTimeline } from "@/components/features/tables";
import { DocumentUpload, DocumentListItem } from "@/components/features/document-upload";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { toTripActionProps, serializeForClient } from "@/lib/serialize";

export default async function DriverPage() {
  const session = await requireSession(["driver_light"]);
  if (!session) redirect("/login");

  const driver = await prisma.driver.findFirst({
    where: { phone: session.phone, companyId: session.companyId },
  });

  const trip = await prisma.trip.findFirst({
    where: {
      assignedDriverId: driver?.id,
      status: { notIn: ["completed"] },
    },
    include: {
      order: true,
      events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
      documents: { include: { uploadedBy: { select: { fullName: true } } } },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!trip) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Мой рейс</h1>
          <p className="text-muted-foreground">Текущее назначение и статус перевозки</p>
        </div>
        <Card>
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <div className="mb-6 flex h-20 w-20 items-center justify-center rounded-2xl bg-brand/10">
              <svg className="h-10 w-10 text-brand/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
              </svg>
            </div>
            <h2 className="text-xl font-bold mb-2 text-foreground">Нет активного рейса</h2>
            <p className="text-muted-foreground max-w-md">
              Когда перевозчик назначит вас на рейс, он появится здесь
            </p>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Рейс {trip.order.orderNumber}</h1>
          <p className="text-muted-foreground">{trip.startCity} → {trip.endCity}</p>
        </div>
        <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
      </div>

      {trip.issueFlag && (
        <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
          {trip.issueComment || "Рейс помечен как проблемный"}
        </div>
      )}

      <DriverWorkflowPanel currentStatus={trip.status} />

      <TripDetailActions trip={toTripActionProps(trip)} vehicles={[]} drivers={[]} role="driver_light" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Маршрут">
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Погрузка</dt>
              <dd className="mt-0.5">{trip.order.pickupAddress}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Выгрузка</dt>
              <dd className="mt-0.5">{trip.order.dropoffAddress}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Ход рейса">
          <TripTimeline events={trip.events} />
        </Card>
      </div>

      <Card title="Документы и фото">
        <DocumentUpload entityType="trip" entityId={trip.id} tripId={trip.id} />
        <div className="mt-4 space-y-2">
          {trip.documents.map((d) => (
            <DocumentListItem key={d.id} doc={serializeForClient(d)} />
          ))}
        </div>
      </Card>
    </div>
  );
}
