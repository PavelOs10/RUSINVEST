"use client";

import { MapPin } from "lucide-react";
import { Button } from "@/components/ui";
import { formatCurrency } from "@/lib/utils";
import {
  formatPaymentFrom,
  leasingAvailabilityLabel,
  leasingConditionLabel,
  leasingKindBadgeLabel,
  type LeasingCatalogOffer,
} from "@/lib/leasing";

export function LeasingOfferCard({
  offer,
  onOpen,
  onApply,
}: {
  offer: LeasingCatalogOffer;
  onOpen: () => void;
  onApply: () => void;
}) {
  const photo = offer.photos[0] || offer.imageUrl;
  const inStock = offer.availabilityStatus === "in_stock" || offer.availabilityStatus === "limited";

  return (
    <article className="group flex flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition hover:border-brand/35 hover:shadow-md">
      <button type="button" onClick={onOpen} className="text-left">
        <div className="relative h-44 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900">
          {photo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo}
              alt={offer.title}
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
              Фото появится после загрузки
            </div>
          )}
          <span className="absolute left-3 top-3 rounded-lg bg-black/65 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-sm">
            {leasingKindBadgeLabel(offer.vehicleKind)}
          </span>
          <span
            className={`absolute right-3 top-3 rounded-lg px-2 py-0.5 text-[11px] font-semibold backdrop-blur-sm ${
              inStock ? "bg-emerald-500/90 text-white" : "bg-slate-700/80 text-white"
            }`}
          >
            {leasingAvailabilityLabel(offer.availabilityStatus)}
          </span>
        </div>
        <div className="space-y-2 px-4 pt-3">
          <div>
            <h3 className="text-base font-semibold leading-tight">{offer.title}</h3>
            <p className="text-xs text-muted-foreground">
              {[offer.year ? `${offer.year} г.` : null, offer.condition ? leasingConditionLabel(offer.condition) : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          {offer.keySpecs.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {offer.keySpecs.map((spec) => (
                <span
                  key={spec}
                  className="rounded-md bg-surface-hover px-1.5 py-0.5 text-[11px] leading-snug text-muted-foreground"
                >
                  {spec}
                </span>
              ))}
            </div>
          )}
          {offer.region && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <MapPin size={12} /> {offer.region}
            </p>
          )}
          <div>
            {offer.price != null && (
              <p className="text-lg font-bold tracking-tight">{formatCurrency(offer.price)}</p>
            )}
            <p className="text-sm font-semibold text-brand">
              {formatPaymentFrom(offer.monthlyPayment) || "Платёж по запросу"}
            </p>
            <p className="text-[11px] text-muted-foreground">предварительный расчёт</p>
          </div>
        </div>
      </button>
      <div className="mt-auto p-4 pt-2">
        <Button className="w-full" onClick={onApply}>
          Получить предложение по лизингу
        </Button>
      </div>
    </article>
  );
}
