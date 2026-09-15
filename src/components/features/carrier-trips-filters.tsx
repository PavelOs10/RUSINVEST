"use client";

import { useRef, useState } from "react";
import { Input, Button, Select } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { Search, RotateCcw, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { TRIP_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";

export type CarrierTripsFilterValues = {
  q: string;
  source: string;
  status: string;
  payment: string;
  direction: string;
  driver: string;
  route: string;
  customer: string;
  dateFrom: string;
  dateTo: string;
};

export const EMPTY_CARRIER_TRIP_FILTERS: CarrierTripsFilterValues = {
  q: "",
  source: "",
  status: "",
  payment: "",
  direction: "",
  driver: "",
  route: "",
  customer: "",
  dateFrom: "",
  dateTo: "",
};

/* ------------------------------------------------------------------ */
/* Период: быстрый выбор чипами                                        */
/* ------------------------------------------------------------------ */

export type CarrierTripsPeriodKey = "today" | "week" | "month" | "prev_month" | "all";

export const CARRIER_TRIPS_PERIODS: { key: CarrierTripsPeriodKey; label: string }[] = [
  { key: "today", label: "Сегодня" },
  { key: "week", label: "Неделя" },
  { key: "month", label: "Текущий месяц" },
  { key: "prev_month", label: "Прошлый месяц" },
  { key: "all", label: "За всё время" },
];

// Фиксированный пояс: SSR (UTC) и клиент должны считать «сегодня» одинаково,
// иначе период по умолчанию расходится при гидрации.
const PERIOD_TIME_ZONE = "Europe/Moscow";

const pad2 = (n: number) => String(n).padStart(2, "0");

function todayIso(): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: PERIOD_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function shiftIsoDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Диапазон дат погрузки для чипа периода. «За всё время» — единственные пустые даты. */
export function carrierTripsPeriodRange(key: CarrierTripsPeriodKey): { from: string; to: string } {
  const today = todayIso();
  const [year, month] = today.split("-").map(Number);
  const firstOfThisMonth = `${year}-${pad2(month)}-01`;

  switch (key) {
    case "today":
      return { from: today, to: today };
    case "week":
      return { from: shiftIsoDays(today, -6), to: today };
    case "month":
      return { from: firstOfThisMonth, to: today };
    case "prev_month": {
      const lastOfPrevMonth = shiftIsoDays(firstOfThisMonth, -1);
      const [py, pm] = lastOfPrevMonth.split("-").map(Number);
      return { from: `${py}-${pad2(pm)}-01`, to: lastOfPrevMonth };
    }
    case "all":
    default:
      return { from: "", to: "" };
  }
}

/** Период по умолчанию при первом открытии журнала — текущий месяц. */
export function defaultCarrierTripsPeriod() {
  return carrierTripsPeriodRange("month");
}

export function detectCarrierTripsPeriod(from: string, to: string): CarrierTripsPeriodKey | null {
  for (const { key } of CARRIER_TRIPS_PERIODS) {
    const range = carrierTripsPeriodRange(key);
    if (range.from === from && range.to === to) return key;
  }
  return null;
}

const DIRECTION_OPTIONS = [
  { value: "", label: "Любое" },
  { value: "import_route", label: "Импорт" },
  { value: "export_backhaul", label: "Экспорт / обратка" },
];

const SOURCE_OPTIONS = [
  { value: "", label: "Все источники" },
  { value: "platform", label: "Площадка РУСИНВЕСТ" },
  { value: "own", label: "Свои заявки" },
];

const STATUS_OPTIONS = [
  { value: "", label: "Любой статус" },
  ...Object.entries(TRIP_STATUS_LABELS).map(([value, label]) => ({ value, label })),
];

const PAYMENT_OPTIONS = [
  { value: "", label: "Любая оплата" },
  { value: "not_issued", label: PAYMENT_STATUS_LABELS.not_issued },
  { value: "awaiting", label: PAYMENT_STATUS_LABELS.awaiting },
  { value: "partial", label: PAYMENT_STATUS_LABELS.partial },
  { value: "paid", label: PAYMENT_STATUS_LABELS.paid },
  { value: "overdue", label: PAYMENT_STATUS_LABELS.overdue },
];

const TEXT_DEBOUNCE_MS = 450;
const DATE_DEBOUNCE_MS = 300;

export function CarrierTripsFilters({
  initial,
  onApply,
  onReset,
  customers = [],
}: {
  initial: CarrierTripsFilterValues;
  onApply: (values: CarrierTripsFilterValues) => void;
  onReset: () => void;
  customers?: string[];
}) {
  const [values, setValues] = useState<CarrierTripsFilterValues>(initial);
  const [expanded, setExpanded] = useState(
    () =>
      Boolean(
        initial.driver ||
          initial.route ||
          initial.direction ||
          initial.source
      )
  );
  const [dateError, setDateError] = useState("");

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [lastApplied, setLastApplied] = useState<string | null>(null);

  // Значения из URL — источник истины. Не перетираем локальный ввод, если пришёл
  // ровно тот набор, который мы сами только что применили.
  const initialKey = JSON.stringify(initial);
  const [syncedKey, setSyncedKey] = useState(initialKey);
  if (initialKey !== syncedKey) {
    setSyncedKey(initialKey);
    if (initialKey !== lastApplied) setValues(initial);
  }

  function commit(next: CarrierTripsFilterValues) {
    if (next.dateFrom && next.dateTo && next.dateTo < next.dateFrom) return;
    setLastApplied(JSON.stringify(next));
    onApply(next);
  }

  function scheduleCommit(next: CarrierTripsFilterValues, delay: number) {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (delay <= 0) {
      commit(next);
      return;
    }
    timerRef.current = setTimeout(() => commit(next), delay);
  }

  function set<K extends keyof CarrierTripsFilterValues>(key: K, value: string, delay = 0) {
    const next = { ...values, [key]: value };
    if (key === "dateFrom" || key === "dateTo") {
      setDateError(
        next.dateFrom && next.dateTo && next.dateTo < next.dateFrom
          ? "Дата окончания не может быть раньше даты начала"
          : ""
      );
    }
    setValues(next);
    scheduleCommit(next, delay);
  }

  function apply() {
    if (values.dateFrom && values.dateTo && values.dateTo < values.dateFrom) {
      setDateError("Дата окончания не может быть раньше даты начала");
      return;
    }
    scheduleCommit(values, 0);
  }

  function selectPeriod(key: CarrierTripsPeriodKey) {
    const range = carrierTripsPeriodRange(key);
    const next = { ...values, dateFrom: range.from, dateTo: range.to };
    setDateError("");
    setValues(next);
    scheduleCommit(next, 0);
  }

  function reset() {
    const period = defaultCarrierTripsPeriod();
    const next = { ...EMPTY_CARRIER_TRIP_FILTERS, dateFrom: period.from, dateTo: period.to };
    if (timerRef.current) clearTimeout(timerRef.current);
    setDateError("");
    setValues(next);
    setLastApplied(JSON.stringify(next));
    onReset();
  }

  const activePeriod = detectCarrierTripsPeriod(values.dateFrom, values.dateTo);

  const customerOptions = [
    { value: "", label: "Все" },
    ...customers.map((c) => ({ value: c, label: c })),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Период:</span>
        {CARRIER_TRIPS_PERIODS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            onClick={() => selectPeriod(key)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors",
              activePeriod === key
                ? "border-brand bg-brand/10 font-medium text-brand"
                : "border-border text-muted-foreground hover:bg-surface-hover"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <DateInput
          label="Погрузка с"
          className="w-40"
          value={values.dateFrom}
          onChange={(e) => set("dateFrom", e.target.value, DATE_DEBOUNCE_MS)}
        />
        <DateInput
          label="Погрузка по"
          className="w-40"
          value={values.dateTo}
          min={values.dateFrom || undefined}
          onChange={(e) => set("dateTo", e.target.value, DATE_DEBOUNCE_MS)}
        />
        <Select
          label="Заказчик"
          options={customerOptions}
          value={values.customer}
          onChange={(e) => set("customer", e.target.value)}
        />
        <Select
          label="Статус рейса"
          options={STATUS_OPTIONS}
          value={values.status}
          onChange={(e) => set("status", e.target.value)}
        />
        <Select
          label="Оплата"
          options={PAYMENT_OPTIONS}
          value={values.payment}
          onChange={(e) => set("payment", e.target.value)}
        />
        <Button type="button" onClick={apply} className="gap-1.5">
          <Search size={16} />
          Найти
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={reset}
          className="text-red-600 hover:text-red-700"
        >
          <RotateCcw size={14} />
          Сбросить
        </Button>
        <Button type="button" variant="outline" onClick={() => setExpanded((v) => !v)} className="gap-1.5">
          <SlidersHorizontal size={14} />
          {expanded ? "Скрыть фильтры" : "Ещё фильтры"}
        </Button>
      </div>
      {dateError && <p className="text-sm text-red-600">{dateError}</p>}

      {expanded && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 rounded-xl border border-border bg-surface p-3">
          <Select
            label="Источник"
            options={SOURCE_OPTIONS}
            value={values.source}
            onChange={(e) => set("source", e.target.value)}
          />
          <Select
            label="Направление"
            options={DIRECTION_OPTIONS}
            value={values.direction}
            onChange={(e) => set("direction", e.target.value)}
          />
          <Input
            label="Водитель"
            value={values.driver}
            onChange={(e) => set("driver", e.target.value, TEXT_DEBOUNCE_MS)}
            placeholder="ФИО водителя"
          />
          <Input
            label="Маршрут"
            value={values.route}
            onChange={(e) => set("route", e.target.value, TEXT_DEBOUNCE_MS)}
            placeholder="Город погрузки / выгрузки"
          />
          <Input
            label="Умный поиск"
            value={values.q}
            onChange={(e) => set("q", e.target.value, TEXT_DEBOUNCE_MS)}
            placeholder="№ заявки, маршрут, водитель, транспорт..."
            className="lg:col-span-2"
          />
        </div>
      )}
    </div>
  );
}
