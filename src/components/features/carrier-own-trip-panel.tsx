"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui";
import { PAYMENT_STATUS_LABELS } from "@/lib/constants";

export function CarrierOwnTripPanel({
  tripId,
  paymentStatus,
}: {
  tripId: string;
  paymentStatus: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function togglePayment(action: "mark_paid" | "unmark_paid") {
    setLoading(true);
    await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId, action }),
    });
    router.refresh();
    setLoading(false);
  }

  const isPaid = paymentStatus === "paid";

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-elevated p-4">
      <div className="text-sm text-muted-foreground">
        Статус оплаты: <span className="font-medium text-foreground">{PAYMENT_STATUS_LABELS[paymentStatus] || paymentStatus}</span>
      </div>
      {!isPaid ? (
        <Button size="sm" onClick={() => togglePayment("mark_paid")} disabled={loading}>
          Отметить оплату
        </Button>
      ) : (
        <Button size="sm" variant="secondary" onClick={() => togglePayment("unmark_paid")} disabled={loading}>
          Отменить оплату
        </Button>
      )}
    </div>
  );
}
