"use client";

import { Input, Select, Button } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import {
  CONTAINER_TYPES_DETAILED,
  NOVOROSSIYSK_PORTS,
  ORDER_DIRECTION_OPTIONS,
} from "@/lib/order-options";
import { RotateCcw } from "lucide-react";

export function OrderFilters({
  values,
  onChange,
  onReset,
}: {
  values: Record<string, string>;
  onChange: (key: string, value: string) => void;
  onReset: () => void;
  compact?: boolean;
}) {
  const hasActiveFilters = Object.values(values).some(Boolean);

  return (
    <div className="flex flex-wrap items-end gap-2">
      <Select
        label="Порт"
        options={[
          { value: "", label: "Все порты" },
          ...Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label })),
        ]}
        value={values.portCode || ""}
        onChange={(e) => onChange("portCode", e.target.value)}
        className="min-w-[110px]"
      />
      <Select
        label="Направление"
        options={ORDER_DIRECTION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        value={values.orderDirection || ""}
        onChange={(e) => onChange("orderDirection", e.target.value)}
        className="min-w-[150px]"
      />
      <CityAutocomplete
        label="Город погрузки"
        value={values.pickupCity || ""}
        onChange={(v) => onChange("pickupCity", v)}
        className="min-w-[150px]"
      />
      <CityAutocomplete
        label="Город выгрузки"
        value={values.dropoffCity || ""}
        onChange={(v) => onChange("dropoffCity", v)}
        className="min-w-[150px]"
      />
      <Select
        label="Тип контейнера"
        options={[
          { value: "", label: "Все типы" },
          ...CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label })),
        ]}
        value={values.containerType || ""}
        onChange={(e) => onChange("containerType", e.target.value)}
        className="min-w-[140px]"
      />
      <Select
        label="Опасный груз"
        options={[
          { value: "", label: "Не важно" },
          { value: "true", label: "Только опасный" },
          { value: "false", label: "Без опасного" },
        ]}
        value={values.dangerous || ""}
        onChange={(e) => onChange("dangerous", e.target.value)}
        className="min-w-[130px]"
      />
      <Input
        label="Вес от, т"
        type="number"
        step="0.1"
        min="0"
        value={values.minWeight ? String(Number(values.minWeight) / 1000) : ""}
        onChange={(e) => onChange("minWeight", e.target.value ? String(Number(e.target.value) * 1000) : "")}
        className="min-w-[100px]"
      />
      <Input
        label="Вес до, т"
        type="number"
        step="0.1"
        min="0"
        value={values.maxWeight ? String(Number(values.maxWeight) / 1000) : ""}
        onChange={(e) => onChange("maxWeight", e.target.value ? String(Number(e.target.value) * 1000) : "")}
        className="min-w-[100px]"
      />
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onReset}
        disabled={!hasActiveFilters}
        className="gap-1.5 mb-0.5"
      >
        <RotateCcw size={14} />
        Сбросить
      </Button>
    </div>
  );
}
