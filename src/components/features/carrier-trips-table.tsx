"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ArrowUpDown, ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui";
import { TooltipCell } from "@/components/ui/tooltip";
import { Pagination, paginate } from "@/components/ui/pagination";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatOrderRoute, formatVehiclePlate, formatTrailerPlate, isCarrierOwnOrder } from "@/lib/order-options";
import { computeClientPayment, formatDueDate, type ClientPaymentView } from "@/lib/client-payment";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";

const PAGE_SIZE = 20;
const TABLE_ID = "carrier-trips";

/**
 * Доли колонок в процентах, сумма = 100 → таблица растягивается на всю ширину карточки.
 * Текстовые колонки (заказчик, маршрут, водитель, ТС) шире, числовые/статусные — уже.
 */
const COLUMN_WIDTHS = {
  check: 3,
  status: 8,
  source: 4,
  number: 5,
  pickup: 6,
  customer: 13,
  route: 14,
  driver: 11,
  vehicle: 11,
  cost: 6,
  due: 6,
  debt: 6,
  overdue: 7,
};

type ColumnKey = keyof typeof COLUMN_WIDTHS;

export type CarrierTripRow = {
  id: string;
  status: string;
  order: {
    orderNumber: string;
    carrierInternalNumber?: string | null;
    orderSource?: string | null;
    externalCustomerName?: string | null;
    markedForDeletion?: boolean;
    readyDate: string | Date;
    pickupTimeWindowTo?: string | Date | null;
    pickupCity: string;
    dropoffCity: string;
    portCode?: string | null;
    customsRegime?: string | null;
    customsAddress?: string | null;
    orderDirection?: string | null;
    ratePrice?: unknown;
    shipperCompany?: { companyName?: string | null } | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: {
    truckNumber: string;
    displayName?: string | null;
    makeModel?: string | null;
    assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
  } | null;
  dispatcher?: { fullName: string } | null;
  financeRecord?: {
    paymentStatus: string;
    clientDueDate?: string | Date | null;
    revenueAmount?: unknown;
    payments?: Array<{ amountKopecks: number }>;
  } | null;
  invoices: Array<{ amount: unknown; paidAmount: unknown; status: string }>;
};

type SortKey =
  | "status"
  | "source"
  | "number"
  | "pickup"
  | "customer"
  | "route"
  | "driver"
  | "vehicle"
  | "cost"
  | "due"
  | "debt"
  | "overdue";

function tripCustomer(trip: CarrierTripRow) {
  if (isCarrierOwnOrder(trip.order)) return trip.order.externalCustomerName || "—";
  return trip.order.shipperCompany?.companyName || trip.order.externalCustomerName || "—";
}

function tripNumber(trip: CarrierTripRow) {
  if (isCarrierOwnOrder(trip.order)) return trip.order.carrierInternalNumber || trip.order.orderNumber;
  return trip.order.orderNumber;
}

function tripVehicle(trip: CarrierTripRow) {
  const truck = formatVehiclePlate(trip.assignedVehicle);
  const trailer = formatTrailerPlate(trip.assignedVehicle);
  if (truck && trailer && truck !== "—") return `${truck} / ${trailer}`;
  return truck || trailer || "—";
}

export function tripPaymentView(trip: CarrierTripRow): ClientPaymentView {
  const cost = Number(trip.financeRecord?.revenueAmount ?? trip.order.ratePrice ?? 0) || 0;
  const paidFromFinance = (trip.financeRecord?.payments || []).reduce((s, p) => s + p.amountKopecks / 100, 0);
  const paidFromInvoices = trip.invoices.reduce((s, i) => s + Number(i.paidAmount || 0), 0);
  const paid = paidFromFinance > 0 ? paidFromFinance : paidFromInvoices;
  const hasInvoice = trip.invoices.some((i) => i.status !== "cancelled");
  return computeClientPayment({
    cost,
    paid,
    dueDate: trip.financeRecord?.clientDueDate,
    hasInvoice,
  });
}

function compareTrips(a: CarrierTripRow, b: CarrierTripRow, key: SortKey, dir: "asc" | "desc") {
  const mul = dir === "asc" ? 1 : -1;
  const pa = tripPaymentView(a);
  const pb = tripPaymentView(b);
  const str = (x: string, y: string) => x.localeCompare(y, "ru") * mul;
  switch (key) {
    case "status":
      return str(TRIP_STATUS_LABELS[a.status] || a.status, TRIP_STATUS_LABELS[b.status] || b.status);
    case "source":
      return (Number(isCarrierOwnOrder(a.order)) - Number(isCarrierOwnOrder(b.order))) * mul;
    case "number":
      return str(tripNumber(a), tripNumber(b));
    case "pickup":
      return (new Date(a.order.readyDate).getTime() - new Date(b.order.readyDate).getTime()) * mul;
    case "customer":
      return str(tripCustomer(a), tripCustomer(b));
    case "route":
      return str(formatOrderRoute(a.order), formatOrderRoute(b.order));
    case "driver":
      return str(a.assignedDriver?.fullName || "", b.assignedDriver?.fullName || "");
    case "vehicle":
      return str(tripVehicle(a), tripVehicle(b));
    case "cost":
      return (pa.cost - pb.cost) * mul;
    case "due":
      return ((pa.dueDate || "").localeCompare(pb.dueDate || "")) * mul;
    case "debt":
      return (pa.debt - pb.debt) * mul;
    case "overdue":
      return (pa.overdueDays - pb.overdueDays || pa.overdueAmount - pb.overdueAmount) * mul;
    default:
      return 0;
  }
}

function SortBtn({
  label,
  sortKey,
  active,
  dir,
  onSort,
}: {
  label: string;
  sortKey: SortKey;
  active: SortKey | null;
  dir: "asc" | "desc";
  onSort: (key: SortKey) => void;
}) {
  const Icon = active === sortKey ? (dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className="inline-flex items-center gap-0.5 font-medium hover:text-foreground"
    >
      {label}
      <Icon size={12} className={active === sortKey ? "text-brand" : "opacity-40"} />
    </button>
  );
}

export function CarrierTripsTable({
  trips,
  selectedId,
  onSelect,
  checkedIds,
  onToggleCheck,
}: {
  trips: CarrierTripRow[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  checkedIds?: string[];
  onToggleCheck?: (id: string) => void;
}) {
  const router = useRouter();
  const [page, setPage] = useState(1);
  const [sortKey, setSortKey] = useState<SortKey>("pickup");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const cols = useResizableColumns(TABLE_ID, COLUMN_WIDTHS, { storageVersion: 2 });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);

  // Ширины нормализуем к 100%: таблица всегда занимает всю ширину карточки,
  // даже после ручного ресайза колонок (иначе справа остаётся пустое поле).
  const widths = useMemo(() => {
    const keys = Object.keys(COLUMN_WIDTHS) as ColumnKey[];
    const raw = keys.map((key) => cols.widths[key] ?? COLUMN_WIDTHS[key]);
    const total = raw.reduce((sum, pct) => sum + pct, 0) || 100;
    const normalized = {} as Record<ColumnKey, number>;
    keys.forEach((key, i) => {
      normalized[key] = (raw[i] / total) * 100;
    });
    return normalized;
  }, [cols.widths]);

  const sorted = useMemo(() => {
    const list = [...trips];
    list.sort((a, b) => compareTrips(a, b, sortKey, sortDir));
    return list;
  }, [trips, sortKey, sortDir]);

  const { slice, totalPages, safePage } = useMemo(
    () => paginate(sorted, page, PAGE_SIZE),
    [sorted, page]
  );

  function onSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "pickup" || key === "cost" || key === "debt" || key === "overdue" ? "desc" : "asc");
    }
    setPage(1);
  }

  if (!trips.length) {
    return <p className="text-muted-foreground py-8 text-center">Пока нет заявок по выбранным фильтрам</p>;
  }

  const w = widths;
  const th = "pb-3 pr-3 font-medium text-muted-foreground";
  const td = "py-3 pr-3 align-top max-w-0";

  return (
    <div className="w-full overflow-x-auto">
      <table
        data-table-id={TABLE_ID}
        className="w-full table-fixed min-w-[1120px]"
        style={{ width: "100%", fontSize: `${fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(w).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="check" width={w.check} onResizeStart={cols.startResize} className={th}></ResizableTh>
            <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Статус" sortKey="status" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="source" width={w.source} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Источник" sortKey="source" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="number" width={w.number} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="№" sortKey="number" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="pickup" width={w.pickup} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Дата погрузки" sortKey="pickup" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="customer" width={w.customer} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Заказчик" sortKey="customer" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Маршрут" sortKey="route" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Водитель" sortKey="driver" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="ТС + прицеп" sortKey="vehicle" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="cost" width={w.cost} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Стоимость" sortKey="cost" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="due" width={w.due} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Срок оплаты" sortKey="due" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="debt" width={w.debt} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Долг заказчика" sortKey="debt" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
            <ResizableTh colKey="overdue" width={w.overdue} onResizeStart={cols.startResize} className={th}>
              <SortBtn label="Просрочка" sortKey="overdue" active={sortKey} dir={sortDir} onSort={onSort} />
            </ResizableTh>
          </tr>
        </thead>
        <tbody>
          {slice.map((trip) => {
            const pay = tripPaymentView(trip);
            const route = formatOrderRoute(trip.order);
            const vehicleCell = tripVehicle(trip);
            const isOwn = isCarrierOwnOrder(trip.order);
            const customer = tripCustomer(trip);
            const number = tripNumber(trip);
            const isSelected = selectedId === trip.id;
            const isChecked = checkedIds?.includes(trip.id);
            const overdue = pay.status === "overdue";

            return (
              <tr
                key={trip.id}
                className={`border-b border-border/50 align-top cursor-pointer transition-colors ${
                  trip.order.markedForDeletion
                    ? "bg-red-50/70 hover:bg-red-50"
                    : isSelected
                      ? "bg-brand/10"
                      : "hover:bg-surface-hover/70"
                }`}
                onClick={() => {
                  onSelect?.(trip.id);
                  router.push(`/carrier/trips/${trip.id}`);
                }}
              >
                <td className={td} onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={!!isChecked}
                    onChange={() => onToggleCheck?.(trip.id)}
                    className="h-4 w-4 accent-brand"
                    aria-label="Выбрать заявку"
                  />
                </td>
                <td className={td}>
                  <div className="flex flex-col gap-1">
                    <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
                    {trip.order.markedForDeletion && (
                      <span className="w-fit rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-700">
                        На удаление
                      </span>
                    )}
                  </div>
                </td>
                <td className={td}>
                  {isOwn ? (
                    <span
                      className="inline-flex text-muted-foreground"
                      title="Собственная заявка"
                      aria-label="Собственная заявка"
                    >
                      <ClipboardList size={18} />
                    </span>
                  ) : (
                    <img
                      src="/logos/logo-mark.png"
                      alt="РУСИНВЕСТ"
                      title="Площадка РУСИНВЕСТ"
                      className="h-6 w-6 object-contain"
                    />
                  )}
                </td>
                <td className={`${td} text-brand font-medium`}>
                  <TooltipCell title={number}>{number}</TooltipCell>
                </td>
                <td className={`${td} whitespace-nowrap`}>{formatDate(trip.order.readyDate)}</td>
                <td className={td}>
                  <TooltipCell title={customer}>{customer}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={route}>{route}</TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={trip.assignedDriver?.fullName}>
                    {trip.assignedDriver?.fullName || "—"}
                  </TooltipCell>
                </td>
                <td className={td}>
                  <TooltipCell title={vehicleCell}>{vehicleCell}</TooltipCell>
                </td>
                <td className={`${td} whitespace-nowrap`}>{pay.cost > 0 ? formatCurrency(pay.cost) : "—"}</td>
                <td className={`${td} whitespace-nowrap ${pay.status === "paid" ? "text-emerald-700" : ""}`}>
                  {pay.status === "paid" ? "Оплачено" : formatDueDate(pay.dueDate)}
                </td>
                <td className={`${td} whitespace-nowrap ${overdue && pay.debt > 0 ? "font-semibold text-red-600" : ""}`}>
                  {pay.debt > 0 ? formatCurrency(pay.debt) : "—"}
                </td>
                <td className={`${td} ${overdue ? "font-semibold text-red-600" : "text-muted-foreground"}`}>
                  {pay.status === "paid" ? (
                    <span className="text-emerald-700">Оплачено</span>
                  ) : overdue ? (
                    <TooltipCell title={`${formatCurrency(pay.overdueAmount)} · ${pay.overdueDays} дн.`}>
                      {pay.overdueDays} дн. · {formatCurrency(pay.overdueAmount)}
                    </TooltipCell>
                  ) : (
                    pay.label
                  )}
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
