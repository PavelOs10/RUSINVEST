"use client";

import Link from "next/link";
import { ArrowRight, Settings } from "lucide-react";

/** Хаб интеграций: /carrier/integrations/glonass редиректит сюда. */
export const TRIP_ECONOMY_INTEGRATIONS_HREF = "/carrier/settings/integrations";

export function TripEconomyIntegrationsBanner({ className }: { className?: string }) {
  return (
    <div
      className={`flex overflow-hidden rounded-2xl border border-border bg-surface ${className || ""}`}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:gap-4">
        <div className="hidden shrink-0 border-r border-border pr-4 sm:block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logos/logo-dark.png" alt="РУСИНВЕСТ" className="h-9 w-auto" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-snug text-foreground">Расходы по рейсу — Автоматически!</p>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground">
            Подключите интеграции, и расходы на топливо, Платон, Автодор и сервисы будут добавляться в рейс без
            ручного ввода.
          </p>
        </div>
        <Link
          href={TRIP_ECONOMY_INTEGRATIONS_HREF}
          className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-brand px-3 py-2 text-xs font-semibold text-brand transition-colors hover:bg-brand/5"
        >
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-md border border-brand/40">
            <Settings size={12} />
          </span>
          Подключить интеграции
          <ArrowRight size={14} />
        </Link>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/trip-economy-banner-truck.png"
        alt=""
        className="hidden h-[92px] w-[168px] shrink-0 object-contain object-right lg:block"
      />
    </div>
  );
}
