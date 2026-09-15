import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { TripTimeline } from "@/components/features/tables";
import { DocumentUpload, DocumentListItem } from "@/components/features/document-upload";
import { PaymentHistoryPanel } from "@/components/features/payment-history-panel";
import { OrderMapCard } from "@/components/features/order-map-card";
import { lastKnownPosition, lastGeoPoint } from "@/lib/trip-geo";
import { TripProblemPanel } from "@/components/features/trip-problem-panel";
import { RouteChangePanel } from "@/components/features/route-change-panel";
import { ManualPositionForm } from "@/components/features/manual-position-form";
import {
  TRIP_STATUS_LABELS,
  BACKHAUL_STATUS_LABELS,
} from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { serializeForClient, toTripActionProps } from "@/lib/serialize";

export default async function TripDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession();
  const { id } = await params;

  const trip = await prisma.trip.findUnique({
    where: { id },
    include: {
      order: { include: { shipperCompany: true, routePoints: { orderBy: { sortOrder: "asc" } } } },
      carrierCompany: true,
      assignedDriver: true,
      assignedVehicle: true,
      dispatcher: { select: { fullName: true } },
      events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
      documents: { include: { uploadedBy: { select: { fullName: true } } } },
      financeRecord: {
        include: { payments: { orderBy: { paidAt: "desc" }, include: { createdBy: { select: { fullName: true } } } } },
      },
      backhaulBase: { include: { candidateOrder: true }, orderBy: { score: "desc" } },
    },
  });

  if (!trip) notFound();

  const fleet = trip.carrierCompanyId
    ? await prisma.vehicle.findMany({
        where: { companyId: trip.carrierCompanyId },
        include: { driver: true },
      })
    : [];

  const drivers = trip.carrierCompanyId
    ? await prisma.driver.findMany({ where: { companyId: trip.carrierCompanyId } })
    : [];

  const position = lastKnownPosition(trip.events);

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
        <div className="rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-sm text-red-300">
          ⚠ {trip.issueComment || "По рейсу есть открытая операционная проблема"}{" "}
          <a href={`/dispatcher/problems?tripId=${trip.id}`} className="underline">
            открыть
          </a>
        </div>
      )}

      <TripDetailActions
        trip={toTripActionProps(trip)}
        vehicles={fleet}
        drivers={drivers}
        role="dispatcher"
        canOverride={Boolean(session.canOverrideTripResources)}
      />

      <OrderMapCard order={trip.order} extraPoints={position ? [position.point] : lastGeoPoint(trip.events)} />
      {position && <p className="text-xs text-muted-foreground -mt-4">{position.label}</p>}

      <ManualPositionForm tripId={trip.id} />
      <TripProblemPanel tripId={trip.id} />
      {trip.order.orderSource !== "carrier_own" && (
        <RouteChangePanel
          tripId={trip.id}
          canPropose
          canReview
          currentPoints={trip.order.routePoints || []}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Детали">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted-foreground">Перевозчик</dt><dd>{trip.carrierCompany?.companyName || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Водитель</dt><dd>{trip.assignedDriver?.fullName || "—"}</dd></div>
            <div><dt className="text-muted-foreground">ТС</dt><dd>{trip.assignedVehicle?.truckNumber || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Диспетчер</dt><dd>{trip.dispatcher?.fullName || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Ставка</dt><dd className="text-brand font-semibold">{formatCurrency(Number(trip.revenue || trip.order.ratePrice))}</dd></div>
            {trip.financeRecord && (
              <div><dt className="text-muted-foreground">Маржа</dt><dd>{formatCurrency(Number(trip.financeRecord.marginFact))}</dd></div>
            )}
          </dl>
        </Card>

        <Card title="Таймлайн">
          <TripTimeline events={trip.events} />
        </Card>
      </div>

      {trip.financeRecord && (
        <PaymentHistoryPanel
          tripId={trip.id}
          rateAmount={Number(trip.revenue || trip.order.ratePrice)}
          paymentStatus={trip.financeRecord.paymentStatus}
          payments={serializeForClient(trip.financeRecord.payments || [])}
          canManage={session!.role === "admin" || session!.role === "dispatcher"}
        />
      )}

      <Card title="Документы">
        <DocumentUpload entityType="trip" entityId={trip.id} tripId={trip.id} />
        <div className="mt-4 space-y-2">
          {trip.documents.map((d) => (
            <DocumentListItem key={d.id} doc={serializeForClient(d)} canReview canDelete />
          ))}
        </div>
      </Card>

      {trip.backhaulBase.length > 0 && (
        <Card title="Предложения обратного груза">
          <div className="space-y-3">
            {trip.backhaulBase.map((b) => (
              <div key={b.id} className="rounded-xl bg-surface px-4 py-3 text-sm">
                <div className="flex justify-between">
                  <p className="font-medium">{b.suggestedPickupCity} → {b.suggestedDropoffCity}</p>
                  <Badge status={b.status} label={BACKHAUL_STATUS_LABELS[b.status]} />
                </div>
                <p className="text-muted-foreground mt-1">{b.recommendationReason}</p>
                <p className="text-brand mt-1">Скор: {b.score} | Маржа: {formatCurrency(Number(b.estimatedMargin))}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
