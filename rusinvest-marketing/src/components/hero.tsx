"use client";

import { useEffect, useState } from "react";
import {
  Anchor,
  ArrowRight,
  Check,
  CircleDot,
  MapPin,
  Package,
  Truck,
} from "lucide-react";
import { APP_REGISTER_URL } from "@/lib/api";
import { goals, trackGoal } from "@/lib/metrika";
import { appendUtm, getStoredUtm } from "@/lib/utm";
import { getMarqueeLocations } from "@/data/locations";
import { RouteVisualization } from "@/components/route-visualization";

const POSITIONING =
  "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.";

const MARQUEE = getMarqueeLocations();

export function Hero() {
  const [shipperHref, setShipperHref] = useState(`${APP_REGISTER_URL}?role=shipper&source=hero_shipper`);
  const [carrierHref, setCarrierHref] = useState(`${APP_REGISTER_URL}?role=carrier&source=hero_carrier`);

  useEffect(() => {
    const utm = getStoredUtm();
    const frame = requestAnimationFrame(() => {
      setShipperHref(appendUtm(`${APP_REGISTER_URL}?role=shipper&source=hero_shipper`, utm));
      setCarrierHref(appendUtm(`${APP_REGISTER_URL}?role=carrier&source=hero_carrier`, utm));
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  const onRegisterClick = (role: "shipper" | "carrier", source: string) => {
    trackGoal(goals.startRegistration, { role, source });
  };

  return (
    <section className="noise relative flex min-h-[100svh] flex-col overflow-hidden bg-surface pt-[4.5rem] text-ink">
      <div
        className="absolute inset-x-0 bottom-0 top-[42%] z-0 lg:inset-y-0 lg:left-[30%] lg:right-0"
        style={{
          maskImage: "linear-gradient(to bottom, transparent 0%, black 24%, black 100%)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent 0%, black 24%, black 100%)",
        }}
      >
        <RouteVisualization />
      </div>
      <div className="pointer-events-none absolute inset-0 z-[1] hidden bg-[linear-gradient(90deg,#f7f5ef_0%,rgba(247,245,239,.98)_22%,rgba(247,245,239,.72)_36%,transparent_48%)] lg:block" />
      <div className="pointer-events-none absolute -left-20 top-10 z-[1] h-72 w-72 rounded-full bg-[#f0d3bd]/40 blur-3xl" />

      <div className="hero-content pointer-events-none relative z-10 mx-auto flex w-full flex-1 max-w-[88rem] items-start px-5 pb-32 pt-8 sm:pb-40 md:px-8 md:pb-48 md:pt-12 lg:items-center lg:px-12 lg:pb-10 lg:pt-6">
        <div className="pointer-events-auto max-w-[37rem]">
          <div className="animate-fade-up inline-flex items-center gap-2 border border-brand/20 bg-white/70 px-3 py-2 text-[0.66rem] font-bold uppercase tracking-[0.16em] text-brand shadow-sm backdrop-blur">
            <CircleDot className="h-3.5 w-3.5" />
            Цифровой экспедитор
          </div>
          <h1 className="hero-title animate-fade-up-delay-1 mt-6 font-display text-[3.1rem] font-semibold leading-[0.92] tracking-[-0.065em] sm:text-6xl md:text-7xl lg:text-[5.2rem]">
            Контейнерная логистика.
            <span className="relative block text-brand">
              В новом ритме.
              <svg className="absolute -bottom-3 left-0 w-[82%]" viewBox="0 0 500 18" fill="none" aria-hidden>
                <path d="M3 12C122 2 305 2 497 8" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
              </svg>
            </span>
          </h1>
          <p className="hero-description animate-fade-up-delay-2 mt-8 max-w-lg text-base leading-relaxed text-ink-soft md:text-lg">
            {POSITIONING}
          </p>

          <div className="hero-actions animate-fade-up-delay-3 mt-8 flex flex-col gap-3 sm:flex-row">
            <a
              href={shipperHref}
              onClick={() => onRegisterClick("shipper", "hero_shipper")}
              className="btn-primary min-h-14 px-6 text-[0.92rem]"
            >
              <Package className="h-5 w-5" />
              Разместить груз
              <ArrowRight className="h-4 w-4" />
            </a>
            <a
              href={carrierHref}
              onClick={() => onRegisterClick("carrier", "hero_carrier")}
              className="inline-flex min-h-14 items-center justify-center gap-2 border border-ink/20 bg-white/60 px-6 text-[0.92rem] font-semibold text-ink transition hover:border-ink hover:bg-white"
            >
              <Truck className="h-5 w-5" />
              Найти груз
            </a>
          </div>

          <div className="hero-benefits mt-9 flex flex-wrap gap-x-6 gap-y-3 text-xs font-semibold text-ink-soft">
            {["Проверка компаний", "Настраиваемый тариф", "Документы онлайн"].map((item) => (
              <span key={item} className="inline-flex items-center gap-2">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-brand/10 text-brand">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                {item}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="relative z-10 shrink-0 border-y border-line bg-white/55 py-4 backdrop-blur">
        <div className="marquee group overflow-hidden">
          <div className="marquee-track flex items-center group-hover:[animation-play-state:paused] group-focus-within:[animation-play-state:paused]">
            <div className="flex shrink-0 items-center">
              {MARQUEE.map((location) => (
                <div key={location.id} className="flex items-center">
                  <span className="px-7 font-display text-xs font-semibold tracking-[0.15em] text-ink/55">
                    {location.marqueeLabel}
                  </span>
                  {location.type === "port" ? (
                    <Anchor className="h-3.5 w-3.5 text-brand" aria-hidden />
                  ) : (
                    <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden />
                  )}
                </div>
              ))}
            </div>
            <div className="flex shrink-0 items-center" aria-hidden="true">
              {MARQUEE.map((location) => (
                <div key={`copy-${location.id}`} className="flex items-center">
                  <span className="px-7 font-display text-xs font-semibold tracking-[0.15em] text-ink/55">
                    {location.marqueeLabel}
                  </span>
                  {location.type === "port" ? (
                    <Anchor className="h-3.5 w-3.5 text-brand" />
                  ) : (
                    <MapPin className="h-3.5 w-3.5 text-brand" />
                  )}
                </div>
              ))}
            </div>
          </div>
          <div className="marquee-static hidden flex-wrap items-center justify-center gap-x-6 gap-y-2 px-4">
            {MARQUEE.map((location) => (
              <span key={`static-${location.id}`} className="inline-flex items-center gap-2 font-display text-xs font-semibold tracking-[0.12em] text-ink/55">
                {location.type === "port" ? (
                  <Anchor className="h-3.5 w-3.5 text-brand" aria-hidden />
                ) : (
                  <MapPin className="h-3.5 w-3.5 text-brand" aria-hidden />
                )}
                {location.marqueeLabel}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
