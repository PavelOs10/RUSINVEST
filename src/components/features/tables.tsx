"use client";

import { Badge } from "@/components/ui";
import { ORDER_STATUS_LABELS, TRIP_STATUS_LABELS, TRIP_EVENT_LABELS } from "@/lib/constants";
import { ORDER_DISPATCH_PRIORITY_LABELS, ORDER_INTAKE_CHANNEL_LABELS } from "@/lib/order-intake";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { formatVehiclePlate, formatTrailerPlate } from "@/lib/order-options";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";
import Link from "next/link";

export function OrdersTable({
  orders,
  basePath,
  showShipper = false,
  tableId = "dispatcher-orders",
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
    intakeChannel?: string | null;
    dispatchPriority?: string | null;
    shipperCompany?: { companyName: string };
  }>;
  basePath: string;
  showShipper?: boolean;
  tableId?: string;
}) {
  const defaults: Record<string, number> = showShipper
    ? { orderNumber: 9, route: 18, container: 8, date: 10, rate: 10, shipper: 14, source: 12, priority: 8, status: 11 }
    : { orderNumber: 12, route: 24, container: 12, date: 14, rate: 14, status: 18 };
  const cols = useResizableColumns(tableId, defaults);
  const { fontSizePx } = useTableFontSize(tableId, 12);

  if (!orders.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Заявок не найдено</p>;
  }

  const w = cols.widths;
  const th = "pb-3 pr-4 font-medium text-muted-foreground";

  return (
    <div className="overflow-x-auto">
      <table
        data-table-id={tableId}
        className="w-full table-fixed min-w-[700px]"
        style={{ fontSize: `${fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(w).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>№</ResizableTh>
            <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
            <ResizableTh colKey="container" width={w.container} onResizeStart={cols.startResize} className={th}>Контейнер</ResizableTh>
            <ResizableTh colKey="date" width={w.date} onResizeStart={cols.startResize} className={th}>Дата</ResizableTh>
            <ResizableTh colKey="rate" width={w.rate} onResizeStart={cols.startResize} className={th}>Ставка</ResizableTh>
            {showShipper && (
              <ResizableTh colKey="shipper" width={w.shipper!} onResizeStart={cols.startResize} className={th}>Заказчик</ResizableTh>
            )}
            {showShipper && (
              <ResizableTh colKey="source" width={w.source!} onResizeStart={cols.startResize} className={th}>Источник</ResizableTh>
            )}
            {showShipper && (
              <ResizableTh colKey="priority" width={w.priority!} onResizeStart={cols.startResize} className={th}>Приоритет</ResizableTh>
            )}
            <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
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
              {showShipper && (
                <td className="py-3 pr-4">
                  {ORDER_INTAKE_CHANNEL_LABELS[(order.intakeChannel || "cabinet") as keyof typeof ORDER_INTAKE_CHANNEL_LABELS] ||
                    order.intakeChannel ||
                    "—"}
                </td>
              )}
              {showShipper && (
                <td className="py-3 pr-4">
                  {ORDER_DISPATCH_PRIORITY_LABELS[(order.dispatchPriority || "normal") as keyof typeof ORDER_DISPATCH_PRIORITY_LABELS] ||
                    order.dispatchPriority ||
                    "—"}
                </td>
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
  tableId = "dispatcher-trips",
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
    assignedVehicle?: {
      truckNumber: string;
      displayName?: string | null;
      makeModel?: string | null;
      assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null; displayName?: string | null } | null;
    } | null;
    plannedDepartureAt?: Date | string | null;
  }>;
  basePath: string;
  tableId?: string;
}) {
  const cols = useResizableColumns(tableId, {
    order: 10,
    route: 16,
    carrier: 14,
    driver: 12,
    vehicle: 10,
    trailer: 10,
    departure: 12,
    status: 12,
  });
  const { fontSizePx } = useTableFontSize(tableId, 12);

  if (!trips.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Рейсов не найдено</p>;
  }

  const w = cols.widths;
  const th = "pb-3 pr-4 font-medium text-muted-foreground";

  return (
    <div className="overflow-x-auto">
      <table
        data-table-id={tableId}
        className="w-full table-fixed min-w-[900px]"
        style={{ fontSize: `${fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(w).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="order" width={w.order} onResizeStart={cols.startResize} className={th}>Заявка</ResizableTh>
            <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
            <ResizableTh colKey="carrier" width={w.carrier} onResizeStart={cols.startResize} className={th}>Перевозчик</ResizableTh>
            <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
            <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>ТС</ResizableTh>
            <ResizableTh colKey="trailer" width={w.trailer} onResizeStart={cols.startResize} className={th}>Прицеп</ResizableTh>
            <ResizableTh colKey="departure" width={w.departure} onResizeStart={cols.startResize} className={th}>Выезд</ResizableTh>
            <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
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
              <td className="py-3 pr-4">{trip.assignedDriver?.fullName || "—"}</td>
              <td className="py-3 pr-4">{formatVehiclePlate(trip.assignedVehicle)}</td>
              <td className="py-3 pr-4">{formatTrailerPlate(trip.assignedVehicle)}</td>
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
  // Геопозиционные пинги не засоряют таймлайн — они видны только на карте.
  const timelineEvents = events.filter((e) => e.eventType !== "location_update");
  if (!timelineEvents.length) {
    return <p className="text-sm text-muted-foreground">Событий пока нет</p>;
  }

  return (
    <div className="space-y-4">
      {timelineEvents.map((event, i) => (
        <div key={event.id} className="flex gap-4">
          <div className="flex flex-col items-center">
            <div className="h-3 w-3 rounded-full bg-brand ring-4 ring-brand/20" />
            {i < timelineEvents.length - 1 && <div className="w-0.5 flex-1 bg-border mt-1" />}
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
