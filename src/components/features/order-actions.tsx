"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { ORDER_STATUS_LABELS } from "@/lib/constants";

interface Props {
  order: {
    id: string;
    status: string;
    orderNumber: string;
    trips: Array<{ id: string; carrierCompanyId: string | null }>;
  };
  carriers: Array<{ id: string; companyName: string }>;
  role: string;
}

export function OrderDetailActions({ order, carriers, role }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [carrierId, setCarrierId] = useState("");

  async function updateStatus(status: string) {
    setLoading(true);
    await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    router.refresh();
    setLoading(false);
  }

  async function createTrip() {
    if (!carrierId) return;
    setLoading(true);
    await fetch("/api/trips", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id, carrierCompanyId: carrierId }),
    });
    router.refresh();
    setLoading(false);
  }

  if (role === "shipper" && order.status === "draft") {
    return (
      <Button onClick={() => updateStatus("new")} disabled={loading}>
        Отправить заявку
      </Button>
    );
  }

  if (role !== "dispatcher") return null;

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-border bg-surface-elevated p-4">
      {order.status === "new" && (
        <Button onClick={() => updateStatus("verified")} disabled={loading} size="sm">
          Подтвердить
        </Button>
      )}
      {order.status === "verified" && (
        <Button onClick={() => updateStatus("published")} disabled={loading} size="sm">
          Опубликовать
        </Button>
      )}
      {["verified", "published"].includes(order.status) && !order.trips.length && (
        <>
          <Select
            label="Перевозчик"
            options={[{ value: "", label: "Выберите..." }, ...carriers.map((c) => ({ value: c.id, label: c.companyName }))]}
            value={carrierId}
            onChange={(e) => setCarrierId(e.target.value)}
          />
          <Button onClick={createTrip} disabled={loading || !carrierId} size="sm">
            Назначить рейс
          </Button>
        </>
      )}
      <span className="text-sm text-muted-foreground ml-auto">
        Статус: {ORDER_STATUS_LABELS[order.status]}
      </span>
    </div>
  );
}
