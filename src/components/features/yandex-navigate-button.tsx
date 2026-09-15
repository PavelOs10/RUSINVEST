"use client";

import { Navigation } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

/**
 * Кнопка «Маршрут в Яндекс.Навигаторе» для водителя (P1, мобильный UX).
 * Пытается открыть приложение по схеме yandexnavi://, а если оно не установлено
 * (страница остаётся активной — блюр окна не происходит), через короткую паузу
 * откатывается на веб-версию Яндекс.Карт с тем же маршрутом.
 */
export function YandexNavigateButton({
  lat,
  lng,
  className,
}: {
  lat: number;
  lng: number;
  className?: string;
}) {
  function handleClick() {
    const naviUrl = `yandexnavi://build_route_on_map?lat_to=${lat}&lon_to=${lng}`;
    const webUrl = `https://yandex.ru/maps/?rtext=~${lat},${lng}&rtt=auto`;

    let fellBack = false;
    const fallback = () => {
      if (fellBack || document.hidden) return;
      fellBack = true;
      window.location.href = webUrl;
    };
    const timer = setTimeout(fallback, 900);
    window.addEventListener(
      "blur",
      () => {
        fellBack = true;
        clearTimeout(timer);
      },
      { once: true }
    );

    window.location.href = naviUrl;
  }

  return (
    <Button
      type="button"
      variant="secondary"
      size="lg"
      onClick={handleClick}
      className={cn("w-full gap-2 py-5 text-base sm:py-3 sm:text-sm", className)}
    >
      <Navigation size={18} />
      Маршрут в Яндекс.Навигаторе
    </Button>
  );
}
