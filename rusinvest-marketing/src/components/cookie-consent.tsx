"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { readConsent, subscribeConsent, writeConsent } from "@/lib/consent";

export function CookieConsent() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const sync = () => setVisible(readConsent() == null);
    const frame = requestAnimationFrame(sync);
    const unsubscribe = subscribeConsent(sync);
    return () => {
      cancelAnimationFrame(frame);
      unsubscribe();
    };
  }, []);

  if (!visible) return null;

  return (
    <aside
      role="dialog"
      aria-live="polite"
      aria-label="Согласие на аналитические cookie"
      className="fixed bottom-4 left-4 right-4 z-[100] mx-auto max-w-3xl border border-line bg-white p-4 shadow-2xl md:flex md:items-center md:gap-5"
    >
      <p className="text-sm leading-relaxed text-ink-soft">
        Технические cookie нужны для работы сайта и включены всегда. Яндекс Метрику подключаем только
        с вашего согласия. Это отдельное решение: оно не заменяет согласие на обработку персональных
        данных в формах и не влияет на возможность отправить заявку.{" "}
        <Link href="/privacy" className="text-brand underline">
          Подробнее
        </Link>
      </p>
      <div className="mt-3 flex shrink-0 gap-2 md:mt-0">
        <button
          type="button"
          onClick={() => writeConsent(false)}
          className="px-4 py-2 text-sm font-semibold text-ink-soft"
        >
          Только необходимые
        </button>
        <button
          type="button"
          onClick={() => writeConsent(true)}
          className="bg-brand px-4 py-2 text-sm font-semibold text-white"
        >
          Разрешить аналитику
        </button>
      </div>
    </aside>
  );
}
