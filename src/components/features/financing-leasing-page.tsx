"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search, Truck } from "lucide-react";
import { Card, EmptyState, Input, LoadingSpinner, Select } from "@/components/ui";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  LEASING_CALC,
  LEASING_CONDITIONS,
  LEASING_PAYMENT_RANGES,
  LEASING_REGIONS,
  LEASING_VEHICLE_KINDS,
  LEASING_VEHICLE_SUBTYPES,
  type LeasingCatalogOffer,
} from "@/lib/leasing";
import { LeasingOfferCard } from "./leasing-offer-card";
import { LeasingOfferDrawer } from "./leasing-offer-drawer";
import { LeasingApplyDialog } from "./leasing-apply-dialog";

export function FinancingLeasingPage(props: {
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <FinancingLeasingCatalog {...props} />
    </Suspense>
  );
}

function FinancingLeasingCatalog({
  companyName,
  fullName,
  phone,
  email,
}: {
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const scrollRef = useRef(0);

  const q = searchParams.get("q") || "";
  const vehicleKind = searchParams.get("kind") || "";
  const vehicleSubtype = searchParams.get("subtype") || "";
  const condition = searchParams.get("condition") || "";
  const region = searchParams.get("region") || "";
  const payment = searchParams.get("payment") || "all";
  const offerId = searchParams.get("offer") || "";

  const [qDraft, setQDraft] = useState(q);
  const [offers, setOffers] = useState<LeasingCatalogOffer[] | null>(null);
  const [applyOffer, setApplyOffer] = useState<LeasingCatalogOffer | null>(null);
  const [advancePct, setAdvancePct] = useState<number>(LEASING_CALC.defaultAdvancePct);
  const [termMonths, setTermMonths] = useState<number>(LEASING_CALC.defaultTermMonths);

  const setParams = useCallback(
    (patch: Record<string, string | null>, scrollRestore?: boolean) => {
      if (scrollRestore) scrollRef.current = window.scrollY;
      const next = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (!v) next.delete(k);
        else next.set(k, v);
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  useEffect(() => {
    setQDraft(q);
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (qDraft !== q) setParams({ q: qDraft || null });
    }, 280);
    return () => clearTimeout(t);
  }, [qDraft, q, setParams]);

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (vehicleKind) params.set("vehicleKind", vehicleKind);
    if (vehicleSubtype) params.set("vehicleSubtype", vehicleSubtype);
    if (condition) params.set("condition", condition);
    if (region) params.set("region", region);
    if (payment && payment !== "all") params.set("payment", payment);
    const res = await fetch(`/api/leasing-offers?${params}`);
    const json = await res.json();
    setOffers(res.ok ? json.offers || [] : []);
  }, [q, vehicleKind, vehicleSubtype, condition, region, payment]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (offers == null) return;
    window.scrollTo({ top: scrollRef.current });
  }, [offers, offerId]);

  const selected = useMemo(
    () => (offers || []).find((o) => o.id === offerId) || null,
    [offers, offerId]
  );

  useEffect(() => {
    if (!selected) return;
    setAdvancePct(selected.advanceFromPct || LEASING_CALC.defaultAdvancePct);
    setTermMonths(selected.termMaxMonths || LEASING_CALC.defaultTermMonths);
  }, [selected]);

  const subtypeOptions = useMemo(
    () =>
      LEASING_VEHICLE_SUBTYPES.filter((s) => !vehicleKind || s.kind === vehicleKind).map((s) => ({
        value: s.value,
        label: s.label,
      })),
    [vehicleKind]
  );

  function openOffer(id: string) {
    scrollRef.current = window.scrollY;
    setParams({ offer: id });
  }

  function closeOffer() {
    setParams({ offer: null }, true);
  }

  function startApply(offer: LeasingCatalogOffer, keepCalc = false) {
    if (!keepCalc) {
      setAdvancePct(offer.advanceFromPct || LEASING_CALC.defaultAdvancePct);
      setTermMonths(offer.termMaxMonths || LEASING_CALC.defaultTermMonths);
    }
    setApplyOffer(offer);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Авто в лизинг</h1>
        <p className="mt-1 text-sm text-muted-foreground">Каталог техники для перевозчика</p>
      </div>

      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="xl:col-span-2">
            <Input
              label="Поиск"
              icon={<Search size={16} />}
              placeholder="Марка, модель или артикул"
              value={qDraft}
              onChange={(e) => setQDraft(e.target.value)}
            />
          </div>
          <Select
            label="Тип ТС"
            value={vehicleKind}
            onChange={(e) =>
              setParams({
                kind: e.target.value || null,
                subtype: null,
              })
            }
            options={[
              { value: "", label: "Все" },
              ...LEASING_VEHICLE_KINDS.map((k) => ({ value: k.value, label: k.label })),
            ]}
          />
          <Select
            label="Состояние"
            value={condition}
            onChange={(e) => setParams({ condition: e.target.value || null })}
            options={[
              { value: "", label: "Все" },
              ...LEASING_CONDITIONS.map((k) => ({ value: k.value, label: k.label })),
            ]}
          />
          <SearchableSelect
            label="Регион"
            value={region}
            onChange={(v) => setParams({ region: v || null })}
            options={LEASING_REGIONS}
            placeholder="Все регионы"
            searchPlaceholder="Начните вводить регион"
          />
          <Select
            label="Платёж / мес."
            value={payment}
            onChange={(e) => setParams({ payment: e.target.value === "all" ? null : e.target.value })}
            options={LEASING_PAYMENT_RANGES.map((r) => ({ value: r.id, label: r.label }))}
          />
        </div>
        {vehicleKind && subtypeOptions.length > 0 && (
          <div className="mt-3">
            <Select
              label="Подтип"
              value={vehicleSubtype}
              onChange={(e) => setParams({ subtype: e.target.value || null })}
              options={[{ value: "", label: "Все подтипы" }, ...subtypeOptions]}
              className="max-w-xs"
            />
          </div>
        )}
      </Card>

      {offers === null ? (
        <LoadingSpinner />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Найдено {offers.length} {pluralOffers(offers.length)}
          </p>
          {offers.length === 0 ? (
            <Card>
              <EmptyState
                title="Предложений нет"
                description="Измените фильтры или уточните поиск по марке, модели или артикулу"
                icon={<Truck className="h-10 w-10 text-brand/50" />}
              />
            </Card>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {offers.map((o) => (
                <LeasingOfferCard
                  key={o.id}
                  offer={o}
                  onOpen={() => openOffer(o.id)}
                  onApply={() => startApply(o)}
                />
              ))}
            </div>
          )}
        </>
      )}

      <LeasingOfferDrawer
        offer={selected}
        open={!!selected}
        onClose={closeOffer}
        onApply={() => selected && startApply(selected, true)}
        advancePct={advancePct}
        termMonths={termMonths}
        onAdvanceChange={setAdvancePct}
        onTermChange={setTermMonths}
      />

      <LeasingApplyDialog
        offer={applyOffer}
        open={!!applyOffer}
        onClose={() => setApplyOffer(null)}
        advancePct={advancePct}
        termMonths={termMonths}
        companyName={companyName}
        fullName={fullName}
        phone={phone}
        email={email}
      />
    </div>
  );
}

function pluralOffers(n: number) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return "предложение";
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return "предложения";
  return "предложений";
}
