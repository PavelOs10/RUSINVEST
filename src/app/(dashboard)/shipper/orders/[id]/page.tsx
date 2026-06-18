import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound, redirect } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripTimeline } from "@/components/features/tables";
import { DocumentListItem } from "@/components/features/document-upload";
import { ORDER_STATUS_LABELS, TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import {
  getContainerLabel,
  getCustomsLabel,
  formatOrderRoute,
  getOrderDistanceKm,
  formatRatePerKm,
  formatPickupDateRange,
  estimateTotalWeight,
  formatCargoWeightDisplay,
  getPortLabel,
  formatAdrClasses,
  getCarryModeLabel,
} from "@/lib/order-options";

export default async function ShipperOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["shipper", "shipping_line"]);
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      trips: {
        include: {
          carrierCompany: { select: { companyName: true } },
          assignedDriver: { select: { fullName: true, phone: true } },
          assignedVehicle: {
            select: {
              truckNumber: true,
              displayName: true,
              assignedTrailer: { select: { truckNumber: true, displayName: true } },
            },
          },
          events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
          documents: { include: { uploadedBy: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: "desc" },
      },
    },
  });

  if (!order) notFound();
  if (session!.role === "shipper" && order.shipperCompanyId !== session!.companyId) notFound();
  if (session!.role === "shipping_line") {
    const company = await prisma.company.findUnique({
      where: { id: session!.companyId },
      select: { shippingLineName: true },
    });
    if (company?.shippingLineName && order.shippingLine !== company.shippingLineName) notFound();
  }

  const trip = order.trips[0];
  const acceptEvent = trip?.events.find((e) => e.eventType === "accepted");
  const totalWeight = order.totalWeightEstimate ?? estimateTotalWeight(order.cargoWeight, order.containerTypeDetailed);
  const weightDisplay = formatCargoWeightDisplay(order);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{order.orderNumber}</h1>
        <p className="text-muted-foreground mt-1">{formatOrderRoute(order)}</p>
        <div className="flex flex-wrap gap-2 mt-2">
          <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
          <span className="text-sm text-muted-foreground">
            {getContainerLabel(order.containerTypeDetailed)}
            {totalWeight ? ` · ${totalWeight.toLocaleString("ru-RU")} кг` : ""}
            {order.customsRegime ? ` · ${getCustomsLabel(order.customsRegime)}` : ""}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Параметры на перевозку">
          <dl className="space-y-3 text-sm">
            {order.orderDirection === "import_route" && (
              <>
                <div><dt className="text-muted-foreground">Порт погрузки</dt><dd>{getPortLabel(order.portCode) || "—"}</dd></div>
                <div><dt className="text-muted-foreground">Город и адрес погрузки</dt><dd>{order.pickupCity}, {order.pickupAddress}</dd></div>
              </>
            )}
            {order.orderDirection === "export_backhaul" && (
              <>
                <div><dt className="text-muted-foreground">Город и адрес погрузки</dt><dd>{order.pickupCity}, {order.pickupAddress}</dd></div>
                {order.pickupContact && <div><dt className="text-muted-foreground">Контакт на погрузке</dt><dd>{order.pickupContact}</dd></div>}
              </>
            )}
            <div><dt className="text-muted-foreground">Город и адрес выгрузки</dt><dd>{order.dropoffCity}, {order.dropoffAddress}{order.dropoffContact ? ` (${order.dropoffContact})` : ""}</dd></div>
            {order.orderDirection === "export_backhaul" && (
              <div><dt className="text-muted-foreground">Порт выгрузки</dt><dd>{getPortLabel(order.portCode) || "—"}</dd></div>
            )}
            <div><dt className="text-muted-foreground">Тип контейнера / вес</dt><dd>{getContainerLabel(order.containerTypeDetailed)} · {weightDisplay.cargo}{weightDisplay.tare ? ` (${weightDisplay.tare})` : ""}</dd></div>
            {order.packaging && <div><dt className="text-muted-foreground">Упаковка</dt><dd>{order.packaging}</dd></div>}
            <div><dt className="text-muted-foreground">Даты погрузки</dt><dd>{formatPickupDateRange(order.readyDate, order.pickupTimeWindowTo)}</dd></div>
            <div><dt className="text-muted-foreground">Дата и время доставки</dt><dd>{order.deliveryDate ? `${formatDate(order.deliveryDate)}${order.deliveryTime ? ` ${order.deliveryTime}` : ""}` : "—"}</dd></div>
            {order.adrClasses?.length ? (
              <div><dt className="text-muted-foreground">ADR</dt><dd>{formatAdrClasses(order.adrClasses)}</dd></div>
            ) : null}
            {order.containerCarryMode && (
              <div><dt className="text-muted-foreground">Способ перевозки 20'</dt><dd>{getCarryModeLabel(order.containerCarryMode)}</dd></div>
            )}
            <div><dt className="text-muted-foreground">Ставка за перевозку</dt><dd className="text-brand font-semibold">{formatCurrency(Number(order.ratePrice))} ({formatRatePerKm(Number(order.ratePrice), getOrderDistanceKm(order))})</dd></div>
            {order.specialRequirements && (
              <div><dt className="text-muted-foreground">Особые условия</dt><dd>{order.specialRequirements}</dd></div>
            )}
            <div><dt className="text-muted-foreground">Морская линия</dt><dd>{order.shippingLine || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Таможня</dt><dd>{getCustomsLabel(order.customsRegime)}</dd></div>
          </dl>
        </Card>

        <Card title="Исполнители">
          {trip ? (
            <dl className="space-y-3 text-sm">
              <div><dt className="text-muted-foreground">Перевозчик</dt><dd>{trip.carrierCompany?.companyName || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Водитель</dt><dd>{trip.assignedDriver?.fullName || "—"} {trip.assignedDriver?.phone && `(${trip.assignedDriver.phone})`}</dd></div>
              <div><dt className="text-muted-foreground">Автомобиль / прицеп</dt><dd>
                {trip.assignedVehicle?.displayName || trip.assignedVehicle?.truckNumber || "—"}
                {trip.assignedVehicle?.assignedTrailer
                  ? ` / ${trip.assignedVehicle.assignedTrailer.displayName || trip.assignedVehicle.assignedTrailer.truckNumber}`
                  : ""}
              </dd></div>
              <div><dt className="text-muted-foreground">Дата принятия</dt><dd>{acceptEvent ? formatDateTime(acceptEvent.eventTime) : "—"}</dd></div>
              <div><dt className="text-muted-foreground">Принял заявку</dt><dd>{acceptEvent?.createdBy.fullName || "—"}</dd></div>
              <div><dt className="text-muted-foreground">Статус рейса</dt><dd><Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} /></dd></div>
              <TripTimeline events={trip.events} />
            </dl>
          ) : (
            <p className="text-muted-foreground text-sm">Перевозчик ещё не назначен — заявка на площадке</p>
          )}
        </Card>
      </div>

      <Card title="Документы">
        <div className="space-y-2">
          {order.trips.flatMap((t) => t.documents).map((d) => (
            <DocumentListItem key={d.id} doc={d} />
          ))}
          {!order.trips.some((t) => t.documents.length) && (
            <p className="text-muted-foreground text-sm">Документы появятся после начала рейса</p>
          )}
        </div>
      </Card>
    </div>
  );
}
