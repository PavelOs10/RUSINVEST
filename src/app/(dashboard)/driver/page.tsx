import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Phone } from "lucide-react";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { DriverWorkflowPanel } from "@/components/features/driver-workflow-panel";
import { TripTimeline } from "@/components/features/tables";
import { DriverTripDocuments } from "@/components/features/driver-trip-documents";
import { OrderMapCard } from "@/components/features/order-map-card";
import { DriverLocationShare } from "@/components/features/driver-location-share";
import { DriverInspectionBanner } from "@/components/features/driver-inspection-banner";
import { DriverReportProblem } from "@/components/features/driver-report-problem";
import { TripPortPassBanner } from "@/components/features/trip-port-pass-banner";
import { YandexNavigateButton } from "@/components/features/yandex-navigate-button";
import { lastGeoPoint } from "@/lib/trip-geo";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { ROUTE_POINT_TYPE_OPTIONS } from "@/lib/carrier-own-order-options";
import { toTripActionProps, serializeForClient } from "@/lib/serialize";
import { normalizePhone } from "@/lib/formatters";
import { geocode } from "@/lib/yandex";
import { TripProblemPanel } from "@/components/features/trip-problem-panel";

// Статусы до погрузки — актуален контакт и точка на погрузке; начиная с "loaded"
// водитель едет на выгрузку, и актуальным становится контакт получателя.
const PICKUP_LEG_STATUSES = ["assigned", "accepted", "en_route", "at_pickup"];

function parseCoords(coords?: string | null): [number, number] | null {
  if (!coords) return null;
  const [a, b] = coords.split(",");
  const lat = Number(a);
  const lng = Number(b);
  return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
}

export default async function DriverPage() {
  const session = await requireSession(["driver_light"]);
  if (!session) redirect("/login");

  const driver = await prisma.driver.findFirst({
    where: { phone: session.phone, companyId: session.companyId },
  });

  const trip = await prisma.trip.findFirst({
    where: {
      assignedDriverId: driver?.id,
      OR: [
        { status: { notIn: ["completed"] } },
        { documents: { some: { verificationStatus: { in: ["rejected", "replacement_required"] } } } },
      ],
    },
    include: {
      order: { include: { routePoints: { orderBy: { sortOrder: "asc" } } } },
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
        <DriverInspectionBanner />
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

  // Актуальное «плечо» рейса — определяет, чей контакт и какая точка важны
  // водителю прямо сейчас (на погрузку или уже на выгрузку).
  const onPickupLeg = PICKUP_LEG_STATUSES.includes(trip.status);
  const legAddress = onPickupLeg
    ? [trip.order.pickupCity, trip.order.pickupAddress].filter(Boolean).join(", ")
    : [trip.order.dropoffCity, trip.order.dropoffAddress].filter(Boolean).join(", ");
  const legContactRaw = onPickupLeg ? trip.order.pickupContact : trip.order.dropoffContact;
  const legContactPhone = legContactRaw ? normalizePhone(legContactRaw) : "";
  const legContactName = !onPickupLeg ? trip.order.dropoffContactName : null;

  let legCoords = parseCoords(onPickupLeg ? trip.order.pickupCoordinates : trip.order.dropoffCoordinates);
  if (!legCoords && legAddress) {
    const g = await geocode(legAddress);
    if (g) legCoords = [g.lat, g.lng];
  }

  const showQuickActions = trip.status !== "completed" && (legContactPhone || legCoords);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Рейс {trip.order.orderNumber}</h1>
          <p className="text-muted-foreground">{trip.startCity} → {trip.endCity}</p>
        </div>
        <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
      </div>

      <DriverInspectionBanner />
      <TripPortPassBanner tripId={trip.id} hrefBase="/driver/port-pass" />

      {trip.issueFlag && (
        <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
          {trip.issueComment || "Рейс помечен как проблемный"}
        </div>
      )}

      <DriverWorkflowPanel currentStatus={trip.status} returnContainerRequired={trip.order.returnContainerRequired} />

      {showQuickActions && (
        <Card title={onPickupLeg ? "Контакт на погрузке" : "Контакт на выгрузке"}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {legContactPhone && (
              <a
                href={`tel:${legContactPhone}`}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand py-5 text-base font-medium text-white shadow-md shadow-brand/20 transition-all hover:bg-brand-light sm:py-3 sm:text-sm"
              >
                <Phone size={18} />
                Позвонить{legContactName ? `: ${legContactName}` : ""}
              </a>
            )}
            {legCoords && <YandexNavigateButton lat={legCoords[0]} lng={legCoords[1]} />}
          </div>
        </Card>
      )}

      <DriverLocationShare tripId={trip.id} />

      <DriverReportProblem
        tripId={trip.id}
        vehicleId={trip.assignedVehicleId}
        driverName={driver?.fullName}
        odometerKm={null}
      />

      <TripProblemPanel tripId={trip.id} canCreate showLinks={false} />

      <a
        href="/driver/accidents?create=1"
        className="flex items-center justify-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800 hover:bg-red-100"
      >
        Сообщить о ДТП или страховом случае
      </a>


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
            {trip.order.routePoints?.length > 0 && (
              <div className="space-y-2 pt-1">
                {trip.order.routePoints.map((point) => (
                  <div key={point.id} className="rounded-lg border border-border/70 px-3 py-2">
                    <div className="font-medium">
                      {ROUTE_POINT_TYPE_OPTIONS.find((o) => o.value === point.pointType)?.label || point.pointType}
                    </div>
                    <div className="text-muted-foreground">
                      {[point.city, point.address].filter(Boolean).join(", ") || "Адрес не указан"}
                    </div>
                    {point.notes?.trim() && (
                      <div className="mt-1 text-foreground">{point.notes}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </dl>
        </Card>

        <Card title="Ход рейса">
          <TripTimeline events={trip.events} />
        </Card>
      </div>

      <OrderMapCard order={trip.order} extraPoints={lastGeoPoint(trip.events)} />

      <Card title="Документы и фото">
        <DriverTripDocuments
          tripId={trip.id}
          orderNumber={trip.order.orderNumber}
          order={serializeForClient(trip.order)}
          documents={serializeForClient(trip.documents)}
        />
      </Card>
    </div>
  );
}
