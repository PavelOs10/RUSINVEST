"use client";

import { useState } from "react";
import { Input, Select, Button } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import {
  CONTAINER_TYPES_DETAILED,
  NOVOROSSIYSK_PORTS,
  ADR_CLASS_OPTIONS,
  DROPOFF_RADIUS_OPTIONS,
} from "@/lib/order-options";
import { Search, RotateCcw } from "lucide-react";

type Direction = "import_route" | "export_backhaul";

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

  const adrEnabled = values.dangerous === "true";

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {[
          { id: "import_route" as const, label: "Импорт" },
          { id: "export_backhaul" as const, label: "Экспорт / Обратный груз" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setDirection(tab.id)}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
              direction === tab.id
                ? "bg-brand text-white"
                : "bg-surface-hover text-muted-foreground hover:text-foreground"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {direction === "import_route" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Порт"
            options={Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label }))}
            value={values.portCode || ""}
            onChange={(e) => update("portCode", e.target.value)}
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
          <Select
            label="Радиус от города выгрузки"
            options={DROPOFF_RADIUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={values.dropoffRadius || "0"}
            onChange={(e) => update("dropoffRadius", e.target.value)}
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
            options={[
              { value: "", label: "Любой порт" },
              ...Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label })),
            ]}
            value={values.dropoffPortCode || ""}
            onChange={(e) => update("dropoffPortCode", e.target.value)}
          />
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Select
          label="Тип контейнера"
          options={[
            { value: "", label: "Все типы" },
            ...CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label })),
          ]}
          value={values.containerType || ""}
          onChange={(e) => update("containerType", e.target.value)}
        />
        <Input
          label="Вес от, кг"
          type="number"
          value={values.minWeight || ""}
          onChange={(e) => update("minWeight", e.target.value)}
        />
        <Input
          label="Вес до, кг"
          type="number"
          value={values.maxWeight || ""}
          onChange={(e) => update("maxWeight", e.target.value)}
        />
        <Select
          label="Опасный груз / ADR"
          options={[
            { value: "", label: "Не важно" },
            { value: "true", label: "Только опасный" },
            { value: "false", label: "Без опасного" },
          ]}
          value={values.dangerous || ""}
          onChange={(e) => update("dangerous", e.target.value)}
        />
        <Select
          label="Класс ADR"
          options={[{ value: "", label: "Все классы" }, ...ADR_CLASS_OPTIONS]}
          value={values.adrClass || ""}
          onChange={(e) => update("adrClass", e.target.value)}
          disabled={!adrEnabled}
        />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="Дата погрузки с"
          type="date"
          value={values.readyDateFrom || ""}
          onChange={(e) => update("readyDateFrom", e.target.value)}
          className="min-w-[160px]"
        />
        <Input
          label="Дата погрузки по"
          type="date"
          value={values.readyDateTo || ""}
          onChange={(e) => update("readyDateTo", e.target.value)}
          className="min-w-[160px]"
        />
        <Button type="button" variant="accent" onClick={handleSearch} className="gap-1.5">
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
