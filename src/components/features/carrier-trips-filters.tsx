"use client";

import { useState } from "react";
import { Input, Button } from "@/components/ui";
import { Search, RotateCcw } from "lucide-react";

export function CarrierTripsFilters({
  initialQuery,
  onApply,
  onReset,
}: {
  initialQuery: string;
  onApply: (q: string) => void;
  onReset: () => void;
}) {
  const [q, setQ] = useState(initialQuery);

  return (
    <div className="flex flex-wrap items-end gap-3">
      <Input
        label="Умный поиск"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="№ заявки, маршрут, водитель, транспорт, менеджер..."
        className="min-w-[280px] flex-1"
      />
      <Button type="button" onClick={() => onApply(q)} className="gap-1.5">
        <Search size={16} />
        Найти
      </Button>
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          setQ("");
          onReset();
        }}
        className="gap-1.5"
      >
        <RotateCcw size={14} />
        Сброс
      </Button>
    </div>
  );
}
