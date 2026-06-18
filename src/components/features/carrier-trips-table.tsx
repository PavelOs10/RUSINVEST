"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui";
import { TooltipCell } from "@/components/ui/tooltip";
import { Pagination, paginate } from "@/components/ui/pagination";
import { TRIP_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { formatOrderRoute, formatPickupDateRange, formatVehiclePlate, formatTrailerPlate } from "@/lib/order-options";
import type { CarrierTripJournalId } from "@/lib/order-options";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";

const PAGE_SIZE = 20;
const TABLE_ID = "carrier-trips";

export type CarrierTripRow = {
  id: string;
  status: string;
  order: {
    orderNumber: string;
    orderSource?: string | null;
    externalCustomerName?: string | null;
    readyDate: string | Date;
    pickupTimeWindowTo?: string | Date | null;
    pickupCity: string;
    dropoffCity: string;
    portCode?: string | null;
    customsRegime?: string | null;
    customsAddress?: string | null;
    orderDirection?: string | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: {
    truckNumber: string;
    displayName?: string | null;
    makeModel?: string | null;
    assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
  } | null;
  dispatcher?: { fullName: string } | null;
  financeRecord?: { paymentStatus: string } | null;
  invoices: Array<{ amount: unknown; paidAmount: unknown; status: string }>;
};

export function CarrierTripsTable({
  trips,
  journal = "platform",
}: {
  trips: CarrierTripRow[];
  journal?: CarrierTripJournalId;
}) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const cols = useResizableColumns(TABLE_ID, {
    status: 10,
    pickup: 10,
    orderNumber: 10,
    driver: 12,
    vehicle: 10,
    trailer: 10,
    route: 18,
    manager: 10,
    debt: 10,
    payment: 10,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);

  const { slice, totalPages, safePage } = useMemo(
    () => paginate(trips, page, PAGE_SIZE),
    [trips, page]
  );

  if (!trips.length) {
    return (
      <p className="text-muted-foreground py-8 text-center">
        {journal === "own" ? "Пока нет собственных заявок" : "Пока нет принятых заявок"}
      </p>
    );
  }

  const w = cols.widths;
  const th = "pb-3 pr-3 font-medium text-muted-foreground";
  const td = "py-3 pr-3 align-top max-w-0";

  return (
    <div className="overflow-x-auto">
      <table
        data-table-id={TABLE_ID}
        className="w-full table-fixed min-w-[1000px]"
        style={{ fontSize: `${fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(w).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
            <ResizableTh colKey="pickup" width={w.pickup} onResizeStart={cols.startResize} className={th}>Погрузка</ResizableTh>
            <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>
              {journal === "own" ? "Заказчик / №" : "Организация №"}
            </ResizableTh>
            <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
            <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>ТС</ResizableTh>
            <ResizableTh colKey="trailer" width={w.trailer} onResizeStart={cols.startResize} className={th}>Прицеп</ResizableTh>
            <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
            <ResizableTh colKey="manager" width={w.manager} onResizeStart={cols.startResize} className={th}>
              {journal === "own" ? "—" : "Менеджер"}
            </ResizableTh>
            <ResizableTh colKey="debt" width={w.debt} onResizeStart={cols.startResize} className={th}>Долг заказчика</ResizableTh>
            <ResizableTh colKey="payment" width={w.payment} onResizeStart={cols.startResize} className={th}>Статус оплаты</ResizableTh>
          </tr>
        </thead>
        <tbody>
          {slice.map((trip) => {
            const debt = trip.invoices.reduce(
              (sum, inv) => sum + Number(inv.amount) - Number(inv.paidAmount),
              0
            );
            const paymentStatus = trip.financeRecord?.paymentStatus || trip.invoices[0]?.status || "pending";
            const route = formatOrderRoute(trip.order);
            const vehicleCell = formatVehiclePlate(trip.assignedVehicle);
            const trailerCell = formatTrailerPlate(trip.assignedVehicle);

            return (
              <tr
                key={trip.id}
                className="border-b border-border/50 hover:bg-surface-hover/70 align-top cursor-pointer transition-colors"
                onClick={() =>
                  router.push(`/carrier/trips/${trip.id}${journal === "own" ? "?journal=own" : ""}`)
                }
              >
                <td className={td}>
                  <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  {formatPickupDateRange(trip.order.readyDate, trip.order.pickupTimeWindowTo)}
                </td>
                <td className={`${td} text-brand font-medium`}>
                  <TooltipCell
                    title={
                      journal === "own"
                        ? `${trip.order.externalCustomerName || "—"} · ${trip.order.orderNumber}`
                        : trip.order.orderNumber
                    }
                  >
                    {journal === "own"
                      ? `${trip.order.externalCustomerName || "—"} · ${trip.order.orderNumber}`
                      : trip.order.orderNumber}
                  </TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={trip.assignedDriver?.fullName}>{trip.assignedDriver?.fullName || "—"}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={vehicleCell}>{vehicleCell}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={trailerCell}>{trailerCell}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={route}>{route}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={journal === "own" ? undefined : trip.dispatcher?.fullName}>
                    {journal === "own" ? "—" : trip.dispatcher?.fullName || "—"}
                  </TooltipCell>
                </td>
                <td className={`${td} whitespace-nowrap`}>{debt > 0 ? formatCurrency(debt) : "—"}</td>
                <td className={td}>
                  <Badge status={paymentStatus} label={PAYMENT_STATUS_LABELS[paymentStatus] || paymentStatus} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={trips.length} />
    </div>
  );
}
