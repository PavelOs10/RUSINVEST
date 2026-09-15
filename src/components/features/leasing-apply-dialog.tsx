"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { cn, formatCurrency } from "@/lib/utils";
import { maskPhoneInput } from "@/lib/formatters";
import {
  calculateLeasingPayment,
  leasingAvailabilityLabel,
  type LeasingCatalogOffer,
} from "@/lib/leasing";
import { LeasingCalculator } from "./leasing-calculator";

export function LeasingApplyDialog({
  offer,
  open,
  onClose,
  advancePct,
  termMonths,
  companyName,
  fullName,
  phone,
  email,
}: {
  offer: LeasingCatalogOffer | null;
  open: boolean;
  onClose: () => void;
  advancePct: number;
  termMonths: number;
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  const router = useRouter();
  const [adv, setAdv] = useState(advancePct);
  const [term, setTerm] = useState(termMonths);
  const [contactName, setContactName] = useState(fullName);
  const [contactPhone, setContactPhone] = useState(maskPhoneInput(phone));
  const [contactEmail, setContactEmail] = useState(email);
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [doneId, setDoneId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setAdv(advancePct);
    setTerm(termMonths);
    setContactName(fullName);
    setContactPhone(maskPhoneInput(phone));
    setContactEmail(email);
    setConsent(false);
    setError("");
    setDoneId(null);
  }, [open, offer?.id, advancePct, termMonths, fullName, phone, email]);

  async function submit() {
    if (!offer) return;
    if (!consent) {
      setError("Подтвердите согласие на обработку персональных данных");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/leasing-applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leasingOfferId: offer.id,
        advancePct: adv,
        termMonths: term,
        desiredPayment:
          offer.price != null
            ? calculateLeasingPayment({
                price: offer.price,
                advancePct: adv,
                termMonths: term,
                annualRatePercent: offer.calcRateAnnualPct,
                residualValuePct: offer.residualValuePct,
              })?.monthlyPayment ?? offer.monthlyPayment
            : offer.monthlyPayment,
        contactName,
        contactPhone,
        contactEmail,
        consentPersonal: true,
        city: offer.region,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось отправить заявку");
      return;
    }
    setDoneId(json.application?.id || "ok");
  }

  function handleClose() {
    setDoneId(null);
    setError("");
    setConsent(false);
    onClose();
  }

  const photo = offer?.photos[0] || offer?.imageUrl || null;
  const inStock =
    offer?.availabilityStatus === "in_stock" || offer?.availabilityStatus === "limited";

  return (
    <DialogModal
      open={open}
      onClose={handleClose}
      title={doneId ? "Заявка создана" : "Получить предложение по лизингу"}
      width={680}
      footer={
        doneId ? (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={handleClose}>
              Остаться в каталоге
            </Button>
            <Button onClick={() => router.push(`/carrier/financing/leasing-apps?id=${doneId}`)}>
              Открыть кабинет сделки
            </Button>
          </div>
        ) : (
          <>
            <Button variant="secondary" onClick={handleClose}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={saving || !offer}>
              {saving ? "Отправка…" : "Отправить заявку"}
            </Button>
          </>
        )
      }
    >
      {!offer ? null : doneId ? (
        <div className="space-y-2 text-sm">
          <p>
            Заявка по технике <span className="font-semibold">{offer.title}</span> создана. Повторно выбирать машину и
            переносить цену не нужно — кабинет сделки уже заполнен.
          </p>
          <p className="text-muted-foreground">
            По заявке могут поступить предложения нескольких лизинговых партнёров. Сравнение и выбор — в разделе
            «Заявки на лизинг».
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex gap-3 rounded-xl border border-border bg-surface-elevated p-3">
            <div className="h-20 w-28 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
              {photo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt={offer.title} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center px-2 text-center text-[11px] text-muted-foreground">
                  Нет фото
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={cn(
                    "rounded-md px-2 py-0.5 text-[11px] font-semibold",
                    inStock ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                  )}
                >
                  {leasingAvailabilityLabel(offer.availabilityStatus)}
                </span>
              </div>
              <p className="mt-1 font-semibold leading-tight">{offer.title}</p>
              <p className="text-xs text-muted-foreground">{[offer.year, offer.region].filter(Boolean).join(" · ")}</p>
              {offer.price != null && <p className="mt-0.5 text-sm font-medium">{formatCurrency(offer.price)}</p>}
              <p className="text-[11px] text-muted-foreground">Компания: {companyName}</p>
            </div>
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
          <LeasingCalculator
            price={offer.price}
            annualRatePercent={offer.calcRateAnnualPct}
            residualValuePct={offer.residualValuePct}
            minAdvancePct={offer.advanceFromPct}
            minTermMonths={offer.termMinMonths}
            maxTermMonths={offer.termMaxMonths}
            advancePct={adv}
            termMonths={term}
            onAdvanceChange={setAdv}
            onTermChange={setTerm}
            compact
          />
          <Input label="Контактное лицо" value={contactName} onChange={(e) => setContactName(e.target.value)} />
          <Input
            label="Телефон"
            value={contactPhone}
            onChange={(e) => setContactPhone(maskPhoneInput(e.target.value))}
          />
          <Input label="Email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} />
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1 accent-[var(--brand)]"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            Согласие на обработку персональных данных
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      )}
    </DialogModal>
  );
}
