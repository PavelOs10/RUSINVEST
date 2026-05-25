import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect, notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { OrderDetailActions } from "@/components/features/order-actions";
import { TripTimeline } from "@/components/features/tables";
import {
  ORDER_STATUS_LABELS,
  CONTAINER_TYPE_LABELS,
  PICKUP_TYPE_LABELS,
  DOCUMENT_TYPE_LABELS,
  VERIFICATION_STATUS_LABELS,
} from "@/lib/constants";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { toOrderActionProps } from "@/lib/serialize";

export default async function DispatcherOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession(["dispatcher", "admin"]);
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      shipperCompany: true,
      createdBy: { select: { fullName: true } },
      trips: {
        include: {
          carrierCompany: true,
          assignedDriver: true,
          assignedVehicle: true,
          events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
          documents: true,
        },
      },
    },
  });

  if (!order) notFound();

  const companies = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] }, status: "active" },
  });

  const docs = await prisma.document.findMany({
    where: { OR: [{ entityType: "order", entityId: id }, { tripId: { in: order.trips.map((t) => t.id) } }] },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{order.orderNumber}</h1>
          <p className="text-muted-foreground">{order.shipperCompany.companyName}</p>
        </div>
        <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>

      <OrderDetailActions order={toOrderActionProps(order)} carriers={companies} role="dispatcher" />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Маршрут">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted-foreground">Погрузка</dt><dd className="font-medium">{order.pickupCity}, {order.pickupAddress}</dd></div>
            <div><dt className="text-muted-foreground">Выгрузка</dt><dd className="font-medium">{order.dropoffCity}, {order.dropoffAddress}</dd></div>
            <div><dt className="text-muted-foreground">Контейнер</dt><dd>{CONTAINER_TYPE_LABELS[order.containerType]} × {order.containerCount}</dd></div>
            <div><dt className="text-muted-foreground">Тип подачи</dt><dd>{PICKUP_TYPE_LABELS[order.pickupType]}</dd></div>
            <div><dt className="text-muted-foreground">Дата готовности</dt><dd>{formatDate(order.readyDate)}</dd></div>
            <div><dt className="text-muted-foreground">Ставка</dt><dd className="text-brand font-semibold">{formatCurrency(Number(order.ratePrice))}</dd></div>
            {order.specialRequirements && (
              <div><dt className="text-muted-foreground">Особые условия</dt><dd>{order.specialRequirements}</dd></div>
            )}
          </dl>
        </Card>

        <Card title="Рейсы">
          {order.trips.length === 0 ? (
            <p className="text-sm text-muted-foreground">Рейсы не созданы</p>
          ) : (
            order.trips.map((trip) => (
              <div key={trip.id} className="mb-4 pb-4 border-b border-border last:border-0">
                <p className="font-medium">{trip.startCity} → {trip.endCity}</p>
                <p className="text-sm text-muted-foreground">{trip.carrierCompany?.companyName || "Не назначен"}</p>
                {trip.events.length > 0 && <div className="mt-3"><TripTimeline events={trip.events} /></div>}
              </div>
            ))
          )}
        </Card>
      </div>

      <Card title="Документы">
        {docs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Документов нет</p>
        ) : (
          <div className="space-y-2">
            {docs.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{DOCUMENT_TYPE_LABELS[d.documentType]}</p>
                  <p className="text-muted-foreground">{d.fileName}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={d.verificationStatus} label={VERIFICATION_STATUS_LABELS[d.verificationStatus]} />
                  <a href={`/api/documents/${d.id}`} className="text-brand hover:underline">Скачать</a>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
