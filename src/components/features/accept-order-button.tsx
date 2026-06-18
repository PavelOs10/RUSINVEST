"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Select, Input } from "@/components/ui";
import { formatCurrency } from "@/lib/utils";
import { isDriverAssignable } from "@/lib/driver-options";

type FleetData = {
  vehicles: Array<{
    id: string;
    displayName?: string | null;
    truckNumber: string;
    vehicleKind?: string;
  }>;
  drivers: Array<{
    id: string;
    fullName: string;
    status?: string;
    identityDocuments?: Array<{ documentType?: string; expiryDate?: string | Date | null }>;
  }>;
};

export function AcceptOrderButton({
  orderId,
  orderNumber,
  ratePrice,
  compact = false,
  label = "Принять перевозку",
}: {
  orderId: string;
  orderNumber?: string;
  ratePrice?: number;
  compact?: boolean;
  label?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsCode, setSmsCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [fleet, setFleet] = useState<FleetData | null>(null);
  const [driverId, setDriverId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [trailerId, setTrailerId] = useState("");

  const penaltyAmount = ratePrice && ratePrice > 0 ? Math.round(ratePrice * 0.2) : null;

  useEffect(() => {
    if (!open) return;
    fetch("/api/fleet")
      .then((r) => r.json())
      .then((d) => setFleet(d))
      .catch(() => setFleet({ vehicles: [], drivers: [] }));
  }, [open]);

  const trucks = fleet?.vehicles.filter((v) => v.vehicleKind !== "trailer") || [];
  const trailers = fleet?.vehicles.filter((v) => v.vehicleKind === "trailer") || [];
  const assignableDrivers =
    fleet?.drivers.filter((d) => isDriverAssignable(d)) || [];
  const displayNumber = orderNumber || orderId.slice(0, 8);

  async function accept() {
    setLoading(true);
    const res = await fetch(`/api/orders/${orderId}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        driverId: driverId || null,
        vehicleId: vehicleId || null,
        trailerId: trailerId || null,
        smsVerified: true,
      }),
    });
    const data = await res.json();
    if (res.ok) {
      setConfirmOpen(false);
      setSmsOpen(false);
      setOpen(false);
      router.push(`/carrier/trips/${data.tripId}`);
    } else {
      alert(data.error || "Не удалось принять заявку");
    }
    setLoading(false);
  }

  function startFlow(e: React.MouseEvent) {
    e.stopPropagation();
    setConfirmOpen(true);
  }

  function proceedToSms(e: React.MouseEvent) {
    e.stopPropagation();
    setConfirmOpen(false);
    setSmsOpen(true);
  }

  function verifySms(e: React.MouseEvent) {
    e.stopPropagation();
    if (smsCode.replace(/\D/g, "").length < 4) {
      alert("Введите 4-значный код из SMS");
      return;
    }
    setSmsOpen(false);
    setOpen(true);
  }

  return (
    <>
      <Button size={compact ? "sm" : "md"} onClick={startFlow}>
        {label}
      </Button>

      {confirmOpen && !smsOpen && !open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold">Подтверждение</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Вы уверены, что хотите взять рейс <strong>{displayNumber}</strong>? Груз будет закреплён за вами.
              При невыполнении условий заявки будут начислены штрафные санкции согласно УАТ (~20% от ставки).
            </p>
            {penaltyAmount != null && ratePrice != null && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 dark:bg-amber-500/10 dark:border-amber-500/30 px-4 py-3 text-sm">
                <p className="text-muted-foreground">Ставка: <strong className="text-foreground">{formatCurrency(ratePrice)}</strong></p>
                <p className="text-amber-800 dark:text-amber-300 font-semibold mt-1">
                  Штраф при срыве: ~{formatCurrency(penaltyAmount)} (20%)
                </p>
              </div>
            )}
            <div className="flex gap-2">
              <Button onClick={proceedToSms}>Продолжить</Button>
              <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
                Отмена
              </Button>
            </div>
          </div>
        </div>
      )}

      {smsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setSmsOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold">Подпись SMS-кодом</h3>
            <p className="text-sm text-muted-foreground">
              Для принятия заявки введите код из SMS. Это приравнивается к подписи и печати перевозчика (демо-режим).
            </p>
            <Input
              label="SMS-код"
              value={smsCode}
              onChange={(e) => setSmsCode(e.target.value)}
              placeholder="1234"
              maxLength={6}
            />
            <p className="text-xs text-muted-foreground">Демо: любой код из 4+ цифр</p>
            <div className="flex gap-2">
              <Button onClick={verifySms}>Подписать и продолжить</Button>
              <Button variant="secondary" onClick={() => setSmsOpen(false)}>
                Отмена
              </Button>
            </div>
          </div>
        </div>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-bold">Принять перевозку {displayNumber}</h3>
            <p className="text-sm text-muted-foreground">
              Выберите водителя и транспорт из сохранённого автопарка
            </p>
            <Select
              label="Водитель"
              options={[
                { value: "", label: "Не назначен" },
                ...assignableDrivers.map((d) => ({ value: d.id, label: d.fullName })),
              ]}
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
            />
            {assignableDrivers.length === 0 && (
              <p className="text-xs text-amber-600">Нет свободных водителей с действующими правами</p>
            )}
            <Select
              label="Тягач"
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
              <Button onClick={accept} disabled={loading}>
                {loading ? "Сохранение..." : "Подтвердить"}
              </Button>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Отмена
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
