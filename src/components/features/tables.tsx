import { Badge } from "@/components/ui";
import { ORDER_STATUS_LABELS, TRIP_STATUS_LABELS, TRIP_EVENT_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import Link from "next/link";

export function OrdersTable({
  orders,
  basePath,
  showShipper = false,
}: {
  orders: Array<{
    id: string;
    orderNumber: string;
    pickupCity: string;
    dropoffCity: string;
    containerType: string;
    ratePrice: unknown;
    status: string;
    readyDate: Date | string;
    shipperCompany?: { companyName: string };
  }>;
  basePath: string;
  showShipper?: boolean;
}) {
  if (!orders.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Заявок не найдено</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="pb-3 pr-4 font-medium">№</th>
            <th className="pb-3 pr-4 font-medium">Маршрут</th>
            <th className="pb-3 pr-4 font-medium">Контейнер</th>
            <th className="pb-3 pr-4 font-medium">Дата</th>
            <th className="pb-3 pr-4 font-medium">Ставка</th>
            {showShipper && <th className="pb-3 pr-4 font-medium">Заказчик</th>}
            <th className="pb-3 font-medium">Статус</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} className="border-b border-border/50 hover:bg-surface-hover/50 transition-colors">
              <td className="py-3 pr-4">
                <Link href={`${basePath}/orders/${order.id}`} className="text-brand hover:underline font-medium">
                  {order.orderNumber}
                </Link>
              </td>
              <td className="py-3 pr-4">
                {order.pickupCity} → {order.dropoffCity}
              </td>
              <td className="py-3 pr-4">{order.containerType.replace("ft", "")} ft</td>
              <td className="py-3 pr-4">{formatDate(order.readyDate)}</td>
              <td className="py-3 pr-4">{formatCurrency(Number(order.ratePrice))}</td>
              {showShipper && (
                <td className="py-3 pr-4">{order.shipperCompany?.companyName || "—"}</td>
              )}
              <td className="py-3">
                <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status] || order.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TripsTable({
  trips,
  basePath,
}: {
  trips: Array<{
    id: string;
    startCity: string;
    endCity: string;
    status: string;
    issueFlag: boolean;
    order: { orderNumber: string; ratePrice: unknown };
    carrierCompany?: { companyName: string } | null;
    assignedDriver?: { fullName: string } | null;
    assignedVehicle?: { truckNumber: string } | null;
    plannedDepartureAt?: Date | string | null;
  }>;
  basePath: string;
}) {
  if (!trips.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Рейсов не найдено</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="pb-3 pr-4 font-medium">Заявка</th>
            <th className="pb-3 pr-4 font-medium">Маршрут</th>
            <th className="pb-3 pr-4 font-medium">Перевозчик</th>
            <th className="pb-3 pr-4 font-medium">Водитель / ТС</th>
            <th className="pb-3 pr-4 font-medium">Выезд</th>
            <th className="pb-3 font-medium">Статус</th>
          </tr>
        </thead>
        <tbody>
          {trips.map((trip) => (
            <tr key={trip.id} className="border-b border-border/50 hover:bg-surface-hover/50 transition-colors">
              <td className="py-3 pr-4">
                <Link href={`${basePath}/trips/${trip.id}`} className="text-brand hover:underline font-medium">
                  {trip.order.orderNumber}
                </Link>
                {trip.issueFlag && <span className="ml-2 text-red-400 text-xs">⚠</span>}
              </td>
              <td className="py-3 pr-4">
                {trip.startCity} → {trip.endCity}
              </td>
              <td className="py-3 pr-4">{trip.carrierCompany?.companyName || "—"}</td>
              <td className="py-3 pr-4">
                {trip.assignedDriver?.fullName || "—"}
                {trip.assignedVehicle && ` / ${trip.assignedVehicle.truckNumber}`}
              </td>
              <td className="py-3 pr-4">{formatDateTime(trip.plannedDepartureAt)}</td>
              <td className="py-3">
                <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function TripTimeline({
  events,
}: {
  events: Array<{
    id: string;
    eventType: string;
    eventTime: Date | string;
    comment?: string | null;
    createdBy?: { fullName: string };
  }>;
}) {
  if (!events.length) {
    return <p className="text-sm text-muted-foreground">Событий пока нет</p>;
  }

  return (
    <div className="space-y-4">
      {events.map((event, i) => (
        <div key={event.id} className="flex gap-4">
          <div className="flex flex-col items-center">
            <div className="h-3 w-3 rounded-full bg-brand ring-4 ring-brand/20" />
            {i < events.length - 1 && <div className="w-0.5 flex-1 bg-border mt-1" />}
          </div>
          <div className="pb-4">
            <p className="text-sm font-medium text-foreground">
              {TRIP_EVENT_LABELS[event.eventType] || event.eventType}
            </p>
            <p className="text-xs text-muted-foreground">{formatDateTime(event.eventTime)}</p>
            {event.comment && <p className="text-xs text-muted-foreground mt-1">{event.comment}</p>}
            {event.createdBy && (
              <p className="text-xs text-muted-foreground">{event.createdBy.fullName}</p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
