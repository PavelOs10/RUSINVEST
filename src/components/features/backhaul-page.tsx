"use client";

import { useEffect, useState } from "react";
import { Card, Badge, Button, LoadingSpinner } from "@/components/ui";
import { BACKHAUL_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { useRouter } from "next/navigation";

export function BackhaulPage({ role }: { role: "dispatcher" | "carrier" }) {
  const router = useRouter();
  const [suggestions, setSuggestions] = useState<Array<{
    id: string;
    status: string;
    score: number;
    suggestedPickupCity: string;
    suggestedDropoffCity: string;
    recommendationReason: string | null;
    estimatedMargin: unknown;
    baseTrip: { order: { orderNumber: string } };
    candidateOrder: { orderNumber: string; ratePrice: unknown };
  }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/backhaul")
      .then((r) => r.json())
      .then((data) => {
        setSuggestions(Array.isArray(data) ? data : []);
        setLoading(false);
      });
  }, []);

  async function handleAction(id: string, action: string) {
    await fetch("/api/backhaul", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    router.refresh();
    const res = await fetch("/api/backhaul");
    setSuggestions(await res.json());
  }

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Обратный груз</h1>
      <p className="text-muted-foreground">
        {role === "dispatcher"
          ? "Предложения по снижению пустого пробега после выгрузки"
          : "Доступные предложения обратной загрузки для ваших рейсов"}
      </p>

      {suggestions.length === 0 ? (
        <Card>
          <p className="text-muted-foreground text-center py-8">
            Предложений пока нет. Они появятся после выгрузки контейнера на рейсе.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {suggestions.map((s) => (
            <Card key={s.id}>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-semibold text-lg">
                    {s.suggestedPickupCity} → {s.suggestedDropoffCity}
                  </p>
                  <p className="text-sm text-muted-foreground mt-1">
                    Базовый рейс: {s.baseTrip.order.orderNumber} · Заявка: {s.candidateOrder.orderNumber}
                  </p>
                  <p className="text-sm text-muted-foreground mt-2">{s.recommendationReason}</p>
                  <div className="flex gap-4 mt-3 text-sm">
                    <span className="text-brand font-medium">Скор: {s.score}</span>
                    <span>Маржа: {formatCurrency(Number(s.estimatedMargin))}</span>
                    <span>Ставка: {formatCurrency(Number(s.candidateOrder.ratePrice))}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={s.status} label={BACKHAUL_STATUS_LABELS[s.status]} />
                  {s.status === "suggested" && role === "carrier" && (
                    <>
                      <Button size="sm" onClick={() => handleAction(s.id, "accept")}>Принять</Button>
                      <Button size="sm" variant="secondary" onClick={() => handleAction(s.id, "reject")}>Отклонить</Button>
                    </>
                  )}
                  {s.status === "suggested" && role === "dispatcher" && (
                    <Button size="sm" variant="outline" onClick={() => handleAction(s.id, "accept")}>Назначить</Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
