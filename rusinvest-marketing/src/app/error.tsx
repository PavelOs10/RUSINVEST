"use client";

import { useEffect } from "react";
import { BrandLogo } from "@/components/brand-logo";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[page-error]", error.digest || "unknown", error);
  }, [error]);

  return (
    <div className="mx-auto grid min-h-[70vh] max-w-2xl place-items-center px-5 text-center">
      <div>
        <BrandLogo className="mx-auto justify-center" />
        <h1 className="mt-8 font-display text-3xl font-semibold text-ink">Страница временно недоступна</h1>
        <p className="mt-3 text-sm text-ink-soft">Повторите запрос. Код ошибки: {error.digest || "не указан"}.</p>
        <button type="button" onClick={reset} className="btn-primary mt-6">
          Повторить
        </button>
      </div>
    </div>
  );
}
