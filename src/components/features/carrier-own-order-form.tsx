"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Input, Select } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";

type FleetOption = { id: string; label: string };

export function CarrierOwnOrderForm({
  vehicles,
  drivers,
  tripId,
  initial,
}: {
  vehicles: FleetOption[];
  drivers: FleetOption[];
  tripId?: string;
  initial?: {
    externalCustomerName?: string | null;
    externalCustomerPhone?: string | null;
    externalCustomerInn?: string | null;
    pickupCity?: string;
    pickupAddress?: string;
    dropoffCity?: string;
    dropoffAddress?: string;
    readyDate?: string | Date;
    ratePrice?: number | string;
    paymentTerms?: string | null;
    cargoName?: string | null;
    assignedVehicleId?: string | null;
    assignedDriverId?: string | null;
  };
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    externalCustomerName: initial?.externalCustomerName || "",
    externalCustomerPhone: initial?.externalCustomerPhone || "",
    externalCustomerInn: initial?.externalCustomerInn || "",
    pickupCity: initial?.pickupCity || "",
    pickupAddress: initial?.pickupAddress || "",
    dropoffCity: initial?.dropoffCity || "",
    dropoffAddress: initial?.dropoffAddress || "",
    readyDate: initial?.readyDate
      ? new Date(initial.readyDate).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10),
    ratePrice: initial?.ratePrice != null ? String(initial.ratePrice) : "",
    paymentTerms: initial?.paymentTerms || "",
    cargoName: initial?.cargoName || "",
    assignedVehicleId: initial?.assignedVehicleId || "",
    assignedDriverId: initial?.assignedDriverId || "",
  });

  function setField(key: keyof typeof form, value: string) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    const url = tripId ? `/api/carrier-own-orders/${tripId}` : "/api/carrier-own-orders";
    const res = await fetch(url, {
      method: tripId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        ratePrice: Number(form.ratePrice),
        assignedVehicleId: form.assignedVehicleId || null,
        assignedDriverId: form.assignedDriverId || null,
      }),
    });

    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error || "Не удалось сохранить заявку");
      return;
    }

    router.push(`/carrier/trips/${data.id || tripId}?journal=own`);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Заказчик *"
          value={form.externalCustomerName}
          onChange={(e) => setField("externalCustomerName", e.target.value)}
          required
        />
        <Input
          label="Телефон заказчика"
          value={form.externalCustomerPhone}
          onChange={(e) => setField("externalCustomerPhone", e.target.value)}
        />
        <Input
          label="ИНН заказчика"
          value={form.externalCustomerInn}
          onChange={(e) => setField("externalCustomerInn", e.target.value)}
        />
        <Input
          label="Груз"
          value={form.cargoName}
          onChange={(e) => setField("cargoName", e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Город погрузки *"
          value={form.pickupCity}
          onChange={(e) => setField("pickupCity", e.target.value)}
          required
        />
        <Input
          label="Адрес погрузки"
          value={form.pickupAddress}
          onChange={(e) => setField("pickupAddress", e.target.value)}
        />
        <Input
          label="Город выгрузки *"
          value={form.dropoffCity}
          onChange={(e) => setField("dropoffCity", e.target.value)}
          required
        />
        <Input
          label="Адрес выгрузки"
          value={form.dropoffAddress}
          onChange={(e) => setField("dropoffAddress", e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <DateInput
          label="Дата погрузки"
          value={form.readyDate}
          onChange={(e) => setField("readyDate", e.target.value)}
        />
        <Input
          label="Ставка, ₽ *"
          type="number"
          min="1"
          value={form.ratePrice}
          onChange={(e) => setField("ratePrice", e.target.value)}
          required
        />
        <Input
          label="Условия оплаты"
          value={form.paymentTerms}
          onChange={(e) => setField("paymentTerms", e.target.value)}
        />
        <Select
          label="Водитель"
          options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.label }))]}
          value={form.assignedDriverId}
          onChange={(e) => setField("assignedDriverId", e.target.value)}
        />
        <Select
          label="ТС"
          options={[{ value: "", label: "—" }, ...vehicles.map((v) => ({ value: v.id, label: v.label }))]}
          value={form.assignedVehicleId}
          onChange={(e) => setField("assignedVehicleId", e.target.value)}
        />
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-3">
        <Button type="submit" disabled={loading}>
          {tripId ? "Сохранить изменения" : "Создать заявку"}
        </Button>
        <Button type="button" variant="secondary" onClick={() => router.back()}>
          Отмена
        </Button>
      </div>
    </form>
  );
}
