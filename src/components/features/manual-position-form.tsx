"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Input } from "@/components/ui";

export function ManualPositionForm({ tripId }: { tripId: string }) {
  const router = useRouter();
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function send(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    const res = await fetch("/api/geo/locate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setMessage(data.error || "Не удалось зафиксировать точку");
      return;
    }
    setMessage("Точка записана как ручная подтверждённая, не как живая телематика");
    router.refresh();
  }

  return (
    <Card title="Ручная подтверждённая позиция">
      <p className="mb-3 text-xs text-muted-foreground">
        Если телематики нет — контрольная точка с источником и временем. Система не подставляет её как точную текущую позицию.
      </p>
      <div className="flex flex-wrap gap-3">
        <div className="w-36">
          <Input label="Широта" value={lat} onChange={(e) => setLat(e.target.value)} />
        </div>
        <div className="w-36">
          <Input label="Долгота" value={lng} onChange={(e) => setLng(e.target.value)} />
        </div>
        <div className="min-w-[180px] flex-1">
          <Input label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={busy}
          onClick={() => void send({ tripId, lat: Number(lat), lng: Number(lng), comment, manual: true })}
        >
          Зафиксировать координаты
        </Button>
        <Button
          size="sm"
          variant="secondary"
          disabled={busy}
          onClick={() => {
            if (!navigator.geolocation) {
              setMessage("Геолокация браузера недоступна");
              return;
            }
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                void send({
                  tripId,
                  lat: pos.coords.latitude,
                  lng: pos.coords.longitude,
                  comment,
                  manual: true,
                });
              },
              () => setMessage("Не удалось получить GPS")
            );
          }}
        >
          С устройства
        </Button>
      </div>
      {message && <p className="mt-2 text-sm text-muted-foreground">{message}</p>}
    </Card>
  );
}
