"use client";

import { useState } from "react";
import { Input, Select, Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { CONTAINER_TYPES_DETAILED, ORDER_DIRECTION_OPTIONS } from "@/lib/order-options";
import { Search, RotateCcw } from "lucide-react";

export function ShipperOrdersFilters({
  initialValues,
  onApply,
  onReset,
}: {
  initialValues: Record<string, string>;
  onApply: (values: Record<string, string>) => void;
  onReset: () => void;
}) {
  const [values, setValues] = useState(initialValues);

  function update(key: string, value: string) {
    setValues((v) => ({ ...v, [key]: value }));
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Input
          label="Умный поиск"
          value={values.q || ""}
          onChange={(e) => update("q", e.target.value)}
          placeholder="№ заявки, маршрут, груз, линия, контейнер, статус..."
          className="min-w-[280px] flex-1"
        />
        <CityAutocomplete
          label="Город погрузки"
          value={values.pickupCity || ""}
          onChange={(v) => update("pickupCity", v)}
          className="min-w-[160px]"
        />
        <CityAutocomplete
          label="Город выгрузки"
          value={values.dropoffCity || ""}
          onChange={(v) => update("dropoffCity", v)}
          className="min-w-[160px]"
        />
        <Select
          label="Контейнер"
          options={[
            { value: "", label: "Все" },
            ...CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label.split("—")[0].trim() })),
          ]}
          value={values.containerType || ""}
          onChange={(e) => update("containerType", e.target.value)}
          className="min-w-[140px]"
        />
        <Select
          label="Направление"
          options={ORDER_DIRECTION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={values.orderDirection || ""}
          onChange={(e) => update("orderDirection", e.target.value)}
          className="min-w-[170px]"
        />
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <DateInput
          label="Дата погрузки"
          value={values.readyDateFrom || ""}
          onChange={(e) => update("readyDateFrom", e.target.value)}
          className="min-w-[150px]"
        />
        <Input
          label="Вес от, т"
          type="number"
          step="0.1"
          min="0"
          value={values.minWeight ? String(Number(values.minWeight) / 1000) : ""}
          onChange={(e) => update("minWeight", e.target.value ? String(Number(e.target.value) * 1000) : "")}
          className="min-w-[110px]"
        />
        <Input
          label="Вес до, т"
          type="number"
          step="0.1"
          min="0"
          value={values.maxWeight ? String(Number(values.maxWeight) / 1000) : ""}
          onChange={(e) => update("maxWeight", e.target.value ? String(Number(e.target.value) * 1000) : "")}
          className="min-w-[110px]"
        />
        <Button type="button" onClick={() => onApply(values)} className="gap-1.5">
          <Search size={16} />
          Применить
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            setValues({});
            onReset();
          }}
          className="gap-1.5"
        >
          <RotateCcw size={14} />
          Сброс
        </Button>
      </div>
    </div>
  );
}
