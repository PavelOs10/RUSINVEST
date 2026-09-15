"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Pencil, Archive, Trash2 } from "lucide-react";
import { Button, Input, Card, EmptyState, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { formatCurrency } from "@/lib/utils";
import {
  LEASING_AVAILABILITY,
  LEASING_CALC,
  LEASING_CONDITIONS,
  LEASING_PUBLISH_STATUSES,
  LEASING_REGIONS,
  LEASING_SOURCE_TYPES,
  LEASING_VEHICLE_KINDS,
  LEASING_VEHICLE_SUBTYPES,
  leasingKindLabel,
  leasingPublishLabel,
  leasingSourceLabel,
  parseSpecs,
  type LeasingSpecs,
} from "@/lib/leasing";

type Offer = {
  id: string;
  title: string;
  sku: string | null;
  vehicleKind: string;
  vehicleSubtype: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  condition: string | null;
  specs: string | null;
  specsJson: LeasingSpecs;
  photos: string[];
  imageUrl: string | null;
  region: string | null;
  monthlyPayment: number | null;
  price: number | null;
  priceOld: number | null;
  vatIncluded: boolean;
  advanceFromPct: number;
  termMinMonths: number;
  termMaxMonths: number;
  availabilityStatus: string;
  quantity: number | null;
  sourceType: string;
  partnerId: string | null;
  partnerName: string | null;
  externalId: string | null;
  lastSyncedAt: string | null;
  syncStatus: string | null;
  needsReview: boolean;
  publishStatus: string;
  calcRateAnnualPct: number;
  residualValuePct: number;
  warrantyNotes: string | null;
  partnerOffersAvailable: boolean;
  isActive: boolean;
};

type Partner = {
  id: string;
  name: string;
  brand?: string | null;
  autoPublish: boolean;
  isActive: boolean;
  offersCount: number;
  hasApiKey: boolean;
};

const emptyForm = {
  title: "",
  sku: "",
  vehicleKind: "truck",
  vehicleSubtype: "tractor",
  brand: "",
  model: "",
  year: "",
  condition: "new",
  region: "Москва",
  price: "",
  priceOld: "",
  vatIncluded: true,
  advanceFromPct: String(LEASING_CALC.defaultAdvancePct),
  termMinMonths: String(LEASING_CALC.minTermMonths),
  termMaxMonths: String(LEASING_CALC.maxTermMonths),
  availabilityStatus: "in_stock",
  quantity: "1",
  publishStatus: "published",
  sourceType: "manual",
  partnerId: "",
  externalId: "",
  warrantyNotes: "",
  partnerOffersAvailable: true,
  calcRateAnnualPct: String(LEASING_CALC.annualRatePercent),
  residualValuePct: String(LEASING_CALC.residualValuePct),
  photos: [] as string[],
  mileageKm: "",
  powerHp: "",
  wheelFormula: "4x2",
  ecoClass: "Euro 6",
  gearbox: "I-Shift",
  retarder: true,
  axleCount: "3",
  suspension: "пневмо",
  payloadTons: "",
  containerFit: ["40"] as string[],
  extendable: false,
  extra: "",
};

export default function AdminLeasingOffersPage() {
  const [offers, setOffers] = useState<Offer[] | null>(null);
  const [partners, setPartners] = useState<Partner[]>([]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [newPartnerName, setNewPartnerName] = useState("");
  const [shownKey, setShownKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [oRes, pRes] = await Promise.all([
      fetch("/api/leasing-offers?all=1"),
      fetch("/api/leasing-partners"),
    ]);
    const oJson = await oRes.json();
    const pJson = await pRes.json();
    setOffers(oJson.offers ?? []);
    setPartners(pJson.partners ?? []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function openNew() {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  }

  function openEdit(o: Offer) {
    setEditing(o);
    const specs = parseSpecs(o.specsJson, o.vehicleKind);
    setForm({
      ...emptyForm,
      title: o.title,
      sku: o.sku ?? "",
      vehicleKind: o.vehicleKind,
      vehicleSubtype: o.vehicleSubtype ?? (o.vehicleKind === "truck" ? "tractor" : "curtainsider"),
      brand: o.brand ?? "",
      model: o.model ?? "",
      year: o.year != null ? String(o.year) : "",
      condition: o.condition ?? "new",
      region: o.region ?? "",
      price: o.price != null ? String(o.price) : "",
      priceOld: o.priceOld != null ? String(o.priceOld) : "",
      vatIncluded: o.vatIncluded,
      advanceFromPct: String(o.advanceFromPct ?? LEASING_CALC.defaultAdvancePct),
      termMinMonths: String(o.termMinMonths ?? LEASING_CALC.minTermMonths),
      termMaxMonths: String(o.termMaxMonths ?? LEASING_CALC.maxTermMonths),
      availabilityStatus: o.availabilityStatus ?? "in_stock",
      quantity: o.quantity != null ? String(o.quantity) : "",
      publishStatus: o.publishStatus,
      sourceType: o.sourceType,
      partnerId: o.partnerId ?? "",
      externalId: o.externalId ?? "",
      warrantyNotes: o.warrantyNotes ?? "",
      partnerOffersAvailable: o.partnerOffersAvailable,
      calcRateAnnualPct: String(o.calcRateAnnualPct ?? LEASING_CALC.annualRatePercent),
      residualValuePct: String(o.residualValuePct ?? LEASING_CALC.residualValuePct),
      photos: o.photos || [],
      mileageKm: specs.kind === "truck" && specs.mileageKm != null ? String(specs.mileageKm) : "",
      powerHp: specs.kind === "truck" && specs.powerHp != null ? String(specs.powerHp) : "",
      wheelFormula: specs.kind === "truck" ? specs.wheelFormula || "4x2" : "4x2",
      ecoClass: specs.kind === "truck" ? specs.ecoClass || "Euro 6" : "Euro 6",
      gearbox: specs.kind === "truck" ? specs.gearbox || "" : "",
      retarder: specs.kind === "truck" ? Boolean(specs.retarder) : true,
      axleCount: specs.kind === "trailer" && specs.axleCount != null ? String(specs.axleCount) : "3",
      suspension: specs.kind === "trailer" ? specs.suspension || "пневмо" : "пневмо",
      payloadTons: specs.kind === "trailer" && specs.payloadTons != null ? String(specs.payloadTons) : "",
      containerFit: specs.kind === "trailer" ? specs.containerFit || [] : [],
      extendable: specs.kind === "trailer" ? Boolean(specs.extendable) : false,
      extra: (specs.extra || []).join(", "),
    });
    setOpen(true);
  }

  function specsJsonFromForm(): LeasingSpecs {
    if (form.vehicleKind === "trailer") {
      return {
        kind: "trailer",
        axleCount: form.axleCount ? Number(form.axleCount) : null,
        suspension: form.suspension || null,
        payloadTons: form.payloadTons ? Number(form.payloadTons) : null,
        containerFit: form.containerFit.filter((x): x is "20" | "40" | "45" => x === "20" || x === "40" || x === "45"),
        extendable: form.extendable,
        extra: form.extra ? form.extra.split(",").map((s) => s.trim()).filter(Boolean) : [],
      };
    }
    return {
      kind: "truck",
      mileageKm: form.mileageKm ? Number(form.mileageKm) : null,
      powerHp: form.powerHp ? Number(form.powerHp) : null,
      wheelFormula: form.wheelFormula || null,
      ecoClass: form.ecoClass || null,
      gearbox: form.gearbox || null,
      retarder: form.retarder,
      extra: form.extra ? form.extra.split(",").map((s) => s.trim()).filter(Boolean) : [],
    };
  }

  async function save() {
    setSaving(true);
    const body = {
      title: form.title,
      sku: form.sku,
      vehicleKind: form.vehicleKind,
      vehicleSubtype: form.vehicleSubtype,
      brand: form.brand,
      model: form.model,
      year: form.year ? Number(form.year) : null,
      condition: form.condition,
      region: form.region,
      price: form.price ? Number(form.price) : null,
      priceOld: form.priceOld ? Number(form.priceOld) : null,
      vatIncluded: form.vatIncluded,
      advanceFromPct: Number(form.advanceFromPct),
      termMinMonths: Number(form.termMinMonths),
      termMaxMonths: Number(form.termMaxMonths),
      availabilityStatus: form.availabilityStatus,
      quantity: form.quantity ? Number(form.quantity) : null,
      publishStatus: form.publishStatus,
      sourceType: form.sourceType,
      partnerId: form.partnerId || null,
      externalId: form.externalId || null,
      warrantyNotes: form.warrantyNotes,
      partnerOffersAvailable: form.partnerOffersAvailable,
      calcRateAnnualPct: Number(form.calcRateAnnualPct),
      residualValuePct: Number(form.residualValuePct),
      photos: form.photos,
      imageUrl: form.photos[0] || null,
      specsJson: specsJsonFromForm(),
    };
    const url = editing ? `/api/leasing-offers/${editing.id}` : "/api/leasing-offers";
    const res = await fetch(url, {
      method: editing ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setSaving(false);
    if (res.ok) {
      setOpen(false);
      load();
    } else alert((await res.json()).error || "Ошибка сохранения");
  }

  async function remove(id: string) {
    if (!confirm("Снять с публикации / удалить черновик?")) return;
    await fetch(`/api/leasing-offers/${id}`, { method: "DELETE" });
    load();
  }

  async function uploadPhoto(file: File): Promise<string | null> {
    const fd = new FormData();
    fd.set("file", file);
    if (editing) fd.set("offerId", editing.id);
    const res = await fetch("/api/leasing-offers/photos", { method: "POST", body: fd });
    const json = await res.json();
    if (res.ok && json.url) return json.url as string;
    alert(json.error || "Не удалось загрузить фото");
    return null;
  }

  async function onOfferPhotos(next: DropFile[]) {
    const urls: string[] = [];
    for (const f of next) {
      if (f.file) {
        const url = await uploadPhoto(f.file);
        if (url) urls.push(url);
      } else if (f.url) {
        urls.push(f.url);
      }
    }
    setForm((p) => ({ ...p, photos: urls }));
  }

  async function createPartner() {
    if (!newPartnerName.trim()) return;
    const res = await fetch("/api/leasing-partners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newPartnerName, autoPublish: false }),
    });
    const json = await res.json();
    if (res.ok) {
      setShownKey(json.partner.apiKey);
      setNewPartnerName("");
      load();
    } else alert(json.error || "Ошибка");
  }

  const f = (k: keyof typeof emptyForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((p) => ({ ...p, [k]: e.target.value }));

  const subtypes = LEASING_VEHICLE_SUBTYPES.filter((s) => s.kind === form.vehicleKind);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Лизинговые предложения</h1>
          <p className="text-sm text-muted-foreground">Каталог техники: ручные карточки и данные партнёров</p>
        </div>
        <Button onClick={openNew}>
          <Plus size={16} /> Добавить
        </Button>
      </div>

      <Card className="p-4">
        <h2 className="mb-3 text-sm font-semibold">Партнёры / API</h2>
        <div className="mb-3 flex flex-wrap gap-2">
          <Input
            placeholder="Название партнёра"
            value={newPartnerName}
            onChange={(e) => setNewPartnerName(e.target.value)}
          />
          <Button type="button" variant="secondary" onClick={createPartner}>
            Создать партнёра
          </Button>
        </div>
        {shownKey && (
          <p className="mb-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
            Ключ API показывается один раз, повторный просмотр невозможен:{" "}
            <code className="break-all font-mono">{shownKey}</code>
          </p>
        )}
        <div className="overflow-x-auto text-sm">
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-1">Партнёр</th>
                <th>Автопубликация</th>
                <th>Карточек</th>
                <th>Ключ</th>
              </tr>
            </thead>
            <tbody>
              {partners.map((p) => (
                <tr key={p.id} className="border-t border-border/60">
                  <td className="py-2">{p.name}</td>
                  <td>{p.autoPublish ? "да" : "на модерацию"}</td>
                  <td>{p.offersCount}</td>
                  <td>{p.hasApiKey ? "есть" : "нет"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {offers === null ? (
        <LoadingSpinner />
      ) : offers.length === 0 ? (
        <EmptyState title="Нет предложений" description="Добавьте первое предложение по кнопке выше" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated">
              <tr>
                {["Название", "Тип", "Источник", "Платёж от", "Регион", "Статус", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-medium text-muted-foreground">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {offers.map((o) => (
                <tr key={o.id} className="border-b border-border/50 last:border-0 hover:bg-surface-hover">
                  <td className="px-4 py-3 font-medium">
                    {o.title}
                    {o.needsReview && <span className="ml-2 text-xs text-amber-700">требует проверки</span>}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{leasingKindLabel(o.vehicleKind)}</td>
                  <td className="px-4 py-3">{o.partnerName || leasingSourceLabel(o.sourceType)}</td>
                  <td className="px-4 py-3">{o.monthlyPayment != null ? formatCurrency(o.monthlyPayment) : "—"}</td>
                  <td className="px-4 py-3">{o.region || "—"}</td>
                  <td className="px-4 py-3">{leasingPublishLabel(o.publishStatus)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button type="button" className="rounded-lg p-1.5 hover:bg-surface-hover" onClick={() => openEdit(o)}>
                        <Pencil size={14} />
                      </button>
                      <button
                        type="button"
                        className="rounded-lg p-1.5 text-red-500 hover:bg-surface-hover"
                        onClick={() => remove(o.id)}
                      >
                        {o.publishStatus === "draft" ? <Trash2 size={14} /> : <Archive size={14} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ResizableModal
        open={open}
        onClose={() => setOpen(false)}
        title={editing ? "Редактировать предложение" : "Новое предложение"}
        storageKey="admin-leasing-offer"
        defaultWidthRatio={0.7}
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button onClick={save} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Название *" value={form.title} onChange={f("title")} />
            <Input label="Артикул / ID" value={form.sku} onChange={f("sku")} />
            <Select
              label="Тип ТС"
              value={form.vehicleKind}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  vehicleKind: e.target.value,
                  vehicleSubtype: e.target.value === "truck" ? "tractor" : "curtainsider",
                }))
              }
              options={LEASING_VEHICLE_KINDS.map((k) => ({ value: k.value, label: k.label }))}
            />
            <Select
              label="Подтип"
              value={form.vehicleSubtype}
              onChange={f("vehicleSubtype")}
              options={subtypes.map((s) => ({ value: s.value, label: s.label }))}
            />
            <Input label="Марка" value={form.brand} onChange={f("brand")} />
            <Input label="Модель" value={form.model} onChange={f("model")} />
            <Input label="Год" type="number" value={form.year} onChange={f("year")} />
            <Select
              label="Состояние"
              value={form.condition}
              onChange={f("condition")}
              options={LEASING_CONDITIONS.map((k) => ({ value: k.value, label: k.label }))}
            />
            <SearchableSelect
              label="Регион"
              value={form.region}
              onChange={(v) => setForm((p) => ({ ...p, region: v }))}
              options={LEASING_REGIONS}
              placeholder="Выберите регион"
            />
            <Select
              label="Наличие"
              value={form.availabilityStatus}
              onChange={f("availabilityStatus")}
              options={LEASING_AVAILABILITY.map((k) => ({ value: k.value, label: k.label }))}
            />
          </div>

          {form.vehicleKind === "truck" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Пробег, км" value={form.mileageKm} onChange={f("mileageKm")} />
              <Input label="Мощность, л.с." value={form.powerHp} onChange={f("powerHp")} />
              <Input label="Колёсная формула" value={form.wheelFormula} onChange={f("wheelFormula")} />
              <Input label="Экокласс" value={form.ecoClass} onChange={f("ecoClass")} />
              <Input label="КПП" value={form.gearbox} onChange={f("gearbox")} />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-[var(--brand)]"
                  checked={form.retarder}
                  onChange={(e) => setForm((p) => ({ ...p, retarder: e.target.checked }))}
                />
                Ретардер
              </label>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Осей" value={form.axleCount} onChange={f("axleCount")} />
              <Input label="Подвеска" value={form.suspension} onChange={f("suspension")} />
              <Input label="Нагрузка, т" value={form.payloadTons} onChange={f("payloadTons")} />
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-[var(--brand)]"
                  checked={form.extendable}
                  onChange={(e) => setForm((p) => ({ ...p, extendable: e.target.checked }))}
                />
                Раздвижной
              </label>
              <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2">
                {(["20", "40", "45"] as const).map((s) => (
                  <label key={s} className="flex items-center gap-1">
                    <input
                      type="checkbox"
                      className="accent-[var(--brand)]"
                      checked={form.containerFit.includes(s)}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          containerFit: e.target.checked
                            ? [...p.containerFit, s]
                            : p.containerFit.filter((x) => x !== s),
                        }))
                      }
                    />
                    {s} фт
                  </label>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Цена, ₽" type="number" value={form.price} onChange={f("price")} />
            <Input label="Аванс от, %" type="number" value={form.advanceFromPct} onChange={f("advanceFromPct")} />
            <Input label="Срок до, мес." type="number" value={form.termMaxMonths} onChange={f("termMaxMonths")} />
            <Input label="Ставка расчёта, % годовых" value={form.calcRateAnnualPct} onChange={f("calcRateAnnualPct")} />
            <Input label="Остаточная стоимость, %" value={form.residualValuePct} onChange={f("residualValuePct")} />
            <Select
              label="Публикация"
              value={form.publishStatus}
              onChange={f("publishStatus")}
              options={LEASING_PUBLISH_STATUSES.map((k) => ({ value: k.value, label: k.label }))}
            />
            <Select
              label="Источник"
              value={form.sourceType}
              onChange={f("sourceType")}
              options={LEASING_SOURCE_TYPES.map((k) => ({ value: k.value, label: k.label }))}
            />
            <Select
              label="Партнёр"
              value={form.partnerId}
              onChange={f("partnerId")}
              options={[{ value: "", label: "—" }, ...partners.map((p) => ({ value: p.id, label: p.brand || p.name }))]}
            />
            <Input label="Внешний ID" value={form.externalId} onChange={f("externalId")} />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[var(--brand)]"
              checked={form.vatIncluded}
              onChange={(e) => setForm((p) => ({ ...p, vatIncluded: e.target.checked }))}
            />
            НДС включён
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-[var(--brand)]"
              checked={form.partnerOffersAvailable}
              onChange={(e) => setForm((p) => ({ ...p, partnerOffersAvailable: e.target.checked }))}
            />
            Возможны предложения нескольких партнёров
          </label>
          <Textarea
            label="Гарантия / FAQ (не фильтр каталога)"
            value={form.warrantyNotes}
            onChange={f("warrantyNotes")}
          />
          <div>
            <p className="mb-2 text-sm font-medium">Фотографии</p>
            <FileDropzone
              files={form.photos.map((src, index) => ({
                id: src,
                name: `Фото ${index + 1}`,
                url: src,
                isCover: index === 0,
              }))}
              onChange={(next) => void onOfferPhotos(next)}
              accept="image/jpeg,image/png,image/webp"
              label="Перетащите фото или нажмите, чтобы выбрать"
              coverHint="Нажмите на фото, чтобы сделать его первым в карточке"
            />
          </div>
        </div>
      </ResizableModal>
    </div>
  );
}
