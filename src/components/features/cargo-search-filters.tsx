"use client";

import { useState } from "react";
import { Input, Select, Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import {
  CONTAINER_TYPES_DETAILED,
  PORT_SELECT_OPTIONS,
  CARGO_SEARCH_PACKAGING_OPTIONS,
  READY_DATE_PLUS_DAYS_OPTIONS,
  DIRECTION_TAB_STYLES,
  getPortCity,
} from "@/lib/order-options";
import { Search, RotateCcw } from "lucide-react";

type Direction = "import_route" | "export_backhaul";

const DIRECTION_TABS = [
  { id: "import_route" as const, label: "Импорт" },
  { id: "export_backhaul" as const, label: "Экспорт / Обратный груз" },
];

function WeightRangeFields({
  minWeight,
  maxWeight,
  onChange,
}: {
  minWeight: string;
  maxWeight: string;
  onChange: (key: string, value: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium text-foreground/80">Вес</span>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          placeholder="ОТ"
          value={minWeight}
          onChange={(e) => onChange("minWeight", e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
        <input
          type="number"
          placeholder="ДО"
          value={maxWeight}
          onChange={(e) => onChange("maxWeight", e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
      </div>
    </div>
  );
}

function RadiusField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium text-foreground/80">Радиус</span>
      <input
        type="number"
        min={0}
        placeholder="км"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
      />
    </div>
  );
}

export function CargoSearchFilters({
  initialValues,
  onSearch,
  onReset,
}: {
  initialValues: Record<string, string>;
  onSearch: (values: Record<string, string>) => void;
  onReset: () => void;
}) {
  const [direction, setDirection] = useState<Direction>(
    (initialValues.orderDirection as Direction) || "import_route"
  );
  const [values, setValues] = useState(initialValues);

  function update(key: string, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  function handleSearch() {
    onSearch({ ...values, orderDirection: direction });
  }

  function handleReset() {
    setDirection("import_route");
    setValues({});
    onReset();
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {DIRECTION_TABS.map((tab) => {
          const styles = DIRECTION_TAB_STYLES[tab.id];
          const active = direction === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDirection(tab.id)}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                active ? styles.active : styles.inactive
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {direction === "import_route" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Порт"
            options={PORT_SELECT_OPTIONS}
            value={values.portCode || ""}
            onChange={(e) => {
              const code = e.target.value;
              update("portCode", code);
              const city = getPortCity(code);
              if (city) update("pickupCity", city);
            }}
          />
          <CityAutocomplete
            label="Город погрузки"
            value={values.pickupCity || ""}
            onChange={(v) => update("pickupCity", v)}
          />
          <CityAutocomplete
            label="Город выгрузки"
            value={values.dropoffCity || ""}
            onChange={(v) => update("dropoffCity", v)}
          />
          <RadiusField
            value={values.dropoffRadius || ""}
            onChange={(v) => update("dropoffRadius", v)}
          />
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <CityAutocomplete
            label="Город погрузки"
            value={values.pickupCity || ""}
            onChange={(v) => update("pickupCity", v)}
          />
          <CityAutocomplete
            label="Город выгрузки"
            value={values.dropoffCity || ""}
            onChange={(v) => update("dropoffCity", v)}
          />
          <Select
            label="Порт выгрузки"
            options={PORT_SELECT_OPTIONS}
            value={values.dropoffPortCode || ""}
            onChange={(e) => {
              const code = e.target.value;
              update("dropoffPortCode", code);
              const city = getPortCity(code);
              if (city) update("dropoffCity", city);
            }}
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Тип контейнера"
          options={[
            { value: "", label: "Все типы" },
            ...CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label })),
          ]}
          value={values.containerType || ""}
          onChange={(e) => update("containerType", e.target.value)}
        />
        <Select
          label="Упаковка груза"
          options={CARGO_SEARCH_PACKAGING_OPTIONS}
          value={values.packaging || ""}
          onChange={(e) => update("packaging", e.target.value)}
        />
        <WeightRangeFields
          minWeight={values.minWeight || ""}
          maxWeight={values.maxWeight || ""}
          onChange={update}
        />
        <div className="space-y-1.5">
          <span className="text-sm font-medium text-foreground/80">ADR</span>
          <input
            type="number"
            min={1}
            max={9}
            placeholder="1–9"
            value={values.adrClass || ""}
            onChange={(e) => update("adrClass", e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="Поиск по ключевым словам"
          value={values.q || ""}
          onChange={(e) => update("q", e.target.value)}
          placeholder="№ заявки, город, груз, линия..."
          className="min-w-[220px] flex-1"
        />
        <DateInput
          label="Дата погрузки"
          value={values.readyDateFrom || ""}
          onChange={(e) => update("readyDateFrom", e.target.value)}
          className="min-w-[150px]"
        />
        <div className="flex items-end gap-2 pb-0.5">
          <span className="text-lg font-medium text-muted-foreground pb-2">+</span>
          <Select
            label="дней"
            options={READY_DATE_PLUS_DAYS_OPTIONS}
            value={values.readyDatePlusDays ?? "0"}
            onChange={(e) => update("readyDatePlusDays", e.target.value)}
            className="min-w-[100px]"
          />
        </div>
        <DateInput
          label="Дата доставки"
          value={values.deliveryDate || ""}
          onChange={(e) => update("deliveryDate", e.target.value)}
          className="min-w-[150px]"
        />
        <Input
          label="Время доставки"
          type="time"
          value={values.deliveryTime || ""}
          onChange={(e) => update("deliveryTime", e.target.value)}
          className="min-w-[120px]"
        />
        <Button type="button" onClick={handleSearch} variant="primary" className="gap-1.5 bg-brand hover:bg-brand-dark shadow-brand/25">
          <Search size={16} />
          Найти груз
        </Button>
        <Button type="button" variant="secondary" onClick={handleReset} className="gap-1.5">
          <RotateCcw size={14} />
          Сброс
        </Button>
      </div>
    </div>
  );
}
