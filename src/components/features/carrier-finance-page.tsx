"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Badge, LoadingSpinner, Input, Button } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { TooltipCell } from "@/components/ui/tooltip";
import { ResizableTh } from "@/components/ui/resizable-th";
import { PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { formatOrderRoute, formatVehiclePlate, formatTrailerPlate } from "@/lib/order-options";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";

const TABLE_ID = "carrier-finance";

export function CarrierFinancePage() {
  const router = useRouter();
  const [records, setRecords] = useState<Array<{
    id: string;
    revenueAmount: unknown;
    paymentStatus: string;
    trip?: {
      id: string;
      order: {
        id: string;
        orderNumber: string;
        orderSource?: string | null;
        pickupCity: string;
        dropoffCity: string;
        portCode?: string | null;
        customsRegime?: string | null;
        customsAddress?: string | null;
        orderDirection?: string | null;
      };
      assignedDriver?: { fullName: string } | null;
      assignedVehicle?: {
        displayName?: string | null;
        truckNumber?: string;
        makeModel?: string | null;
        assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
      } | null;
    };
  }> | null>(null);
  const [receivable, setReceivable] = useState(0);
  const [search, setSearch] = useState("");
  const cols = useResizableColumns(TABLE_ID, {
    orderNumber: 12, driver: 14, vehicle: 12, trailer: 12, route: 22, amount: 12, status: 14,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);

  useEffect(() => {
    fetch("/api/finance")
      .then((r) => r.json())
      .then((d) => {
        setRecords(d.financeRecords || []);
        setReceivable(d.summary?.carrierReceivable ?? 0);
      });
  }, []);

  const filtered = useMemo(() => {
    if (!records) return [];
    const q = search.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) => {
      const order = r.trip?.order;
      const route = order ? formatOrderRoute(order) : "";
      return [
        order?.orderNumber,
        order?.pickupCity,
        order?.dropoffCity,
        route,
        r.trip?.assignedDriver?.fullName,
        r.trip?.assignedVehicle?.truckNumber,
        r.trip?.assignedVehicle?.displayName,
        r.trip?.assignedVehicle?.makeModel,
        formatVehiclePlate(r.trip?.assignedVehicle),
        formatTrailerPlate(r.trip?.assignedVehicle),
        PAYMENT_STATUS_LABELS[r.paymentStatus],
        String(Number(r.revenueAmount)),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [records, search]);

  if (!records) return <LoadingSpinner />;

  const w = cols.widths;
  const th = "pb-3 pr-3 text-muted-foreground text-left";
  const td = "py-3 pr-3 align-top max-w-0";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Взаиморасчёты</h1>

      <Card>
        <p className="text-sm text-muted-foreground">Общая задолженность перед вами</p>
        <p className="text-3xl font-bold text-red-500 mt-1">{formatCurrency(receivable)}</p>
        <p className="text-xs text-muted-foreground mt-2">Сумма по строкам со статусом «Ожидает оплаты»</p>
      </Card>

      <TableCard tableId={TABLE_ID} title="Выполненные заявки" defaultFontSize={12}>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input
            placeholder="Поиск по № заявки, маршруту, водителю, ТС, сумме, статусу..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />
          <Button variant="secondary" onClick={() => setSearch("")}>Сбросить</Button>
        </div>
        <div className="overflow-x-auto">
          <table
            data-table-id={TABLE_ID}
            className="w-full table-fixed min-w-[920px]"
            style={{ fontSize: `${fontSizePx}px` }}
          >
            <colgroup>
              {Object.entries(w).map(([k, pct]) => (
                <col key={k} style={{ width: `${pct}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-border text-left">
                <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>Номер заявки</ResizableTh>
                <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
                <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>ТС</ResizableTh>
                <ResizableTh colKey="trailer" width={w.trailer} onResizeStart={cols.startResize} className={th}>Прицеп</ResizableTh>
                <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
                <ResizableTh colKey="amount" width={w.amount} onResizeStart={cols.startResize} className={th}>Сумма</ResizableTh>
                <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус оплаты</ResizableTh>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => {
                const route = r.trip?.order ? formatOrderRoute(r.trip.order) : "—";
                const vehicleCell = formatVehiclePlate(r.trip?.assignedVehicle);
                const trailerCell = formatTrailerPlate(r.trip?.assignedVehicle);
                const tripHref = r.trip?.id
                  ? `/carrier/trips/${r.trip.id}${r.trip.order.orderSource === "carrier_own" ? "?journal=own" : ""}`
                  : null;
                return (
                  <tr
                    key={r.id}
                    className={`border-b border-border/50 align-top transition-colors ${
                      tripHref ? "hover:bg-surface-hover/70 cursor-pointer" : ""
                    }`}
                    onClick={() => tripHref && router.push(tripHref)}
                  >
                    <td className={`${td} font-medium text-brand`}>
                      <TooltipCell title={r.trip?.order.orderNumber}>
                        {r.trip?.order.orderNumber || "—"}
                      </TooltipCell>
                    </td>
                    <td className={td}>
                      <TooltipCell title={r.trip?.assignedDriver?.fullName}>{r.trip?.assignedDriver?.fullName || "—"}</TooltipCell>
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
                    <td className={`${td} whitespace-nowrap`}>{formatCurrency(Number(r.revenueAmount))}</td>
                    <td className={td}>
                      <Badge status={r.paymentStatus} label={PAYMENT_STATUS_LABELS[r.paymentStatus] || r.paymentStatus} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!filtered.length && <p className="text-muted-foreground py-8 text-center">Нет завершённых заявок</p>}
        </div>
      </TableCard>
    </div>
  );
}
