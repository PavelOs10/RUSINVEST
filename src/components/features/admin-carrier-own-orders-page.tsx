"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Card, Badge, LoadingSpinner, Input } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { TooltipCell } from "@/components/ui/tooltip";
import { ResizableTh } from "@/components/ui/resizable-th";
import { TRIP_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { formatOrderRoute, formatPickupDateRange, formatVehiclePlate } from "@/lib/order-options";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { Pagination, paginate } from "@/components/ui/pagination";

const TABLE_ID = "admin-carrier-own-orders";
const PAGE_SIZE = 20;

type OwnTripRow = {
  id: string;
  status: string;
  order: {
    id: string;
    orderNumber: string;
    carrierInternalNumber?: string | null;
    externalCustomerName?: string | null;
    pickupCity: string;
    dropoffCity: string;
    readyDate: string;
    ratePrice: unknown;
  };
  carrierCompany?: { companyName: string } | null;
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: { truckNumber: string; displayName?: string | null } | null;
  financeRecord?: { paymentStatus: string } | null;
};

export function AdminCarrierOwnOrdersPage() {
  const [trips, setTrips] = useState<OwnTripRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const cols = useResizableColumns(TABLE_ID, {
    carrier: 14,
    customer: 14,
    orderNumber: 10,
    route: 18,
    pickup: 10,
    driver: 12,
    vehicle: 10,
    rate: 10,
    status: 10,
    payment: 10,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);

  useEffect(() => {
    fetch("/api/carrier-own-orders?format=trips")
      .then((r) => r.json())
      .then((d) => setTrips(Array.isArray(d) ? d : d.data || []));
  }, []);

  const filtered = useMemo(() => {
    if (!trips) return [];
    const q = search.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter((trip) =>
      [
        trip.carrierCompany?.companyName,
        trip.order.externalCustomerName,
        trip.order.orderNumber,
        trip.order.carrierInternalNumber,
        trip.order.pickupCity,
        trip.order.dropoffCity,
        trip.assignedDriver?.fullName,
        trip.assignedVehicle?.truckNumber,
        trip.assignedVehicle?.displayName,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [trips, search]);

  const { slice, totalPages, safePage } = useMemo(
    () => paginate(filtered, page, PAGE_SIZE),
    [filtered, page]
  );

  if (!trips) {
    return (
      <div className="flex justify-center py-16">
        <LoadingSpinner />
      </div>
    );
  }

  const w = cols.widths;
  const th = "pb-3 pr-3 font-medium text-muted-foreground";
  const td = "py-3 pr-3 align-top max-w-0";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Заявки перевозчиков вне платформы</h1>
        <p className="text-muted-foreground">Собственные журналы перевозчиков — заявки без RUSINVEST</p>
      </div>

      <Card>
        <Input
          label="Поиск"
          placeholder="Перевозчик, заказчик, маршрут, водитель..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
      </Card>

      <TableCard tableId={TABLE_ID} title="Все заявки" defaultFontSize={12}>
        <div className="overflow-x-auto">
          <table className="w-full table-fixed min-w-[1100px]" style={{ fontSize: `${fontSizePx}px` }}>
            <colgroup>
              {Object.entries(w).map(([k, pct]) => (
                <col key={k} style={{ width: `${pct}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-border text-left">
                <ResizableTh colKey="carrier" width={w.carrier} onResizeStart={cols.startResize} className={th}>Перевозчик</ResizableTh>
                <ResizableTh colKey="customer" width={w.customer} onResizeStart={cols.startResize} className={th}>Заказчик</ResizableTh>
                <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>№</ResizableTh>
                <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
                <ResizableTh colKey="pickup" width={w.pickup} onResizeStart={cols.startResize} className={th}>Погрузка</ResizableTh>
                <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
                <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>ТС</ResizableTh>
                <ResizableTh colKey="rate" width={w.rate} onResizeStart={cols.startResize} className={th}>Ставка</ResizableTh>
                <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
                <ResizableTh colKey="payment" width={w.payment} onResizeStart={cols.startResize} className={th}>Оплата</ResizableTh>
              </tr>
            </thead>
            <tbody>
              {slice.map((trip) => {
                const paymentStatus = trip.financeRecord?.paymentStatus || "unpaid";
                const route = formatOrderRoute(trip.order);
                return (
                  <tr key={trip.id} className="border-b border-border/50 hover:bg-surface-hover/70 align-top">
                    <td className={td}>
                      <TooltipCell title={trip.carrierCompany?.companyName}>
                        {trip.carrierCompany?.companyName || "—"}
                      </TooltipCell>
                    </td>
                    <td className={td}>
                      <TooltipCell title={trip.order.externalCustomerName || undefined}>
                        {trip.order.externalCustomerName || "—"}
                      </TooltipCell>
                    </td>
                    <td className={`${td} text-brand font-medium`}>
                      <Link href={`/carrier/trips/${trip.id}?journal=own`} className="hover:underline">
                        {trip.order.carrierInternalNumber || trip.order.orderNumber}
                      </Link>
                    </td>
                    <td className={td}>
                      <TooltipCell title={route}>{route}</TooltipCell>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {formatPickupDateRange(trip.order.readyDate, null)}
                    </td>
                    <td className={td}>
                      <TooltipCell title={trip.assignedDriver?.fullName}>
                        {trip.assignedDriver?.fullName || "—"}
                      </TooltipCell>
                    </td>
                    <td className={td}>
                      <TooltipCell title={formatVehiclePlate(trip.assignedVehicle)}>
                        {formatVehiclePlate(trip.assignedVehicle)}
                      </TooltipCell>
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {formatCurrency(Number(trip.order.ratePrice))}
                    </td>
                    <td className={td}>
                      <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
                    </td>
                    <td className={td}>
                      <Badge
                        status={paymentStatus}
                        label={PAYMENT_STATUS_LABELS[paymentStatus] || paymentStatus}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!slice.length && (
            <p className="text-muted-foreground py-8 text-center">Заявок вне платформы пока нет</p>
          )}
          <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={filtered.length} />
        </div>
      </TableCard>
    </div>
  );
}
