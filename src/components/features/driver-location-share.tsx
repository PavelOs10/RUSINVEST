"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, Button } from "@/components/ui";

export function DriverLocationShare({ tripId }: { tripId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState(false);

  async function send(lat?: number, lng?: number) {
    const res = await fetch("/api/geo/locate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId, lat, lng }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "Не удалось отправить местоположение");
    return data as { lat: number; lng: number; label?: string };
  }

  function handleClick() {
    setBusy(true);
    setError(false);
    setMessage(null);

    const finish = (ok: boolean, text: string) => {
      setError(!ok);
      setMessage(text);
      setBusy(false);
      if (ok) router.refresh();
    };

    const fallbackByIp = async () => {
      try {
        const data = await send();
        finish(true, data.label ? `Местоположение обновлено: ${data.label}` : "Местоположение обновлено");
      } catch (e) {
        finish(false, e instanceof Error ? e.message : "Ошибка");
      }
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const data = await send(pos.coords.latitude, pos.coords.longitude);
            finish(true, data.label ? `Местоположение обновлено: ${data.label}` : "Местоположение обновлено");
          } catch (e) {
            finish(false, e instanceof Error ? e.message : "Ошибка");
          }
        },
        () => {
          // GPS недоступен/запрещён — пробуем определить по IP (Локатор Яндекса)
          fallbackByIp();
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
      );
    } else {
      fallbackByIp();
    }
  }

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium text-foreground">Моё местоположение</p>
          <p className="text-sm text-muted-foreground">
            Отправьте координаты диспетчеру — они появятся на карте рейса
          </p>
          {message && (
            <p className={`mt-1 text-sm ${error ? "text-red-500" : "text-emerald-600 dark:text-emerald-400"}`}>
              {message}
            </p>
          )}
        </div>
        <Button onClick={handleClick} disabled={busy}>
          {busy ? "Определяем…" : "Отправить местоположение"}
        </Button>
      </div>
    </Card>
  );
}
