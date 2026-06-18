"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, Input, Select, Textarea, Card } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { RateCalculatorInput } from "@/components/ui/rate-calculator-input";
import {
  NOVOROSSIYSK_PORTS,
  PORT_SELECT_OPTIONS,
  getOrderRouteCities,
  CONTAINER_TYPES_DETAILED,
  SHIPPING_LINES,
  VAT_MODE_OPTIONS,
  CUSTOMS_REGIME_OPTIONS,
  PACKAGING_OPTIONS,
  mapDetailedContainerToLegacy,
  estimateTotalWeight,
  CONTAINER_CARRY_MODES,
  is20ftContainer,
  getContainerLabel,
  DIRECTION_TAB_STYLES,
  type PortCode,
} from "@/lib/order-options";
import { estimateCityDistance } from "@/lib/distances";

type Direction = "import_route" | "export_backhaul";

const DIRECTION_TABS = [
  { id: "import_route" as const, label: "Импорт" },
  { id: "export_backhaul" as const, label: "Экспорт / Обратный груз" },
];

function WeightRangeFields({
  from,
  to,
  onFrom,
  onTo,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium text-foreground/80">Вес, кг</span>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="number"
          placeholder="ОТ"
          value={from}
          onChange={(e) => onFrom(e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
        <input
          type="number"
          placeholder="ДО"
          value={to}
          onChange={(e) => onTo(e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <p className="text-[11px] text-muted-foreground">Для крупных партий укажите вес одной машины (напр. 20 000–25 000)</p>
    </div>
  );
}

export function NewOrderForm({ basePath = "/shipper" }: { basePath?: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [createdCount, setCreatedCount] = useState(0);
  const [createdSummary, setCreatedSummary] = useState<Array<{
    id: string;
    orderNumber: string;
    containerTypeDetailed?: string | null;
    cargoWeight?: number | null;
    pickupCity: string;
    dropoffCity: string;
  }> | null>(null);
  const [direction, setDirection] = useState<Direction>("import_route");
  const [form, setForm] = useState({
    portCode: "NUTEP" as PortCode,
    pickupCity: NOVOROSSIYSK_PORTS.NUTEP.city as string,
    pickupAddress: NOVOROSSIYSK_PORTS.NUTEP.address as string,
    pickupPointName: NOVOROSSIYSK_PORTS.NUTEP.label as string,
    dropoffCity: "",
    dropoffAddress: "",
    dropoffPointName: "",
    dropoffContactName: "",
    dropoffContactPhone: "",
    dropoffCoordinates: "",
    cargoName: "",
    customsRegime: "GTD",
    customsAddress: "",
    shippingLine: "Адмирал",
    containerTypeDetailed: "40DC",
    cargoWeightFrom: "",
    cargoWeightTo: "",
    containerCount: 1,
    readyDate: new Date().toISOString().split("T")[0],
    readyDateTo: "",
    deliveryDate: "",
    ratePrice: "",
    vatMode: "no_vat",
    acceptedVatModes: ["no_vat"] as string[],
    paymentTerms: "14 дней",
    specialRequirements: "",
    packaging: "Палетный груз",
    returnContainerRequired: true,
    adrClassInput: "",
    containerCarryMode: "",
    pickupContact: "",
    deliveryTime: "",
    exportPortCode: "NUTEP" as PortCode,
  });

  const distanceKm = useMemo(() => {
    const { from, to } = getOrderRouteCities({
      pickupCity: form.pickupCity,
      dropoffCity: form.dropoffCity,
      portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
      orderDirection: direction,
    });
    return estimateCityDistance(from, to);
  }, [form.pickupCity, form.dropoffCity, form.portCode, form.exportPortCode, direction]);

  async function suggestContact(address: string, city: string, field: "pickupContact" | "dropoffContactPhone") {
    if (!address.trim()) return;
    const res = await fetch(
      `/api/orders/contact-history?address=${encodeURIComponent(address)}&city=${encodeURIComponent(city)}`
    );
    const data = await res.json();
    if (data.contact) update(field, data.contact);
  }
  const cargoWeightToNum = form.cargoWeightTo ? Number(form.cargoWeightTo) : null;
  const tareWeight = useMemo(
    () => estimateTotalWeight(cargoWeightToNum, form.containerTypeDetailed),
    [cargoWeightToNum, form.containerTypeDetailed]
  );

  function update(field: string, value: string | number | boolean) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function onImportPortChange(code: string) {
    const port = NOVOROSSIYSK_PORTS[code as PortCode];
    if (!port) return;
    setForm((f) => ({
      ...f,
      portCode: code as PortCode,
      pickupCity: port.city,
      pickupAddress: port.address,
      pickupPointName: port.label,
    }));
  }

  function onExportPortChange(code: string) {
    const port = NOVOROSSIYSK_PORTS[code as PortCode];
    if (!port) return;
    setForm((f) => ({
      ...f,
      exportPortCode: code as PortCode,
      dropoffCity: port.city,
      dropoffAddress: port.address,
      dropoffPointName: port.label,
    }));
  }

  function buildPayload() {
    const adrClass = form.adrClassInput ? Number(form.adrClassInput) : null;
    const cargoWeightMin = form.cargoWeightFrom ? Number(form.cargoWeightFrom) : null;
    const cargoWeight = form.cargoWeightTo ? Number(form.cargoWeightTo) : null;

    return {
      orderDirection: direction,
      portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
      pickupType: direction === "import_route" ? "port" : "warehouse",
      pickupPointName: form.pickupPointName,
      pickupAddress: form.pickupAddress,
      pickupCity: form.pickupCity,
      dropoffPointName: form.dropoffPointName || form.dropoffCity,
      dropoffAddress: form.dropoffAddress,
      dropoffCity: form.dropoffCity,
      dropoffContactName: direction === "import_route" ? (form.dropoffContactName || null) : null,
      dropoffContact: direction === "import_route" ? (form.dropoffContactPhone || null) : null,
      acceptedVatModes: form.acceptedVatModes.length ? form.acceptedVatModes : [form.vatMode],
      pickupContact: direction === "export_backhaul" ? (form.pickupContact || null) : null,
      dropoffCoordinates: form.dropoffCoordinates || null,
      cargoName: form.cargoName,
      cargoType: "контейнер",
      customsRegime: form.customsRegime,
      customsAddress: form.customsRegime === "TT" ? form.customsAddress : null,
      shippingLine: form.shippingLine,
      containerTypeDetailed: form.containerTypeDetailed,
      containerType: mapDetailedContainerToLegacy(form.containerTypeDetailed),
      createCount: Number(form.containerCount),
      cargoWeight,
      cargoWeightMin,
      totalWeightEstimate: tareWeight,
      readyDate: form.readyDate,
      pickupTimeWindowTo: form.readyDateTo || null,
      deliveryDate: form.deliveryDate || null,
      deliveryTime: form.deliveryTime || null,
      ratePrice: Number(form.ratePrice),
      vatMode: form.vatMode,
      paymentTerms: form.paymentTerms,
      specialRequirements: form.specialRequirements,
      packaging: form.packaging,
      returnContainerRequired: form.returnContainerRequired,
      isDangerousCargo: adrClass != null && adrClass >= 1 && adrClass <= 9,
      adrClasses: adrClass != null && adrClass >= 1 && adrClass <= 9 ? [adrClass] : [],
      containerCarryMode: is20ftContainer(form.containerTypeDetailed) ? (form.containerCarryMode || null) : null,
      status: "published",
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.customsRegime === "TT" && !form.customsAddress.trim()) {
      alert("Укажите адрес таможни для режима ТТ");
      return;
    }
    if (form.cargoWeightFrom && form.cargoWeightTo && Number(form.cargoWeightFrom) > Number(form.cargoWeightTo)) {
      alert("Вес «от» не может быть больше веса «до»");
      return;
    }
    if (direction === "import_route" && !form.dropoffContactPhone.trim()) {
      alert("Укажите телефон контакта на выгрузке — водителю критически важен номер на месте");
      return;
    }
    if (direction === "export_backhaul" && !form.pickupContact.trim()) {
      alert("Укажите контакт на погрузке — водителю нужен контакт на складе клиента");
      return;
    }
    if (!form.acceptedVatModes.length) {
      alert("Выберите хотя бы одну форму оплаты (НДС)");
      return;
    }
    if (form.deliveryDate && form.readyDate && new Date(form.deliveryDate) < new Date(form.readyDate)) {
      alert("Дата доставки не может быть раньше даты погрузки");
      return;
    }
    setLoading(true);

    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(buildPayload()),
    });
    const data = await res.json();
    if (res.ok) {
      const list = data.orders || [data];
      setCreatedCount(list.length);
      setCreatedSummary(list);
    } else {
      alert(data.error || "Ошибка создания заявки");
    }
    setLoading(false);
  }

  if (createdSummary) {
    const sample = createdSummary[0];
    return (
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Заявки созданы</h1>
          <p className="text-muted-foreground">Опубликовано на площадке для перевозчиков</p>
        </div>
        <Card title="Сводка">
          <dl className="grid gap-2 text-sm sm:grid-cols-2 mb-4">
            <div><dt className="text-muted-foreground">Кол-во заявок</dt><dd className="font-semibold">{createdCount}</dd></div>
            <div><dt className="text-muted-foreground">Тип ящика</dt><dd>{getContainerLabel(sample.containerTypeDetailed)}</dd></div>
            <div><dt className="text-muted-foreground">Вес</dt><dd>{sample.cargoWeight ? `${sample.cargoWeight} кг` : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Маршрут</dt><dd>{sample.pickupCity} → {sample.dropoffCity}</dd></div>
          </dl>
          <div className="space-y-2 border-t border-border pt-3">
            {createdSummary.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => router.push(`${basePath}/orders/${o.id}`)}
                className="w-full text-left rounded-xl border border-border p-3 hover:bg-surface-hover transition-colors text-brand font-medium"
              >
                {o.orderNumber}
              </button>
            ))}
          </div>
        </Card>
        <div className="flex gap-3">
          <Button onClick={() => router.push(basePath)}>К моим заявкам</Button>
          <Button variant="secondary" onClick={() => { setCreatedSummary(null); setForm((f) => ({ ...f, containerCount: 1 })); }}>
            Создать ещё
          </Button>
        </div>
      </div>
    );
  }

  const cargoFields = (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Input
        label="Наименование груза *"
        value={form.cargoName}
        onChange={(e) => update("cargoName", e.target.value)}
        required
        className="sm:col-span-2 lg:col-span-3"
      />
      <div className="space-y-1.5">
        <span className="text-sm font-medium text-foreground/80">ADR</span>
        <input
          type="number"
          min={1}
          max={9}
          placeholder="1–9"
          value={form.adrClassInput}
          onChange={(e) => update("adrClassInput", e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <Select
        label="Таможня"
        options={CUSTOMS_REGIME_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        value={form.customsRegime}
        onChange={(e) => update("customsRegime", e.target.value)}
      />
      {form.customsRegime === "TT" && (
        <Input
          label="Адрес таможни *"
          value={form.customsAddress}
          onChange={(e) => update("customsAddress", e.target.value)}
          required
        />
      )}
      <Select
        label="Линия"
        options={SHIPPING_LINES.map((l) => ({ value: l, label: l }))}
        value={form.shippingLine}
        onChange={(e) => update("shippingLine", e.target.value)}
      />
      <Select
        label="Тип контейнера"
        options={CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label }))}
        value={form.containerTypeDetailed}
        onChange={(e) => update("containerTypeDetailed", e.target.value)}
      />
      <Select
        label="Упаковка груза"
        options={PACKAGING_OPTIONS.map((p) => ({ value: p, label: p }))}
        value={form.packaging}
        onChange={(e) => update("packaging", e.target.value)}
      />
      {is20ftContainer(form.containerTypeDetailed) && (
        <Select
          label="Как вести 20-футовый"
          options={[{ value: "", label: "Выберите способ" }, ...CONTAINER_CARRY_MODES.map((m) => ({ value: m.value, label: m.label }))]}
          value={form.containerCarryMode}
          onChange={(e) => update("containerCarryMode", e.target.value)}
          className="sm:col-span-2 lg:col-span-3"
        />
      )}
      <WeightRangeFields
        from={form.cargoWeightFrom}
        to={form.cargoWeightTo}
        onFrom={(v) => update("cargoWeightFrom", v)}
        onTo={(v) => update("cargoWeightTo", v)}
      />
      {tareWeight && (
        <p className="text-xs text-muted-foreground self-end pb-2">
          С учётом тары: ~{tareWeight.toLocaleString("ru-RU")} кг
        </p>
      )}
      <Input
        label="Кол-во заявок"
        type="number"
        min={1}
        max={50}
        value={form.containerCount}
        onChange={(e) => update("containerCount", e.target.value)}
      />
      <div className="sm:col-span-2 lg:col-span-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <DateInput label="Дата погрузки *" value={form.readyDate} onChange={(e) => update("readyDate", e.target.value)} required />
        <DateInput label="+ дней (окно)" value={form.readyDateTo} onChange={(e) => update("readyDateTo", e.target.value)} />
        <DateInput label="Дата доставки" value={form.deliveryDate} onChange={(e) => update("deliveryDate", e.target.value)} min={form.readyDate} />
        <Input label="Время доставки" type="time" value={form.deliveryTime} onChange={(e) => update("deliveryTime", e.target.value)} />
      </div>
      <label className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={form.returnContainerRequired} onChange={(e) => update("returnContainerRequired", e.target.checked)} />
        Требуется возврат контейнера по инструкции линии
      </label>
    </div>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Новая заявка на перевозку</h1>
        <p className="text-muted-foreground">Контейнер или груз в контейнере</p>
      </div>

      <div className="flex gap-2 flex-wrap">
        {DIRECTION_TABS.map((tab) => {
          const styles = DIRECTION_TAB_STYLES[tab.id];
          const active = direction === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setDirection(tab.id);
                if (tab.id === "export_backhaul") {
                  onExportPortChange(form.exportPortCode);
                } else {
                  onImportPortChange(form.portCode);
                }
              }}
              className={`rounded-xl px-4 py-2 text-sm font-semibold transition-colors ${
                active ? styles.active : styles.inactive
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card title="Маршрут">
          {direction === "import_route" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Порт"
                options={PORT_SELECT_OPTIONS.filter((o) => o.value)}
                value={form.portCode}
                onChange={(e) => onImportPortChange(e.target.value)}
                required
              />
              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <CityAutocomplete label="Город погрузки" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} />
                <AddressAutocomplete label="Адрес погрузки" value={form.pickupAddress} city={form.pickupCity} onChange={(v) => update("pickupAddress", v)} />
              </div>
              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
                <AddressAutocomplete
                  label="Адрес выгрузки *"
                  value={form.dropoffAddress}
                  city={form.dropoffCity}
                  onChange={(v) => {
                    update("dropoffAddress", v);
                    void suggestContact(v, form.dropoffCity, "dropoffContactPhone");
                  }}
                  required
                />
              </div>
              <Input
                label="ФИО контакта на выгрузке"
                value={form.dropoffContactName}
                onChange={(e) => update("dropoffContactName", e.target.value)}
              />
              <Input
                label="Телефон на выгрузке *"
                type="tel"
                value={form.dropoffContactPhone}
                onChange={(e) => update("dropoffContactPhone", e.target.value)}
                placeholder="+7 ..."
                required
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <CityAutocomplete label="Город погрузки *" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} required />
              <AddressAutocomplete
                label="Адрес погрузки *"
                value={form.pickupAddress}
                city={form.pickupCity}
                onChange={(v) => {
                  update("pickupAddress", v);
                  void suggestContact(v, form.pickupCity, "pickupContact");
                }}
                required
              />
              <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
              <AddressAutocomplete label="Адрес выгрузки *" value={form.dropoffAddress} city={form.dropoffCity} onChange={(v) => update("dropoffAddress", v)} required />
              <Select
                label="Порт выгрузки"
                options={PORT_SELECT_OPTIONS.filter((o) => o.value)}
                value={form.exportPortCode}
                onChange={(e) => onExportPortChange(e.target.value)}
              />
              <Input
                label="Контакт на погрузке *"
                value={form.pickupContact}
                onChange={(e) => update("pickupContact", e.target.value)}
                required
              />
            </div>
          )}
        </Card>

        <Card title="Груз и тип контейнера">{cargoFields}</Card>

        <Card title="Стоимость">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <RateCalculatorInput
                label="Ставка перевозчику (₽) *"
                value={form.ratePrice}
                onChange={(v) => update("ratePrice", v)}
                required
                distanceKm={distanceKm}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const params = new URLSearchParams({
                    pickupCity: form.pickupCity,
                    dropoffCity: form.dropoffCity,
                    orderDirection: direction,
                    portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
                  });
                  const res = await fetch(`/api/market-rate?${params}`);
                  const data = await res.json();
                  if (data.rate) update("ratePrice", String(data.rate));
                  else alert("Не удалось рассчитать ставку для маршрута");
                }}
              >
                Рассчитать рыночную ставку
              </Button>
            </div>
            <div className="sm:col-span-2 space-y-2">
              <span className="text-sm font-medium text-foreground/80">Формы оплаты (НДС) — можно несколько</span>
              <div className="flex flex-wrap gap-2">
                {VAT_MODE_OPTIONS.map((v) => {
                  const checked = form.acceptedVatModes.includes(v.value);
                  return (
                    <label
                      key={v.value}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm cursor-pointer transition-colors ${
                        checked ? "border-brand bg-brand/10 text-brand" : "border-border hover:border-brand/30"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? form.acceptedVatModes.filter((m) => m !== v.value)
                            : [...form.acceptedVatModes, v.value];
                          setForm((f) => ({
                            ...f,
                            acceptedVatModes: next,
                            vatMode: next[0] || f.vatMode,
                          }));
                        }}
                      />
                      {v.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <Input label="Условия оплаты" value={form.paymentTerms} onChange={(e) => update("paymentTerms", e.target.value)} />
            <div className="sm:col-span-2">
              <Textarea label="Особые условия" value={form.specialRequirements} onChange={(e) => update("specialRequirements", e.target.value)} />
            </div>
          </div>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" size="lg" disabled={loading}>
            {loading ? "Создание..." : `Создать ${form.containerCount > 1 ? `${form.containerCount} заявки` : "заявку"}`}
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.back()}>Отмена</Button>
        </div>
      </form>
    </div>
  );
}
