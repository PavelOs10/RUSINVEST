"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Ticket } from "lucide-react";
import { Button } from "@/components/ui";

type Hint =
  | { needed: false; tripId: string }
  | {
      needed: true;
      tripId: string;
      tripNumber: string;
      vehicleId: string | null;
      vehiclePlate: string | null;
      driverId: string | null;
      driverName: string | null;
      trailerId: string | null;
      existing: { id: string; passNumber: string; validTo: string; status: string } | null;
    };

export function TripPortPassBanner({ tripId, hrefBase = "/carrier/fleet/port-pass" }: { tripId: string; hrefBase?: string }) {
  const [hint, setHint] = useState<Hint | null>(null);

  useEffect(() => {
    fetch(`/api/port-passes/context?hint=1&tripId=${encodeURIComponent(tripId)}`)
      .then((r) => r.json())
      .then((j) => setHint(j.hint || null))
      .catch(() => undefined);
  }, [tripId]);

  if (!hint || !hint.needed) return null;

  if (hint.existing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
        <p>
          Для этого рейса уже есть действующий пропуск <b>{hint.existing.passNumber}</b>. Новый заказ не обязателен.
        </p>
        <Link href={`${hrefBase}?id=${hint.existing.id}`}>
          <Button variant="secondary" size="sm">
            Открыть пропуск
          </Button>
        </Link>
      </div>
    );
  }

  const params = new URLSearchParams({ order: "1", tripId: hint.tripId });
  if (hint.vehicleId) params.set("vehicleId", hint.vehicleId);
  if (hint.driverId) params.set("driverId", hint.driverId);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
      <div className="flex items-start gap-2">
        <Ticket size={18} className="mt-0.5 shrink-0" />
        <p>
          Для рейса {hint.tripNumber} нужен пропуск в порт/терминал
          {hint.vehiclePlate ? `, у ТС ${hint.vehiclePlate} действующего пропуска нет` : ""}.
          {hint.driverName ? ` Водитель ${hint.driverName} и ТС подставятся в заявку.` : ""}
        </p>
      </div>
      <Link href={`${hrefBase}?${params}`}>
        <Button size="sm">Заказать пропуск</Button>
      </Link>
    </div>
  );
}
