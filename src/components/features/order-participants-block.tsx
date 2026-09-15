"use client";

import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Input } from "@/components/ui";
import { BrandDatePicker } from "@/components/ui/brand-date-picker";
import { maskInn, maskPhoneInput } from "@/lib/formatters";
import { EMPTY_PARTY, RUSINVEST_EXPEDITOR, type TransportParty, type ExpeditorMode } from "@/lib/transport-participants";
import {
  etrnRulesetReadiness,
  type EtrnParticipants,
} from "@/lib/etrn-ruleset";

type LookupHit = {
  name?: string;
  companyName?: string;
  inn?: string;
  kpp?: string;
  address?: string;
  legalAddress?: string;
};

const DATE_INPUT_CLASS =
  "h-9 w-full rounded-lg border border-border bg-surface px-2.5 text-xs outline-none focus:border-brand";

function PartyCard({
  party,
  extra,
}: {
  party: TransportParty;
  extra?: string[];
}) {
  if (!party.name) {
    return <p className="text-xs text-muted-foreground">Не выбран</p>;
  }
  return (
    <div className="rounded-xl bg-surface-hover/70 px-3 py-2 text-xs leading-relaxed">
      <p className="font-semibold text-foreground">{party.name}</p>
      {party.inn ? <p className="text-muted-foreground">ИНН {party.inn}</p> : null}
      {party.address ? <p className="text-muted-foreground">{party.address}</p> : null}
      {party.phone ? <p className="text-muted-foreground">Тел. {party.phone}</p> : null}
      {extra?.filter(Boolean).map((line) => (
        <p key={line} className="text-muted-foreground">
          {line}
        </p>
      ))}
    </div>
  );
}

function hitToParty(data: LookupHit): TransportParty {
  return {
    name: data.companyName || data.name || "",
    inn: data.inn || "",
    kpp: data.kpp || "",
    address: data.legalAddress || data.address || "",
    contact: "",
    phone: "",
  };
}

function InnSearch({ onPick }: { onPick: (party: TransportParty) => void }) {
  const [q, setQ] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [hits, setHits] = useState<LookupHit[]>([]);

  async function search() {
    const raw = q.trim();
    if (raw.length < 2) {
      setError("Введите ИНН или название организации");
      return;
    }
    setLoading(true);
    setError("");
    setHits([]);
    try {
      const inn = maskInn(raw).replace(/\D/g, "");
      const url =
        inn.length >= 10
          ? `/api/companies/lookup?inn=${encodeURIComponent(inn)}`
          : `/api/companies/lookup?q=${encodeURIComponent(raw)}`;
      const res = await fetch(url);
      const json = await res.json();
      const data = (json.data || json) as LookupHit & { suggestions?: LookupHit[] };
      if (!res.ok) {
        setError(json.error || "Организация не найдена");
        return;
      }
      const list = (data.suggestions || []).filter((s) => s.inn || s.companyName || s.name);
      if (list.length > 1 && !data.companyName && !data.name) {
        setHits(list);
        return;
      }
      if (list.length > 1 && (data.companyName || data.name)) {
        setHits(list);
      }
      if (data.companyName || data.name || data.inn) {
        onPick(hitToParty(data));
        setQ("");
        setHits([]);
        return;
      }
      if (list.length === 1) {
        onPick(hitToParty(list[0]));
        setQ("");
        return;
      }
      setError("Организация не найдена");
    } catch {
      setError("Не удалось найти организацию");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-1">
      <div className="relative">
        <Search size={14} className="pointer-events-none absolute left-2.5 top-2.5 text-muted-foreground" />
        <input
          className="h-9 w-full rounded-lg border border-border bg-surface pl-8 pr-2 text-xs outline-none focus:border-brand"
          placeholder="ИНН / название организации"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void search();
            }
          }}
        />
      </div>
      <button type="button" className="text-[11px] text-brand hover:underline" onClick={() => void search()} disabled={loading}>
        {loading ? "Поиск…" : "Найти"}
      </button>
      {error ? <p className="text-[11px] text-red-600">{error}</p> : null}
      {hits.length > 0 ? (
        <ul className="max-h-40 overflow-y-auto rounded-lg border border-border bg-surface text-xs">
          {hits.map((hit) => (
            <li key={hit.inn || hit.companyName || hit.name}>
              <button
                type="button"
                className="w-full px-2.5 py-1.5 text-left hover:bg-surface-hover"
                onClick={() => {
                  onPick(hitToParty(hit));
                  setQ("");
                  setHits([]);
                }}
              >
                <span className="font-medium">{hit.companyName || hit.name}</span>
                {hit.inn ? <span className="ml-1 text-muted-foreground">ИНН {hit.inn}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function YesNo({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="space-y-1.5">
      <p className="text-[11px] font-medium text-foreground/80">{label}</p>
      <div className="flex gap-4">
        {(
          [
            [true, "Да"],
            [false, "Нет"],
          ] as const
        ).map(([next, text]) => (
          <label key={text} className="flex items-center gap-2 text-xs">
            <input type="radio" className="accent-brand" checked={value === next} onChange={() => onChange(next)} />
            {text}
          </label>
        ))}
      </div>
    </div>
  );
}

function PartyEditor({
  party,
  onChange,
}: {
  party: TransportParty;
  onChange: (next: TransportParty) => void;
}) {
  return (
    <>
      <InnSearch onPick={onChange} />
      <PartyCard party={party} />
      <Input label="Контакт" value={party.contact} onChange={(e) => onChange({ ...party, contact: e.target.value })} />
      <Input
        label="Телефон"
        value={party.phone}
        onChange={(e) => onChange({ ...party, phone: maskPhoneInput(e.target.value) })}
      />
    </>
  );
}

export function OrderParticipantsBlock({
  value,
  onChange,
  customer,
  carrierName,
  carrierInn,
  carrierPhone,
  driverName,
  driverPhone,
  driverInn,
  driverLicense,
  truckLabel,
  truckVin,
  trailerLabel,
  trailerVin,
  cargoName,
  hasPickup,
  hasDropoff,
}: {
  value: EtrnParticipants;
  onChange: (next: EtrnParticipants) => void;
  customer: TransportParty;
  carrierName?: string;
  carrierInn?: string;
  carrierPhone?: string;
  driverName?: string;
  driverPhone?: string;
  driverInn?: string;
  driverLicense?: string;
  truckLabel?: string;
  truckVin?: string;
  trailerLabel?: string;
  trailerVin?: string;
  cargoName?: string;
  hasPickup?: boolean;
  hasDropoff?: boolean;
}) {
  const [showMissing, setShowMissing] = useState(false);
  const [expeditionOpen, setExpeditionOpen] = useState(value.expeditorMode !== "none");
  const consignor = value.consignorSameAsCustomer ? customer : value.consignor;
  const consignee = value.consigneeSameAsCustomer ? customer : value.consignee;
  const ready = etrnRulesetReadiness({
    participants: value,
    customerName: customer.name,
    carrierName,
    carrierInn,
    driverName,
    driverInn,
    driverLicense,
    truckLabel,
    truckVin,
    trailerLabel,
    trailerVin,
    cargoName,
    hasPickup,
    hasDropoff,
  });

  function setMode(mode: ExpeditorMode) {
    onChange({
      ...value,
      expeditorMode: mode,
      expeditor:
        mode === "rusinvest" ? { ...RUSINVEST_EXPEDITOR } : mode === "none" ? { ...EMPTY_PARTY } : value.expeditor,
    });
    if (mode !== "none") setExpeditionOpen(true);
  }

  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold">Участники перевозки (ЭТрН)</h3>
          <p className="text-[11px] text-muted-foreground">
            Заказчик платформы — внутренняя роль. Юридические роли ЭТрН заполняются отдельно и не подставляются
            автоматически.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowMissing((v) => !v)}
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
            ready.ready
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          {ready.ready ? "🟢 Готова к формированию" : `🟠 Не хватает ${ready.missing.length} данных`}
        </button>
      </div>
      {showMissing && !ready.ready ? (
        <ul className="mb-3 space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
          {ready.missing.map((hint) => (
            <li key={hint}>• {hint}</li>
          ))}
        </ul>
      ) : null}

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Заказчик платформы</p>
          <PartyCard party={customer} />
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Грузоотправитель <span className="text-brand">*</span>
          </p>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-brand"
              checked={value.consignorSameAsCustomer}
              onChange={(e) =>
                onChange({
                  ...value,
                  consignorSameAsCustomer: e.target.checked,
                  consignor: e.target.checked ? { ...customer } : value.consignor,
                })
              }
            />
            Совпадает с заказчиком платформы
          </label>
          {value.consignorSameAsCustomer ? (
            <div className="opacity-70">
              <PartyCard party={consignor} />
            </div>
          ) : (
            <PartyEditor party={value.consignor} onChange={(consignor) => onChange({ ...value, consignor })} />
          )}
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Грузополучатель <span className="text-brand">*</span>
          </p>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              className="accent-brand"
              checked={value.consigneeSameAsCustomer}
              onChange={(e) =>
                onChange({
                  ...value,
                  consigneeSameAsCustomer: e.target.checked,
                  consignee: e.target.checked ? { ...customer } : value.consignee,
                })
              }
            />
            Совпадает с заказчиком платформы
          </label>
          {value.consigneeSameAsCustomer ? (
            <div className="opacity-70">
              <PartyCard party={consignee} />
            </div>
          ) : (
            <PartyEditor party={value.consignee} onChange={(consignee) => onChange({ ...value, consignee })} />
          )}
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Перевозчик <span className="text-brand">*</span>
          </p>
          <PartyCard
            party={{
              name: carrierName || "",
              inn: carrierInn || "",
              kpp: "",
              address: "",
              contact: "",
              phone: carrierPhone || "",
            }}
          />
        </div>
        <div className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Водитель <span className="text-brand">*</span>
          </p>
          <PartyCard
            party={{
              name: driverName || "",
              inn: driverInn || "",
              kpp: "",
              address: "",
              contact: "",
              phone: driverPhone || "",
            }}
            extra={[
              driverLicense ? `ВУ ${driverLicense}` : "",
              truckLabel ? `Тягач: ${truckLabel}${truckVin ? ` · VIN ${truckVin}` : ""}` : "",
              trailerLabel ? `Прицеп: ${trailerLabel}${trailerVin ? ` · VIN ${trailerVin}` : ""}` : "",
            ]}
          />
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-border">
        <button
          type="button"
          className="flex w-full items-center justify-between px-4 py-3 text-left"
          onClick={() => setExpeditionOpen((v) => !v)}
        >
          <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Транспортная экспедиция
          </span>
          <ChevronDown size={16} className={`text-muted-foreground transition-transform ${expeditionOpen ? "rotate-180" : ""}`} />
        </button>
        {expeditionOpen ? (
          <div className="space-y-3 border-t border-border px-4 py-3">
            <div className="flex flex-wrap gap-4">
              {(
                [
                  ["none", "Нет"],
                  ["rusinvest", "РУСИНВЕСТ-ЛОГИСТИК"],
                  ["other", "Другой экспедитор"],
                ] as Array<[ExpeditorMode, string]>
              ).map(([mode, label]) => (
                <label key={mode} className="flex items-center gap-2 text-xs">
                  <input
                    type="radio"
                    className="accent-brand"
                    checked={value.expeditorMode === mode}
                    onChange={() => setMode(mode)}
                  />
                  {label}
                </label>
              ))}
            </div>
            {value.expeditorMode === "other" ? (
              <PartyEditor party={value.expeditor} onChange={(expeditor) => onChange({ ...value, expeditor })} />
            ) : null}
            {value.expeditorMode === "rusinvest" ? <PartyCard party={RUSINVEST_EXPEDITOR} /> : null}
            {value.expeditorMode !== "none" ? (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-[11px] font-medium text-foreground/80">Клиент экспедитора</p>
                  <PartyEditor
                    party={value.forwarderClient}
                    onChange={(forwarderClient) => onChange({ ...value, forwarderClient })}
                  />
                </div>
                <Input
                  label="Договор №"
                  value={value.forwarderContractNumber}
                  onChange={(e) => onChange({ ...value, forwarderContractNumber: e.target.value })}
                />
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground/80">Дата договора</label>
                  <BrandDatePicker
                    value={value.forwarderContractDate}
                    onChange={(forwarderContractDate) => onChange({ ...value, forwarderContractDate })}
                    inputClassName={DATE_INPUT_CLASS}
                  />
                </div>
                <YesNo
                  label="Экспедитор принимает груз во владение?"
                  value={value.forwarderTakesPossession}
                  onChange={(forwarderTakesPossession) => onChange({ ...value, forwarderTakesPossession })}
                />
                <YesNo
                  label="Складское хранение?"
                  value={value.warehouseStorage}
                  onChange={(warehouseStorage) => onChange({ ...value, warehouseStorage })}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
