"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Select } from "@/components/ui";

type FleetData = {
  vehicles: Array<{
    id: string;
    displayName?: string | null;
    truckNumber: string;
    vehicleKind?: string;
  }>;
  drivers: Array<{ id: string; fullName: string }>;
};

export function AcceptOrderButton({
  orderId,
  compact = false,
  label = "Принять перевозку",
}: {
  orderId: string;
  compact?: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [fleet, setFleet] = useState<FleetData | null>(null);
  const [driverId, setDriverId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [trailerId, setTrailerId] = useState("");

  useEffect(() => {
    if (!open) return;
    fetch("/api/fleet")
      .then((r) => r.json())
      .then((d) => setFleet(d))
      .catch(() => setFleet({ vehicles: [], drivers: [] }));
  }, [open]);

  const trucks = fleet?.vehicles.filter((v) => v.vehicleKind !== "trailer") || [];
  const trailers = fleet?.vehicles.filter((v) => v.vehicleKind === "trailer") || [];

  async function accept() {
    setLoading(true);
    const res = await fetch(`/api/orders/${orderId}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        driverId: driverId || null,
        vehicleId: vehicleId || null,
        trailerId: trailerId || null,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setOpen(false);
      router.push(`/carrier/trips/${data.tripId}`);
    } else {
      alert(data.error || "Не удалось принять заявку");
    }
    setLoading(false);
  }

  return (
    <>
      <Button
        size={compact ? "sm" : "md"}
        variant="accent"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {label}
      </Button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold">Принять перевозку</h3>
            <p className="text-sm text-muted-foreground">
              Выберите водителя и транспорт из сохранённого автопарка
            </p>
            <Select
              label="Водитель"
              options={[
                { value: "", label: "Не назначен" },
                ...(fleet?.drivers.map((d) => ({ value: d.id, label: d.fullName })) || []),
              ]}
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
            />
            <Select
              label="Автомобиль"
              options={[
                { value: "", label: "Не назначен" },
                ...trucks.map((v) => ({
                  value: v.id,
                  label: String(v.displayName || v.truckNumber),
                })),
              ]}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
            />
            <Select
              label="Прицеп"
              options={[
                { value: "", label: "Не назначен" },
                ...trailers.map((v) => ({
                  value: v.id,
                  label: String(v.displayName || v.truckNumber),
                })),
              ]}
              value={trailerId}
              onChange={(e) => setTrailerId(e.target.value)}
            />
            <div className="flex gap-2 pt-2">
              <Button variant="accent" onClick={accept} disabled={loading}>
                {loading ? "Сохранение..." : "Подтвердить"}
              </Button>
              <Button variant="secondary" onClick={() => setOpen(false)}>Отмена</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
