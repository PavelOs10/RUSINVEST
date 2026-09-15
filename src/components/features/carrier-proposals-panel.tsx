"use client";

import { useEffect, useState } from "react";
import { Card, Button, Input } from "@/components/ui";
import { AcceptOrderButton } from "@/components/features/accept-order-button";
import { formatCurrency } from "@/lib/utils";

type ProposalOrder = {
  id: string;
  orderNumber: string;
  pickupCity: string;
  dropoffCity: string;
  ratePrice: unknown;
  assignments?: Array<{
    id: string;
    status: string;
    confirmationMethod?: string | null;
    proposedBy?: { fullName: string } | null;
  }>;
};

export function CarrierProposalsPanel() {
  const [orders, setOrders] = useState<ProposalOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");

  function load() {
    setLoading(true);
    fetch("/api/orders?scope=proposed")
      .then((r) => r.json())
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    load();
  }, []);

  async function reject(orderId: string) {
    if (reason.trim().length < 3) {
      setError("Укажите причину отказа");
      return;
    }
    setError("");
    const res = await fetch(`/api/orders/${orderId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reject", rejectReason: reason }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Не удалось отклонить");
      return;
    }
    setRejectingId(null);
    setReason("");
    load();
  }

  if (loading) return null;
  if (!orders.length) return null;

  return (
    <Card>
      <h2 className="text-sm font-semibold">Предложения РУСИНВЕСТ</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Подтверждение создаёт рейс. Пока предложение не подтверждено, активного рейса нет.
      </p>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      <ul className="mt-3 space-y-3">
        {orders.map((order) => {
          const proposed = order.assignments?.find((a) => a.status === "proposed");
          return (
            <li
              key={order.id}
              className="rounded-xl border border-border px-3 py-3 text-sm space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-brand">{order.orderNumber}</p>
                  <p className="text-muted-foreground">
                    {order.pickupCity} → {order.dropoffCity}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {proposed?.proposedBy?.fullName
                      ? `Инициатор: ${proposed.proposedBy.fullName}`
                      : "Предложение РУСИНВЕСТ"}
                    {" · "}
                    {Number(order.ratePrice).toLocaleString("ru-RU")} ₽
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <AcceptOrderButton orderId={order.id} orderNumber={order.orderNumber} compact label="Подтвердить" />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setRejectingId(order.id);
                      setError("");
                    }}
                  >
                    Отклонить
                  </Button>
                </div>
              </div>
              {rejectingId === order.id && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Input
                    label="Причина отказа"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Почему не берёте заявку"
                  />
                  <Button size="sm" onClick={() => reject(order.id)}>
                    Отправить отказ
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
