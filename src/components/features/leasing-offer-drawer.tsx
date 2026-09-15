"use client";

import { useEffect, useState } from "react";
import { Calculator, Lock, MapPin, Scale, X } from "lucide-react";
import { Button } from "@/components/ui";
import { formatCurrency, cn } from "@/lib/utils";
import {
  LEASING_MULTI_PARTNER_NOTE,
  LEASING_PRELIMINARY_NOTE,
  formatAdvanceFrom,
  formatPaymentFrom,
  formatTermRange,
  leasingAvailabilityLabel,
  leasingConditionLabel,
  leasingKindBadgeLabel,
  type LeasingCatalogOffer,
} from "@/lib/leasing";
import { LeasingCalculator } from "./leasing-calculator";

export function LeasingOfferDrawer({
  offer,
  open,
  onClose,
  onApply,
  advancePct,
  termMonths,
  onAdvanceChange,
  onTermChange,
}: {
  offer: LeasingCatalogOffer | null;
  open: boolean;
  onClose: () => void;
  onApply: () => void;
  advancePct: number;
  termMonths: number;
  onAdvanceChange: (v: number) => void;
  onTermChange: (v: number) => void;
}) {
  const [photoIdx, setPhotoIdx] = useState(0);

  useEffect(() => {
    setPhotoIdx(0);
  }, [offer?.id]);

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open || !offer) return null;

  const photos = offer.photos.length ? offer.photos : offer.imageUrl ? [offer.imageUrl] : [];
  const current = photos[photoIdx] || photos[0];
  const inStock = offer.availabilityStatus === "in_stock" || offer.availabilityStatus === "limited";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button type="button" className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" onClick={onClose} aria-label="Закрыть" />
      <div className="relative flex h-full w-full max-w-[980px] flex-col bg-surface shadow-2xl">
        <header className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-surface-hover px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {leasingKindBadgeLabel(offer.vehicleKind)}
              </span>
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                  inStock ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                )}
              >
                {leasingAvailabilityLabel(offer.availabilityStatus)}
              </span>
            </div>
            <h2 className="mt-1 text-xl font-bold leading-tight">
              {offer.title}
              {offer.year ? <span className="ml-2 text-base font-medium text-muted-foreground">{offer.year}</span> : null}
            </h2>
            {offer.region && (
              <p className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin size={14} /> {offer.region}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-muted-foreground hover:bg-red-50 hover:text-red-600"
            title="Закрыть"
          >
            <X size={18} />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
            <div>
              <div className="overflow-hidden rounded-2xl bg-slate-100 dark:bg-slate-800">
                {current ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={current} alt={offer.title} className="h-64 w-full object-cover sm:h-80" />
                ) : (
                  <div className="flex h-64 items-center justify-center text-sm text-muted-foreground sm:h-80">
                    Фото появится после загрузки
                  </div>
                )}
              </div>
              {photos.length > 1 && (
                <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                  {photos.map((src, i) => (
                    <button
                      key={`${src}-${i}`}
                      type="button"
                      onClick={() => setPhotoIdx(i)}
                      className={cn(
                        "h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2",
                        i === photoIdx ? "border-brand" : "border-transparent opacity-80 hover:opacity-100"
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt="" className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}

              <div className="mt-5">
                <h3 className="mb-2 text-sm font-semibold">Характеристики</h3>
                <div className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border text-sm">
                  {offer.characteristics.map((row, i) => (
                    <div
                      key={`${row.label}-${i}`}
                      className={cn(
                        "flex justify-between gap-3 border-border px-3 py-2",
                        i % 2 === 0 ? "bg-surface" : "bg-surface-elevated",
                        "border-b last:border-b-0"
                      )}
                    >
                      <span className="text-muted-foreground">{row.label}</span>
                      <span className="text-right font-medium">{row.value}</span>
                    </div>
                  ))}
                </div>
                {offer.warrantyNotes && (
                  <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
                    Гарантия: {offer.warrantyNotes}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl border border-border p-4">
                {offer.price != null && (
                  <p className="text-2xl font-bold tracking-tight">{formatCurrency(offer.price)}</p>
                )}
                <p className="text-lg font-semibold text-brand">
                  {formatPaymentFrom(offer.monthlyPayment) || "Платёж по запросу"}
                </p>
                <p className="text-xs text-muted-foreground">предварительный расчёт · не оферта</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-3">
                  <div>
                    <dt className="text-muted-foreground">Аванс</dt>
                    <dd className="font-medium">{formatAdvanceFrom(offer.advanceFromPct)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Срок</dt>
                    <dd className="font-medium">{formatTermRange(offer.termMinMonths, offer.termMaxMonths)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">НДС</dt>
                    <dd className="font-medium">{offer.vatIncluded ? "Включён" : "Не включён"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Регион</dt>
                    <dd className="font-medium">{offer.region || "—"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Состояние</dt>
                    <dd className="font-medium">{leasingConditionLabel(offer.condition)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Наличие</dt>
                    <dd className="font-medium">{leasingAvailabilityLabel(offer.availabilityStatus)}</dd>
                  </div>
                </dl>
                {offer.partnerOffersAvailable && (
                  <p className="mt-3 flex items-start gap-1.5 text-[11px] leading-snug text-muted-foreground">
                    <Scale size={12} className="mt-0.5 shrink-0" />
                    {LEASING_MULTI_PARTNER_NOTE}
                  </p>
                )}
              </div>

              <div id="leasing-calculator">
                <LeasingCalculator
                  price={offer.price}
                  annualRatePercent={offer.calcRateAnnualPct}
                  residualValuePct={offer.residualValuePct}
                  minAdvancePct={offer.advanceFromPct}
                  minTermMonths={offer.termMinMonths}
                  maxTermMonths={offer.termMaxMonths}
                  advancePct={advancePct}
                  termMonths={termMonths}
                  onAdvanceChange={onAdvanceChange}
                  onTermChange={onTermChange}
                />
              </div>
            </div>
          </div>
        </div>

        <footer className="border-t border-border px-5 py-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Lock size={12} /> Ваши данные в безопасности и не передаются третьим лицам без согласия.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                onClick={() => document.getElementById("leasing-calculator")?.scrollIntoView({ behavior: "smooth", block: "center" })}
              >
                <Calculator size={16} /> Посчитать платёж
              </Button>
              <Button onClick={onApply}>Получить предложение по лизингу</Button>
            </div>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">{LEASING_PRELIMINARY_NOTE}</p>
        </footer>
      </div>
    </div>
  );
}
