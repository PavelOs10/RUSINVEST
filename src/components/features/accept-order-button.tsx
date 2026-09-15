"use client";

import { useState } from "react";
import { Button } from "@/components/ui";

export function AcceptOrderButton({
  orderId,
  orderNumber,
  compact = false,
  label = "Откликнуться",
}: {
  orderId: string;
  orderNumber?: string;
  ratePrice?: number;
  compact?: boolean;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const displayNumber = orderNumber || orderId.slice(0, 8);

  async function respond() {
    setLoading(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/accept`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Не удалось отправить отклик");
        return;
      }
      setSent(true);
    } catch {
      alert("Ошибка соединения. Повторите отправку.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <Button size={compact ? "sm" : "md"} onClick={(event) => { event.stopPropagation(); setOpen(true); }}>
        {sent ? "Отклик отправлен" : label === "Взять заявку" ? "Откликнуться" : label}
      </Button>
      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={() => setOpen(false)}>
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-surface p-6 shadow-xl" onClick={(event) => event.stopPropagation()}>
            {sent ? (
              <>
                <h3 className="text-lg font-bold">Отклик отправлен</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Диспетчер РУСИНВЕСТ проверит компанию, транспорт и водителя. Рейс появится только после подтверждения назначения.
                </p>
                <Button onClick={() => setOpen(false)}>Понятно</Button>
              </>
            ) : (
              <>
                <h3 className="text-lg font-bold">Отклик на заявку {displayNumber}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">
                  Вы подтверждаете готовность выполнить перевозку на опубликованных условиях. Это действие не назначает вас на рейс автоматически.
                </p>
                <div className="flex gap-2">
                  <Button onClick={respond} disabled={loading}>{loading ? "Отправляем..." : "Отправить отклик"}</Button>
                  <Button variant="secondary" onClick={() => setOpen(false)} disabled={loading}>Отмена</Button>
                </div>
              </>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
