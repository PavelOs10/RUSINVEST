"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui";
import { TooltipCell } from "@/components/ui/tooltip";
import { Pagination, paginate } from "@/components/ui/pagination";
import { ORDER_STATUS_LABELS, ORDER_STATUS_DESCRIPTIONS } from "@/lib/constants";
import {
  getContainerLabel,
  getVatLabel,
  formatRatePerKm,
  adjustRateForVat,
  getOrderDistanceKm,
  formatOrderRoute,
  getCustomsLabel,
  formatAdrClasses,
  formatCargoWeightDisplay,
  TRANSPORT_TYPE_LABEL,
  formatExecutorSearchStatus,
  getOrderExecutorStatus,
  formatVehiclePlate,
  formatTrailerPlate,
} from "@/lib/order-options";
import { formatCurrency, formatDate } from "@/lib/utils";
import { AcceptOrderButton } from "@/components/features/accept-order-button";
import { estimateCarrierProfit } from "@/lib/market-rate";
import { marginDisplay } from "@/lib/margin-display";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, Pencil, Copy } from "lucide-react";

const PAGE_SIZE = 20;

export type OrderRow = {
  id: string;
  orderNumber: string;
  pickupCity: string;
  dropoffCity: string;
  pickupPointName?: string | null;
  dropoffPointName?: string | null;
  portCode?: string | null;
  orderDirection?: string | null;
  containerType: string;
  containerTypeDetailed?: string | null;
  cargoWeight?: number | null;
  cargoWeightMin?: number | null;
  totalWeightEstimate?: number | null;
  customsRegime?: string | null;
  customsAddress?: string | null;
  shippingLine?: string | null;
  ratePrice: unknown;
  vatMode?: string | null;
  readyDate: Date | string;
  pickupTimeWindowTo?: Date | string | null;
  deliveryDate?: Date | string | null;
  status: string;
  distanceKm?: number | null;
  isDangerousCargo?: boolean;
  adrClasses?: number[];
  shipperCompany?: { companyName: string };
  trips?: Array<{
    status?: string;
    etaAt?: string | Date | null;
    loadedMiles?: number | null;
    carrierCompanyId?: string | null;
    assignedDriver?: { fullName: string } | null;
    assignedVehicle?: {
      fullName?: string;
      displayName?: string | null;
      truckNumber?: string;
      makeModel?: string | null;
      assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null; displayName?: string | null } | null;
    } | null;
  }>;
};

type SortKey =
  | "orderNumber"
  | "distance"
  | "cargoWeight"
  | "readyDate"
  | "deliveryDate"
  | "rate"
  | "ratePerKm"
  | "shippingLine";

type SortDir = "asc" | "desc";

function PickupDateCell({
  from,
  to,
}: {
  from: Date | string;
  to?: Date | string | null;
}) {
  const fromStr = formatDate(from);
  if (!to) return <span className="whitespace-nowrap">{fromStr}</span>;
  const toStr = formatDate(to);
  if (fromStr === toStr) return <span className="whitespace-nowrap">{fromStr}</span>;
  return (
    <div className="min-w-0 leading-tight">
      <div className="whitespace-nowrap">{fromStr}</div>
      <div className="whitespace-nowrap text-muted-foreground">— {toStr}</div>
    </div>
  );
}

function SortHeader({
  label,
  sortKey,
  activeKey,
  dir,
  onSort,
  className,
}: {
  label: string;
  sortKey: SortKey;
  activeKey: SortKey | null;
  dir: SortDir;
  onSort: (key: SortKey) => void;
  className?: string;
}) {
  const active = activeKey === sortKey;
  const Icon = active ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className="inline-flex items-center gap-0.5 font-medium hover:text-foreground transition-colors"
      >
        {label}
        <Icon size={12} className={active ? "text-brand" : "opacity-40"} />
      </button>
    </th>
  );
}

function compareOrders(a: OrderRow, b: OrderRow, key: SortKey, dir: SortDir, viewerVatMode?: string | null) {
  const mul = dir === "asc" ? 1 : -1;
  const kmA = getOrderDistanceKm(a) ?? 0;
  const kmB = getOrderDistanceKm(b) ?? 0;
  const rateA = Number(a.ratePrice);
  const rateB = Number(b.ratePrice);
  const displayA = viewerVatMode ? adjustRateForVat(rateA, a.vatMode, viewerVatMode) : rateA;
  const displayB = viewerVatMode ? adjustRateForVat(rateB, b.vatMode, viewerVatMode) : rateB;

  switch (key) {
    case "orderNumber":
      return mul * a.orderNumber.localeCompare(b.orderNumber, "ru");
    case "distance":
      return mul * (kmA - kmB);
    case "cargoWeight":
      return mul * ((a.cargoWeight ?? 0) - (b.cargoWeight ?? 0));
    case "readyDate":
      return mul * (new Date(a.readyDate).getTime() - new Date(b.readyDate).getTime());
    case "deliveryDate":
      return mul * (new Date(a.deliveryDate || 0).getTime() - new Date(b.deliveryDate || 0).getTime());
    case "rate":
      return mul * (displayA - displayB);
    case "ratePerKm": {
      const rpkA = kmA > 0 ? displayA / kmA : 0;
      const rpkB = kmB > 0 ? displayB / kmB : 0;
      return mul * (rpkA - rpkB);
    }
    case "shippingLine":
      return mul * (a.shippingLine || "").localeCompare(b.shippingLine || "", "ru");
    default:
      return 0;
  }
}

function activeTrip(order: OrderRow) {
  return order.trips?.find((t) => t.carrierCompanyId) || order.trips?.[0];
}

export function ExtendedOrdersTable({
  orders,
  basePath,
  hideStatus = false,
  showCarrierActions = false,
  viewerVatMode,
  variant = "marketplace",
  onRepeat,
}: {
  orders: OrderRow[];
  basePath: string;
  hideStatus?: boolean;
  showCarrierActions?: boolean;
  viewerVatMode?: string | null;
  variant?: "marketplace" | "shipper";
  onRepeat?: (orderId: string) => void;
}) {
  const router = useRouter();
  const [sortKey, setSortKey] = useState<SortKey | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [page, setPage] = useState(1);

  const shipperCols = useResizableColumns("shipper-orders", {
    orderNumber: 6,
    transport: 6,
    route: 18,
    container: 5,
    weight: 5,
    customs: 4,
    driver: 10,
    vehicle: 8,
    trailer: 8,
    delivery: 8,
    status: 9,
    actions: 5,
  });

  const marketCols = useResizableColumns("marketplace-orders", {
    orderNumber: 7,
    transport: 5,
    route: 13,
    container: 5,
    weight: 5,
    tare: 5,
    customs: 4,
    readyDate: 6,
    deliveryDate: 6,
    rate: 7,
    ratePerKm: 5,
    vat: 5,
    profit: 7,
    margin: 8,
    shippingLine: 7,
    status: 7,
  }, { storageVersion: 2 });

  const shipperFont = useTableFontSize("shipper-orders", 10);
  const marketFont = useTableFontSize("marketplace-orders", 10);

  const sortedOrders = useMemo(() => {
    if (!sortKey) return orders;
    return [...orders].sort((a, b) => compareOrders(a, b, sortKey, sortDir, viewerVatMode));
  }, [orders, sortKey, sortDir, viewerVatMode]);

  const { slice, totalPages, safePage } = useMemo(
    () => paginate(sortedOrders, page, PAGE_SIZE),
    [sortedOrders, page]
  );

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  if (!orders.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Заявок не найдено</p>;
  }

  const th = "pb-2 pr-1.5 font-medium text-muted-foreground leading-tight";
  const td = "py-2 pr-1.5 align-top leading-snug";

  if (variant === "shipper") {
    const w = shipperCols.widths;
    return (
      <div className="w-full overflow-x-auto">
        <table
          data-table-id="shipper-orders"
          className="w-full table-fixed min-w-[900px]"
          style={{ fontSize: `${shipperFont.fontSizePx}px` }}
        >
          <colgroup>
            {Object.entries(w).map(([k, pct]) => (
              <col key={k} style={{ width: `${pct}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-border text-left">
              <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={shipperCols.startResize} className={th}>
                <SortHeader label="№" sortKey="orderNumber" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
              </ResizableTh>
              <ResizableTh colKey="transport" width={w.transport} onResizeStart={shipperCols.startResize} className={th}>Тип ТС</ResizableTh>
              <ResizableTh colKey="route" width={w.route} onResizeStart={shipperCols.startResize} className={th}>Маршрут</ResizableTh>
              <ResizableTh colKey="container" width={w.container} onResizeStart={shipperCols.startResize} className={th}>Конт.</ResizableTh>
              <ResizableTh colKey="weight" width={w.weight} onResizeStart={shipperCols.startResize} className={th}>
                <SortHeader label="Вес" sortKey="cargoWeight" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
              </ResizableTh>
              <ResizableTh colKey="customs" width={w.customs} onResizeStart={shipperCols.startResize} className={th}>Там.</ResizableTh>
              <ResizableTh colKey="driver" width={w.driver} onResizeStart={shipperCols.startResize} className={th}>Водитель</ResizableTh>
              <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={shipperCols.startResize} className={th}>ТС</ResizableTh>
              <ResizableTh colKey="trailer" width={w.trailer} onResizeStart={shipperCols.startResize} className={th}>Прицеп</ResizableTh>
              <ResizableTh colKey="delivery" width={w.delivery} onResizeStart={shipperCols.startResize} className={th}>
                <SortHeader label="Дата прибытия" sortKey="deliveryDate" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
              </ResizableTh>
              <ResizableTh colKey="status" width={w.status} onResizeStart={shipperCols.startResize} className={th}>Статус</ResizableTh>
              <ResizableTh colKey="actions" width={w.actions} onResizeStart={shipperCols.startResize} className={th}>···</ResizableTh>
            </tr>
          </thead>
          <tbody>
            {slice.map((order) => {
              const trip = activeTrip(order);
              const route = formatOrderRoute(order);
              const weight = formatCargoWeightDisplay(order);
              const containerShort =
                getContainerLabel(order.containerTypeDetailed)?.split("—")[0]?.trim() ||
                order.containerType.replace("ft", "") + " ft";
              const executorStatus = getOrderExecutorStatus(order, trip);
              const searchStatus = formatExecutorSearchStatus(order, trip);
              const hasAssignee = !!(trip?.assignedDriver?.fullName || trip?.assignedVehicle);
              const driverCell = trip?.assignedDriver?.fullName || (!hasAssignee ? searchStatus : "Не назначен");
              const vehicleCell = trip?.assignedVehicle ? formatVehiclePlate(trip.assignedVehicle) : "Не назначен";
              const trailerCell = trip?.assignedVehicle ? formatTrailerPlate(trip.assignedVehicle) : "Не назначен";

              return (
                <tr
                  key={order.id}
                  className="border-b border-border/50 hover:bg-surface-hover/70 cursor-pointer transition-colors"
                  onClick={() => router.push(`${basePath}/orders/${order.id}`)}
                >
                  <td className={`${td} text-brand font-semibold`}>
                    <TooltipCell title={order.orderNumber}>{order.orderNumber}</TooltipCell>
                  </td>
                  <td className={td}>{TRANSPORT_TYPE_LABEL}</td>
                  <td className={td}>
                    <TooltipCell title={route}>{route}</TooltipCell>
                  </td>
                  <td className={td}>
                    <TooltipCell title={getContainerLabel(order.containerTypeDetailed)}>{containerShort}</TooltipCell>
                  </td>
                  <td className={td}>
                    <div className="font-medium">{weight.cargo}</div>
                    {weight.tare && <div className="text-muted-foreground">{weight.tare}</div>}
                  </td>
                  <td className={td}>{getCustomsLabel(order.customsRegime)}</td>
                  <td className={td}>
                    <TooltipCell title={driverCell}>{driverCell}</TooltipCell>
                  </td>
                  <td className={td}>
                    <TooltipCell title={vehicleCell}>{vehicleCell}</TooltipCell>
                  </td>
                  <td className={td}>
                    <TooltipCell title={trailerCell}>{trailerCell}</TooltipCell>
                  </td>
                  <td className={td}>{order.deliveryDate ? formatDate(order.deliveryDate) : trip?.etaAt ? formatDate(trip.etaAt) : "—"}</td>
                  <td className={td} title={ORDER_STATUS_DESCRIPTIONS[order.status]}>
                    <Badge
                      status={
                        trip?.status &&
                        ![
                          "assigned",
                          "completed",
                        ].includes(trip.status)
                          ? trip.status
                          : order.status
                      }
                      label={executorStatus}
                    />
                  </td>
                  <td className={td} onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        title="Просмотр"
                        className="p-1 rounded hover:bg-brand/10 text-brand"
                        onClick={() => router.push(`${basePath}/orders/${order.id}`)}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        title="Редактировать"
                        className="p-1 rounded hover:bg-brand/10 text-muted-foreground hover:text-brand"
                        onClick={() => {
                          const editable =
                            variant === "shipper" &&
                            !trip &&
                            !["assigned", "in_progress", "completed", "docs_pending", "closed"].includes(order.status);
                          router.push(
                            editable ? `${basePath}/orders/new?editId=${order.id}` : `${basePath}/orders/${order.id}`
                          );
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      {onRepeat && (
                        <button
                          type="button"
                          title="Повторить"
                          className="p-1 rounded hover:bg-brand/10 text-muted-foreground hover:text-brand"
                          onClick={() => onRepeat(order.id)}
                        >
                          <Copy size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={sortedOrders.length} />
      </div>
    );
  }

  const mw = marketCols.widths;

  return (
    <div className="w-full overflow-x-auto">
      <table
        data-table-id="marketplace-orders"
        className="w-full table-fixed min-w-[960px]"
        style={{ fontSize: `${marketFont.fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(mw).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="orderNumber" width={mw.orderNumber} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="№ / Пробег" sortKey="orderNumber" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="transport" width={mw.transport} onResizeStart={marketCols.startResize} className={th}>Тип ТС</ResizableTh>
            <ResizableTh colKey="route" width={mw.route} onResizeStart={marketCols.startResize} className={th}>Маршрут</ResizableTh>
            <ResizableTh colKey="container" width={mw.container} onResizeStart={marketCols.startResize} className={th}>Конт.</ResizableTh>
            <ResizableTh colKey="weight" width={mw.weight} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="Вес" sortKey="cargoWeight" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="tare" width={mw.tare} onResizeStart={marketCols.startResize} className={th}>Тара</ResizableTh>
            <ResizableTh colKey="customs" width={mw.customs} onResizeStart={marketCols.startResize} className={th}>Там.</ResizableTh>
            <ResizableTh colKey="readyDate" width={mw.readyDate} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="Погрузка" sortKey="readyDate" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="deliveryDate" width={mw.deliveryDate} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="Выгрузка" sortKey="deliveryDate" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="rate" width={mw.rate} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="Ставка" sortKey="rate" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="ratePerKm" width={mw.ratePerKm} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="₽/км" sortKey="ratePerKm" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            <ResizableTh colKey="vat" width={mw.vat} onResizeStart={marketCols.startResize} className={th}>НДС</ResizableTh>
            {showCarrierActions && (
              <>
                <ResizableTh colKey="profit" width={mw.profit} onResizeStart={marketCols.startResize} className={th}>Прибыль</ResizableTh>
                <ResizableTh colKey="margin" width={mw.margin} onResizeStart={marketCols.startResize} className={th}>Маржа</ResizableTh>
              </>
            )}
            <ResizableTh colKey="shippingLine" width={mw.shippingLine} onResizeStart={marketCols.startResize} className={th}>
              <SortHeader label="Линия" sortKey="shippingLine" activeKey={sortKey} dir={sortDir} onSort={toggleSort} className="!p-0" />
            </ResizableTh>
            {!hideStatus && (
              <ResizableTh colKey="status" width={mw.status} onResizeStart={marketCols.startResize} className={th}>
                {showCarrierActions ? "Действие" : "Статус"}
              </ResizableTh>
            )}
          </tr>
        </thead>
        <tbody>
          {slice.map((order) => {
            const km = getOrderDistanceKm(order);
            const rate = Number(order.ratePrice);
            const displayRate = viewerVatMode
              ? adjustRateForVat(rate, order.vatMode, viewerVatMode)
              : rate;
            const weight = formatCargoWeightDisplay(order);
            const statusHint = ORDER_STATUS_DESCRIPTIONS[order.status];
            const adrLabel = order.adrClasses?.length ? formatAdrClasses(order.adrClasses) : null;
            const containerShort =
              getContainerLabel(order.containerTypeDetailed)?.split("—")[0]?.trim() ||
              order.containerType.replace("ft", "") + " ft";
            const route = formatOrderRoute(order);
            const profit = showCarrierActions ? estimateCarrierProfit(displayRate) : 0;

            return (
              <tr
                key={order.id}
                className="border-b border-border/50 hover:bg-surface-hover/70 cursor-pointer transition-colors"
                onClick={() => router.push(`${basePath}/orders/${order.id}`)}
              >
                <td className={td}>
                  <div className="text-brand font-semibold">
                    <TooltipCell title={order.orderNumber}>{order.orderNumber}</TooltipCell>
                  </div>
                  <div className="text-muted-foreground">{km ? `${km} км` : "—"}</div>
                </td>
                <td className={td}>{TRANSPORT_TYPE_LABEL}</td>
                <td className={td}>
                  <TooltipCell title={route}>{route}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={getContainerLabel(order.containerTypeDetailed)}>{containerShort}</TooltipCell>
                </td>
                <td className={td}>
                  <div className="font-medium">{weight.cargo}</div>
                </td>
                <td className={`${td} text-muted-foreground`}>{weight.tare || "—"}</td>
                <td className={td}>{getCustomsLabel(order.customsRegime)}</td>
                <td className={td}>
                  <PickupDateCell from={order.readyDate} to={order.pickupTimeWindowTo} />
                </td>
                <td className={td}>{order.deliveryDate ? formatDate(order.deliveryDate) : "—"}</td>
                <td className={td}>
                  <div className="font-medium">{formatCurrency(displayRate)}</div>
                </td>
                <td className={`${td} text-muted-foreground`}>{formatRatePerKm(displayRate, km)}</td>
                <td className={`${td} text-muted-foreground`}>{getVatLabel(order.vatMode)}</td>
                {showCarrierActions && (
                  <>
                    <td className={`${td} text-right font-medium tabular-nums`}>
                      {profit ? `~${profit.toLocaleString("ru-RU")} ₽` : "—"}
                    </td>
                    <td className={td}>
                      {(() => {
                        const m = marginDisplay({ revenue: displayRate, profit, costsEntered: true });
                        return (
                          <div className={m.className}>
                            <div className="font-semibold tabular-nums">{m.percent != null ? `${m.percent}%` : "—"}</div>
                            <div className="text-[0.85em]">{m.text}</div>
                          </div>
                        );
                      })()}
                    </td>
                  </>
                )}
                <td className={td}>
                  <TooltipCell title={order.shippingLine || ""}>{order.shippingLine || "—"}</TooltipCell>
                </td>
                {!hideStatus && (
                  <td className={td} title={statusHint} onClick={(e) => e.stopPropagation()}>
                    {showCarrierActions ? (
                      <AcceptOrderButton
                        orderId={order.id}
                        orderNumber={order.orderNumber}
                        ratePrice={Number(order.ratePrice)}
                        compact
                        label="Взять заявку"
                      />
                    ) : (
                      <Badge
                        status={order.status}
                        label={ORDER_STATUS_LABELS[order.status] || order.status}
                      />
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={sortedOrders.length} />
    </div>
  );
}
