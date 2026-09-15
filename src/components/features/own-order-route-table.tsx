"use client";

import { useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  ROUTE_POINT_TYPE_OPTIONS,
  CONTAINER_SELECT_OPTIONS,
  PORT_ROW_OPTIONS,
  isEmptyCargoPoint,
  looksLikeContainerNumber,
  maskContainerNumber,
  routePointTypeOptionsForDirection,
  getPortTimeSlots,
  formatTimeSlot,
  type PortTimeSlot,
  type RoutePointInput,
} from "@/lib/carrier-own-order-options";
import { cn } from "@/lib/utils";
import { SuggestCell } from "@/components/ui/suggest-cell";
import { AnchoredPopover } from "@/components/ui/anchored-popover";
import { BrandDatePicker } from "@/components/ui/brand-date-picker";
import { BrandTimePicker } from "@/components/ui/brand-time-picker";

const BRAND = "#9B1F22";
/** Нейтральная палитра таблицы: бордовый — только точечный акцент. */
const ROW_BASE = "bg-white";
const ROW_ALT = "bg-[#F8FAFC]";
const ROW_HOVER = "hover:bg-[#F1F5F9]";
const ROW_SELECTED = "bg-[#EEF2F6]";
const ROW_ERROR = "bg-[#FEF2F2]";

const CELL =
  "h-8 w-full min-w-0 border-0 bg-transparent px-1.5 py-0 text-[13px] outline-none focus:bg-white focus:ring-1 focus:ring-[#9B1F22]/35 disabled:text-muted-foreground";
const TD = "border border-slate-200 p-0 align-middle";
const TH = "border border-slate-200 bg-[#F5F7FA] px-1.5 py-1 text-[11px] font-medium text-slate-500";
const OPTION =
  "block w-full px-2.5 py-1.5 text-left text-[13px] leading-snug text-slate-700 transition-colors hover:bg-[#F1F5F9]";

function firstFilledIndex(points: RoutePointInput[], key: keyof RoutePointInput) {
  return points.findIndex((p) => String(p[key] || "").trim());
}

function isInherited(points: RoutePointInput[], index: number, key: keyof RoutePointInput) {
  const src = firstFilledIndex(points, key);
  if (src < 0 || src === index) return false;
  const a = String(points[index][key] || "").trim();
  const b = String(points[src][key] || "").trim();
  return Boolean(a) && a === b;
}

/** Номер контейнера ISO 6346: 4 буквы + 7 цифр, лишние символы отсекаем сразу. */
function containerNumberError(value?: string | null) {
  const raw = String(value || "").replace(/\s/g, "");
  return raw.length >= 11 && !looksLikeContainerNumber(raw);
}

/** Выпадающий список вместо нативного select: без системной синей подсветки. */
function SelectCell({
  value,
  options,
  onChange,
  placeholder,
  className,
  title,
}: {
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);
  const current = options.find((o) => o.value === value);
  // У пустого значения показываем подсказку, а не прочерк из списка.
  const label = (!value && placeholder) || current?.label || placeholder || "";

  return (
    <>
      <div ref={anchorRef} className="relative">
        <button
          type="button"
          title={title || label}
          className={cn(CELL, "flex items-center justify-between gap-1 text-left", !value && "text-slate-400", className)}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="truncate">{label}</span>
          <ChevronDown size={12} className="shrink-0 text-slate-400" />
        </button>
      </div>
      <AnchoredPopover anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} minWidth={150}>
        <ul className="max-h-56 overflow-y-auto py-1">
          {options.map((o) => {
            const selected = o.value === value;
            return (
              <li key={o.value}>
                <button
                  type="button"
                  className={cn(OPTION, selected && "bg-[#EEF2F6] font-medium")}
                  style={selected ? { color: BRAND } : undefined}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onChange(o.value);
                    setOpen(false);
                  }}
                >
                  {o.label}
                </button>
              </li>
            );
          })}
        </ul>
      </AnchoredPopover>
    </>
  );
}

/** Выбор окна терминала сразу заполняет колонки «С» и «До». */
function SlotPair({
  slots,
  from,
  to,
  onPick,
  onClear,
}: {
  slots: readonly PortTimeSlot[];
  from?: string;
  to?: string;
  onPick: (slot: PortTimeSlot) => void;
  onClear: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [which, setWhich] = useState<"from" | "to">("from");
  const fromRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);
  const anchorRef = which === "from" ? fromRef : toRef;

  function openAt(side: "from" | "to") {
    setWhich(side);
    setOpen(true);
  }

  const picker = (
    <AnchoredPopover anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} minWidth={176}>
      <div className="px-2.5 py-1 text-[10px] uppercase tracking-wide text-slate-400">Окна терминала</div>
      <ul className="max-h-56 overflow-y-auto py-1">
        {slots.map((slot) => {
          const selected = slot.from === from && slot.to === to;
          return (
            <li key={formatTimeSlot(slot)}>
              <button
                type="button"
                className={cn(OPTION, "tabular-nums", selected && "bg-[#EEF2F6] font-medium")}
                style={selected ? { color: BRAND } : undefined}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onPick(slot);
                  setOpen(false);
                }}
              >
                {formatTimeSlot(slot)}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-slate-100 px-1.5 py-1.5">
        <button
          type="button"
          className="rounded-md px-2 py-1 text-[12px] text-slate-500 hover:bg-[#F1F5F9] hover:text-slate-700"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onClear();
            setOpen(false);
          }}
        >
          Очистить
        </button>
      </div>
    </AnchoredPopover>
  );

  return (
    <>
      <td className={TD}>
        <div ref={fromRef} className="relative">
          <button
            type="button"
            title="Время с — выберите окно, заполнятся оба поля"
            className={cn(CELL, "flex items-center justify-between gap-1 text-left tabular-nums", !from && "text-slate-400")}
            onClick={() => openAt("from")}
          >
            <span className="truncate">{from || "с"}</span>
            <ChevronDown size={12} className="shrink-0 text-slate-400" />
          </button>
        </div>
        {which === "from" ? picker : null}
      </td>
      <td className={TD}>
        <div ref={toRef} className="relative">
          <button
            type="button"
            title="Время до — выберите окно, заполнятся оба поля"
            className={cn(CELL, "flex items-center justify-between gap-1 text-left tabular-nums", !to && "text-slate-400")}
            onClick={() => openAt("to")}
          >
            <span className="truncate">{to || "до"}</span>
            <ChevronDown size={12} className="shrink-0 text-slate-400" />
          </button>
        </div>
        {which === "to" ? picker : null}
      </td>
    </>
  );
}

export function OwnOrderRouteTable({
  points,
  selectedIndex,
  onSelect,
  onChange,
  direction,
}: {
  points: RoutePointInput[];
  selectedIndex: number;
  onSelect: (index: number) => void;
  onChange: (index: number, key: keyof RoutePointInput, value: string) => void;
  direction?: string | null;
}) {
  const typeOptions = routePointTypeOptionsForDirection(direction);
  const inherited = points.map((_, i) => ({
    containerType: isInherited(points, i, "containerType"),
    extras: isInherited(points, i, "extras"),
    weightTons: isInherited(points, i, "weightTons"),
    cargoName: isInherited(points, i, "cargoName"),
  }));

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="min-w-[1240px] w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th className={`${TH} sticky left-0 z-20 w-10`} rowSpan={2}>
              №
            </th>
            <th className={`${TH} sticky left-10 z-20 min-w-[180px]`} rowSpan={2}>
              Вид
            </th>
            <th className={`${TH} min-w-[132px]`} rowSpan={2}>
              Дата
            </th>
            <th className={TH} colSpan={2}>
              Время
            </th>
            <th className={`${TH} min-w-[96px]`} rowSpan={2}>
              Порт
            </th>
            <th className={`${TH} min-w-[120px]`} rowSpan={2}>
              Город
            </th>
            <th className={`${TH} min-w-[170px]`} rowSpan={2}>
              Адрес
            </th>
            <th className={`${TH} min-w-[108px]`} rowSpan={2}>
              Тип контейнера
            </th>
            <th className={`${TH} min-w-[72px]`} rowSpan={2}>
              Вес
            </th>
            <th className={`${TH} min-w-[120px]`} rowSpan={2}>
              Груз
            </th>
            <th className={`${TH} min-w-[128px]`} rowSpan={2}>
              Номер контейнера
            </th>
            <th className={`${TH} min-w-[180px]`} rowSpan={2}>
              Дополнительно
            </th>
          </tr>
          <tr>
            <th className={`${TH} min-w-[90px]`}>С</th>
            <th className={`${TH} min-w-[90px]`}>До</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => {
            const emptyCargo = isEmptyCargoPoint(p.pointType);
            const selected = selectedIndex === i;
            const numberError = containerNumberError(p.extras);
            const slots = getPortTimeSlots(p.portCode);
            const options = typeOptions.some((o) => o.value === p.pointType)
              ? typeOptions
              : [...typeOptions, ROUTE_POINT_TYPE_OPTIONS.find((o) => o.value === p.pointType)!].filter(Boolean);
            const typeLabel = ROUTE_POINT_TYPE_OPTIONS.find((o) => o.value === p.pointType)?.label || p.pointType;
            return (
              <tr
                key={p.id || i}
                className={cn(
                  "transition-colors",
                  numberError ? ROW_ERROR : selected ? ROW_SELECTED : i % 2 === 1 ? ROW_ALT : ROW_BASE,
                  !selected && !numberError && ROW_HOVER
                )}
                onClick={() => onSelect(i)}
              >
                <td
                  className={`${TD} sticky left-0 z-10 bg-inherit text-center text-slate-500`}
                  style={selected ? { borderLeft: `2px solid ${BRAND}` } : undefined}
                >
                  {i + 1}
                </td>
                <td className={`${TD} sticky left-10 z-10 bg-inherit`}>
                  <SelectCell
                    value={p.pointType}
                    options={options}
                    onChange={(v) => onChange(i, "pointType", v)}
                    className="font-semibold"
                    title={typeLabel}
                  />
                </td>
                <td className={TD}>
                  <BrandDatePicker
                    value={p.plannedDate || ""}
                    onChange={(v) => onChange(i, "plannedDate", v)}
                    inputClassName={`${CELL} text-foreground tabular-nums`}
                  />
                </td>
                {slots ? (
                  <SlotPair
                    slots={slots}
                    from={p.timeFrom}
                    to={p.timeTo}
                    onPick={(slot) => {
                      onChange(i, "timeFrom", slot.from);
                      onChange(i, "timeTo", slot.to);
                    }}
                    onClear={() => {
                      onChange(i, "timeFrom", "");
                      onChange(i, "timeTo", "");
                    }}
                  />
                ) : (
                  <>
                    <td className={TD}>
                      <BrandTimePicker
                        value={p.timeFrom || ""}
                        onChange={(v) => onChange(i, "timeFrom", v)}
                        inputClassName={`${CELL} tabular-nums`}
                        title="Время с"
                      />
                    </td>
                    <td className={TD}>
                      <BrandTimePicker
                        value={p.timeTo || ""}
                        onChange={(v) => onChange(i, "timeTo", v)}
                        inputClassName={`${CELL} tabular-nums`}
                        title="Время до"
                      />
                    </td>
                  </>
                )}
                <td className={TD}>
                  <SelectCell
                    value={p.portCode || ""}
                    options={PORT_ROW_OPTIONS}
                    onChange={(v) => onChange(i, "portCode", v)}
                    placeholder="Выберите"
                  />
                </td>
                <td className={TD}>
                  <SuggestCell
                    mode="city"
                    value={p.city || ""}
                    onChange={(v) => onChange(i, "city", v)}
                    placeholder="Выберите город"
                    inputClassName={CELL}
                  />
                </td>
                <td className={TD}>
                  <SuggestCell
                    mode="address"
                    city={p.city}
                    value={p.address || ""}
                    onChange={(v) => onChange(i, "address", v)}
                    placeholder="Выберите адрес"
                    inputClassName={CELL}
                  />
                </td>
                <td className={TD}>
                  <SelectCell
                    value={p.containerType || ""}
                    options={CONTAINER_SELECT_OPTIONS}
                    onChange={(v) => onChange(i, "containerType", v)}
                    placeholder="Выберите"
                    className={inherited[i].containerType ? "text-slate-500" : undefined}
                  />
                </td>
                <td className={TD}>
                  <input
                    inputMode="decimal"
                    disabled={emptyCargo}
                    className={`${CELL} ${inherited[i].weightTons ? "text-slate-500" : ""}`}
                    value={emptyCargo ? "" : p.weightTons || ""}
                    onChange={(e) => onChange(i, "weightTons", e.target.value.replace(/[^\d.,]/g, ""))}
                  />
                </td>
                <td className={TD}>
                  <input
                    disabled={emptyCargo}
                    className={`${CELL} ${inherited[i].cargoName ? "text-slate-500" : ""}`}
                    value={emptyCargo ? "" : p.cargoName || ""}
                    onChange={(e) => onChange(i, "cargoName", e.target.value)}
                  />
                </td>
                <td className={TD}>
                  <input
                    className={cn(
                      CELL,
                      "uppercase",
                      inherited[i].extras && "text-slate-500",
                      numberError && "text-red-600"
                    )}
                    placeholder="TCLU1234567"
                    maxLength={11}
                    title={
                      numberError
                        ? "Формат номера контейнера: 4 буквы и 7 цифр (TCLU1234567)"
                        : "Только 11 символов: 4 буквы и 7 цифр"
                    }
                    value={p.extras || ""}
                    onChange={(e) => onChange(i, "extras", maskContainerNumber(e.target.value))}
                  />
                </td>
                <td className={TD}>
                  <input
                    className={CELL}
                    placeholder="Комментарий к точке"
                    value={p.notes || ""}
                    onChange={(e) => onChange(i, "notes", e.target.value)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
