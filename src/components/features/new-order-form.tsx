"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Button, Input, Select, Textarea, Card, Tabs } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { RateCalculatorInput } from "@/components/ui/rate-calculator-input";
import { estimateCityDistance } from "@/lib/distances";
import {
  NOVOROSSIYSK_PORTS,
  CONTAINER_TYPES_DETAILED,
  SHIPPING_LINES,
  VAT_MODE_OPTIONS,
  CUSTOMS_REGIME_OPTIONS,
  PACKAGING_OPTIONS,
  mapDetailedContainerToLegacy,
  estimateTotalWeight,
  CONTAINER_CARRY_MODES,
  ADR_CLASS_OPTIONS,
  is20ftContainer,
  getContainerLabel,
  type PortCode,
} from "@/lib/order-options";

type Direction = "import_route" | "export_backhaul";

export function NewOrderForm() {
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
    dropoffContact: "",
    dropoffCoordinates: "",
    cargoName: "",
    customsRegime: "GTD",
    customsAddress: "",
    shippingLine: "Адмирал",
    containerTypeDetailed: "40DC",
    cargoWeight: "",
    containerCount: 1,
    readyDate: new Date().toISOString().split("T")[0],
    readyDateTo: "",
    deliveryDate: "",
    ratePrice: "",
    vatMode: "no_vat",
    paymentTerms: "14 дней",
    specialRequirements: "",
    packaging: "Паллеты",
    returnContainerRequired: true,
    isDangerousCargo: false,
    adrClasses: [] as number[],
    containerCarryMode: "",
    pickupContact: "",
    deliveryTime: "",
    exportPortCode: "NUTEP" as PortCode,
  });

  const distanceKm = useMemo(
    () => estimateCityDistance(form.pickupCity, form.dropoffCity),
    [form.pickupCity, form.dropoffCity]
  );
  const tareWeight = useMemo(
    () => estimateTotalWeight(
      form.cargoWeight ? Number(form.cargoWeight) : null,
      form.containerTypeDetailed
    ),
    [form.cargoWeight, form.containerTypeDetailed]
  );

  function update(field: string, value: string | number | boolean) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  function onPortChange(code: string) {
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

  function buildPayload() {
    return {
      orderDirection: direction,
      portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
      pickupType: direction === "import_route" ? "port" : "warehouse",
      pickupPointName: form.pickupPointName,
      pickupAddress: form.pickupAddress,
      pickupCity: form.pickupCity,
      dropoffPointName: form.dropoffCity,
      dropoffAddress: form.dropoffAddress,
      dropoffCity: form.dropoffCity,
      dropoffContact: direction === "import_route" ? (form.dropoffContact || null) : null,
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
      cargoWeight: form.cargoWeight ? Number(form.cargoWeight) : null,
      totalWeightEstimate: tareWeight,
      readyDate: form.readyDate,
      pickupTimeWindowTo: form.readyDateTo || null,
      deliveryDate: form.deliveryDate || null,
      deliveryTime: form.deliveryTime || null,
      ratePrice: Number(form.ratePrice),
      vatMode: form.vatMode,
      paymentTerms: form.paymentTerms,
      specialRequirements: form.specialRequirements,
      packaging: direction === "export_backhaul" ? form.packaging : null,
      returnContainerRequired: form.returnContainerRequired,
      isDangerousCargo: form.isDangerousCargo,
      adrClasses: form.isDangerousCargo ? form.adrClasses : [],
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
                onClick={() => router.push(`/shipper/orders/${o.id}`)}
                className="w-full text-left rounded-xl border border-border p-3 hover:bg-surface-hover transition-colors text-brand font-medium"
              >
                {o.orderNumber}
              </button>
            ))}
          </div>
        </Card>
        <div className="flex gap-3">
          <Button onClick={() => router.push("/shipper")}>К моим заявкам</Button>
          <Button variant="secondary" onClick={() => { setCreatedSummary(null); setForm((f) => ({ ...f, containerCount: 1 })); }}>
            Создать ещё
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Новая заявка на перевозку</h1>
        <p className="text-muted-foreground">Контейнер или груз в контейнере</p>
      </div>

      <Tabs
        tabs={[
          { id: "import_route", label: "Импорт" },
          { id: "export_backhaul", label: "Экспорт / Обратный груз" },
        ]}
        active={direction}
        onChange={(id) => setDirection(id as Direction)}
      />

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card title="Маршрут">
          {direction === "import_route" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Порт"
                options={Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label }))}
                value={form.portCode}
                onChange={(e) => onPortChange(e.target.value)}
                required
              />
              <CityAutocomplete label="Город погрузки" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} />
              <Input label="Адрес погрузки" value={form.pickupAddress} onChange={(e) => update("pickupAddress", e.target.value)} className="sm:col-span-2" />
              <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
              <Input label="Адрес выгрузки *" value={form.dropoffAddress} onChange={(e) => update("dropoffAddress", e.target.value)} required />
              <Input label="Координаты выгрузки (необяз.)" value={form.dropoffCoordinates} onChange={(e) => update("dropoffCoordinates", e.target.value)} placeholder="55.7558, 37.6173" />
              <Input label="Контакт на выгрузке (необяз.)" value={form.dropoffContact} onChange={(e) => update("dropoffContact", e.target.value)} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <CityAutocomplete label="Город погрузки *" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} required />
              <Input label="Адрес погрузки *" value={form.pickupAddress} onChange={(e) => update("pickupAddress", e.target.value)} required />
              <Input label="Контакт на погрузке" value={form.pickupContact} onChange={(e) => update("pickupContact", e.target.value)} />
              <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
              <Input label="Адрес выгрузки *" value={form.dropoffAddress} onChange={(e) => update("dropoffAddress", e.target.value)} required />
              <Select
                label="Порт выгрузки"
                options={Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label }))}
                value={form.exportPortCode}
                onChange={(e) => update("exportPortCode", e.target.value)}
              />
            </div>
          )}
        </Card>

        <Card title="Груз и тип контейнера">
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Наименование груза *" value={form.cargoName} onChange={(e) => update("cargoName", e.target.value)} required className="sm:col-span-2" />
            <Select label="Таможня" options={CUSTOMS_REGIME_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} value={form.customsRegime} onChange={(e) => update("customsRegime", e.target.value)} />
            {form.customsRegime === "TT" && (
              <Input label="Адрес таможни *" value={form.customsAddress} onChange={(e) => update("customsAddress", e.target.value)} required />
            )}
            <Select label="Морская линия" options={SHIPPING_LINES.map((l) => ({ value: l, label: l }))} value={form.shippingLine} onChange={(e) => update("shippingLine", e.target.value)} />
            <Select label="Тип контейнера" options={CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label }))} value={form.containerTypeDetailed} onChange={(e) => update("containerTypeDetailed", e.target.value)} />
            {is20ftContainer(form.containerTypeDetailed) && (
              <Select
                label="Как вести 20-футовый контейнер"
                options={[{ value: "", label: "Выберите способ" }, ...CONTAINER_CARRY_MODES.map((m) => ({ value: m.value, label: m.label }))]}
                value={form.containerCarryMode}
                onChange={(e) => update("containerCarryMode", e.target.value)}
              />
            )}
            <Input label="Вес груза, кг" type="number" value={form.cargoWeight} onChange={(e) => update("cargoWeight", e.target.value)} />
            {tareWeight && <p className="sm:col-span-2 text-xs text-muted-foreground">С учётом тары контейнера: ~{tareWeight.toLocaleString("ru-RU")} кг</p>}
            <Input label="Количество заявок" type="number" min={1} max={20} value={form.containerCount} onChange={(e) => update("containerCount", e.target.value)} />
            <Input label="Дата погрузки с *" type="date" value={form.readyDate} onChange={(e) => update("readyDate", e.target.value)} required />
            <Input label="Дата погрузки по" type="date" value={form.readyDateTo} onChange={(e) => update("readyDateTo", e.target.value)} />
            <Input label="Дата доставки" type="date" value={form.deliveryDate} onChange={(e) => update("deliveryDate", e.target.value)} />
            <Input label="Время доставки" type="time" value={form.deliveryTime} onChange={(e) => update("deliveryTime", e.target.value)} />
            {direction === "export_backhaul" && (
              <Select label="Упаковка" options={PACKAGING_OPTIONS.map((p) => ({ value: p, label: p }))} value={form.packaging} onChange={(e) => update("packaging", e.target.value)} />
            )}
            <label className="sm:col-span-2 flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.returnContainerRequired} onChange={(e) => update("returnContainerRequired", e.target.checked)} />
              Требуется возврат контейнера по инструкции линии
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.isDangerousCargo} onChange={(e) => update("isDangerousCargo", e.target.checked)} />
              Опасный груз / ADR
            </label>
            {form.isDangerousCargo && (
              <div className="sm:col-span-2 flex flex-wrap gap-2">
                {ADR_CLASS_OPTIONS.map((opt) => {
                  const cls = Number(opt.value);
                  const checked = form.adrClasses.includes(cls);
                  return (
                    <label key={opt.value} className="flex items-center gap-1.5 text-sm cursor-pointer rounded-lg border border-border px-2.5 py-1.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setForm((f) => ({
                            ...f,
                            adrClasses: checked
                              ? f.adrClasses.filter((c) => c !== cls)
                              : [...f.adrClasses, cls],
                          }));
                        }}
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </Card>

        <Card title="Стоимость">
          <div className="grid gap-4 sm:grid-cols-2">
            <RateCalculatorInput
              label="Ставка перевозчику (₽) *"
              value={form.ratePrice}
              onChange={(v) => update("ratePrice", v)}
              required
              distanceKm={distanceKm}
            />
            <Select label="Форма оплаты (НДС)" options={VAT_MODE_OPTIONS.map((v) => ({ value: v.value, label: v.label }))} value={form.vatMode} onChange={(e) => update("vatMode", e.target.value)} />
            <Input label="Условия оплаты" value={form.paymentTerms} onChange={(e) => update("paymentTerms", e.target.value)} />
            <div className="sm:col-span-2">
              <Textarea label="Особые условия" value={form.specialRequirements} onChange={(e) => update("specialRequirements", e.target.value)} />
            </div>
          </div>
        </Card>

        <div className="flex gap-3">
          <Button type="submit" size="lg" disabled={loading}>{loading ? "Создание..." : `Создать ${form.containerCount > 1 ? `${form.containerCount} заявки` : "заявку"}`}</Button>
          <Button type="button" variant="secondary" onClick={() => router.back()}>Отмена</Button>
        </div>
      </form>
    </div>
  );
}
