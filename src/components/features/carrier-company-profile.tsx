"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Calendar, Loader2, Pencil, Save, Star, Truck, X } from "lucide-react";
import { Button, Card, Input, Select } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { useToast } from "@/components/ui/toast";
import { COMPANY_STATUS_LABELS } from "@/lib/constants";
import { RISK_LEVEL_HINTS } from "@/lib/company-scoring";
import { VAT_MODE_OPTIONS } from "@/lib/order-options";
import { TAX_REGIME_OPTIONS } from "@/lib/status-semantics";
import { maskPhoneInput } from "@/lib/formatters";
import { formatDate } from "@/lib/utils";

type Factor = { title: string; ok: boolean; action?: string };

type CompanyProfile = {
  id: string;
  companyName: string;
  inn?: string | null;
  kpp?: string | null;
  ogrn?: string | null;
  city?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  vatMode?: string | null;
  taxRegime?: string | null;
  bankName?: string | null;
  bankBik?: string | null;
  settlementAccount?: string | null;
  correspondentAccount?: string | null;
  tripDocumentDeadlineHours?: number | null;
  blockPaymentUntilDocsConfirmed?: boolean | null;
  status: string;
  riskLevel?: string | null;
  riskHint?: string | null;
  rating?: number | null;
  manager?: string | null;
  managerContact?: string | null;
  createdAt?: string;
  summary?: {
    registeredAt: string;
    daysOnPlatform: number;
    completedTrips: number;
    rating: number;
    factors: Factor[];
  };
};

const RISK_DOT: Record<string, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-500",
  red: "bg-red-500",
};

const EMPTY_FORM = {
  companyName: "",
  inn: "",
  kpp: "",
  ogrn: "",
  city: "",
  address: "",
  contactPerson: "",
  phone: "",
  email: "",
  vatMode: "vat_22",
  taxRegime: "osn",
  bankName: "",
  bankBik: "",
  settlementAccount: "",
  correspondentAccount: "",
  tripDocumentDeadlineHours: "72",
  blockPaymentUntilDocsConfirmed: true,
};

function ViewRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium text-foreground">{value?.trim() || "—"}</p>
    </div>
  );
}

export function CarrierCompanyProfile() {
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/companies/me");
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось загрузить профиль");
      setCompany(data);
      setForm({
        companyName: data.companyName || "",
        inn: data.inn || "",
        kpp: data.kpp || "",
        ogrn: data.ogrn || "",
        city: data.city || "",
        address: data.address || "",
        contactPerson: data.contactPerson || "",
        phone: data.phone ? maskPhoneInput(data.phone) || data.phone : "",
        email: data.email || "",
        vatMode: data.vatMode || "vat_22",
        taxRegime: data.taxRegime || "osn",
        bankName: data.bankName || "",
        bankBik: data.bankBik || "",
        settlementAccount: data.settlementAccount || "",
        correspondentAccount: data.correspondentAccount || "",
        tripDocumentDeadlineHours: String(data.tripDocumentDeadlineHours || 72),
        blockPaymentUntilDocsConfirmed: data.blockPaymentUntilDocsConfirmed !== false,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/companies/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          tripDocumentDeadlineHours: Number(form.tripDocumentDeadlineHours) || 72,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось сохранить");
      toast("Профиль компании сохранён");
      setEditing(false);
      await load();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Ошибка сохранения";
      setError(message);
      toast(message, "error");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        Загрузка профиля…
      </div>
    );
  }

  if (!company) {
    return <p className="text-sm text-red-500">{error || "Компания не найдена"}</p>;
  }

  const riskLevel = company.riskLevel;
  const riskTooltip =
    company.riskHint ||
    (riskLevel && RISK_LEVEL_HINTS[riskLevel as keyof typeof RISK_LEVEL_HINTS]) ||
    "Надёжность считается по заполненности профиля, рейсам и документам";
  const summary = company.summary;
  const rating = summary?.rating ?? company.rating;

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-brand/10 p-3 text-brand">
            <Building2 size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Профиль компании</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Реквизиты, налоги и банковские данные для документов</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-border px-3 py-1 text-sm text-muted-foreground">
            {COMPANY_STATUS_LABELS[company.status] || company.status}
          </span>
          {!editing ? (
            <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
              <Pencil size={16} />
              Редактировать
            </Button>
          ) : (
            <Button type="button" variant="ghost" onClick={() => { setEditing(false); void load(); }}>
              <X size={16} />
              Отмена
            </Button>
          )}
        </div>
      </div>

      {summary && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar size={13} /> На платформе
            </p>
            <p className="mt-1 text-lg font-semibold">{summary.daysOnPlatform} дн.</p>
            <p className="text-xs text-muted-foreground">с {formatDate(summary.registeredAt)}</p>
          </Card>
          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Star size={13} /> Рейтинг
            </p>
            <p className="mt-1 text-lg font-semibold">{rating?.toLocaleString("ru-RU", { maximumFractionDigits: 1 }) || "—"}</p>
            <p className="text-xs text-muted-foreground">из 5</p>
          </Card>
          <Card className="p-4">
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Truck size={13} /> Перевозки
            </p>
            <p className="mt-1 text-lg font-semibold">{summary.completedTrips}</p>
            <p className="text-xs text-muted-foreground">завершённых рейсов</p>
          </Card>
          <HoverTooltip text={riskTooltip}>
            <Card className="p-4 cursor-help">
              <p className="text-xs text-muted-foreground">Надёжность</p>
              <p className="mt-1 inline-flex items-center gap-2 text-lg font-semibold">
                <span className={`h-2.5 w-2.5 rounded-full ${riskLevel && RISK_DOT[riskLevel] ? RISK_DOT[riskLevel] : "bg-slate-300"}`} />
                {riskLevel === "green" ? "Стабильная" : riskLevel === "yellow" ? "Требует внимания" : riskLevel === "red" ? "Есть риски" : "Не оценена"}
              </p>
            </Card>
          </HoverTooltip>
        </div>
      )}

      {summary?.factors && (
        <Card>
          <h2 className="text-sm font-semibold">Что влияет на рейтинг</h2>
          <ul className="mt-3 space-y-2">
            {summary.factors.map((f) => (
              <li key={f.title} className="flex items-start gap-2 text-sm">
                <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${f.ok ? "bg-emerald-500" : "bg-amber-400"}`} />
                <span>
                  <span className="font-medium">{f.title}</span>
                  {!f.ok && f.action ? <span className="block text-xs text-muted-foreground">{f.action}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card>
          <h2 className="mb-4 text-sm font-semibold">Основные данные</h2>
          {editing ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input label="Название компании" value={form.companyName} onChange={(e) => update("companyName", e.target.value)} required />
              </div>
              <Input label="ИНН" value={form.inn} onChange={(e) => update("inn", e.target.value.replace(/\D/g, "").slice(0, 12))} inputMode="numeric" />
              <Input label="КПП" optional value={form.kpp} onChange={(e) => update("kpp", e.target.value.replace(/\D/g, "").slice(0, 9))} />
              <Input label="ОГРН" optional value={form.ogrn} onChange={(e) => update("ogrn", e.target.value.replace(/\D/g, "").slice(0, 15))} />
              <CityAutocomplete label="Город" value={form.city} onChange={(v) => update("city", v)} />
              <Input label="Контактное лицо" optional value={form.contactPerson} onChange={(e) => update("contactPerson", e.target.value)} />
              <Input label="Телефон" optional value={form.phone} onChange={(e) => update("phone", maskPhoneInput(e.target.value) || e.target.value)} />
              <Input label="Email" optional type="email" value={form.email} onChange={(e) => update("email", e.target.value)} />
              <div className="sm:col-span-2">
                <Input label="Адрес" optional value={form.address} onChange={(e) => update("address", e.target.value)} />
              </div>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <ViewRow label="Название" value={company.companyName} />
              <ViewRow label="ИНН" value={company.inn} />
              <ViewRow label="КПП" value={company.kpp} />
              <ViewRow label="ОГРН" value={company.ogrn} />
              <ViewRow label="Город" value={company.city} />
              <ViewRow label="Контакт" value={company.contactPerson} />
              <ViewRow label="Телефон" value={company.phone} />
              <ViewRow label="Email" value={company.email} />
              <div className="sm:col-span-2">
                <ViewRow label="Адрес" value={company.address} />
              </div>
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-4 text-sm font-semibold">Налоги и НДС</h2>
          {editing ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Select
                label="Налоговый режим"
                options={[...TAX_REGIME_OPTIONS]}
                value={form.taxRegime}
                onChange={(e) => update("taxRegime", e.target.value)}
              />
              <Select
                label="Режим НДС"
                options={[...VAT_MODE_OPTIONS]}
                value={form.vatMode}
                onChange={(e) => update("vatMode", e.target.value)}
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <ViewRow
                label="Налоговый режим"
                value={TAX_REGIME_OPTIONS.find((o) => o.value === company.taxRegime)?.label}
              />
              <ViewRow label="НДС" value={VAT_MODE_OPTIONS.find((o) => o.value === company.vatMode)?.label} />
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-1 text-sm font-semibold">Банковские реквизиты</h2>
          <p className="mb-4 text-xs text-muted-foreground">Используются в счетах и УПД, повторно вводить не нужно</p>
          {editing ? (
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Input label="Банк" value={form.bankName} onChange={(e) => update("bankName", e.target.value)} placeholder="ПАО Сбербанк" />
              <Input label="БИК" value={form.bankBik} onChange={(e) => update("bankBik", e.target.value.replace(/\D/g, "").slice(0, 9))} inputMode="numeric" />
              <Input label="Расчётный счёт" value={form.settlementAccount} onChange={(e) => update("settlementAccount", e.target.value.replace(/\D/g, "").slice(0, 20))} />
              <Input label="Корр. счёт" optional value={form.correspondentAccount} onChange={(e) => update("correspondentAccount", e.target.value.replace(/\D/g, "").slice(0, 20))} />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <ViewRow label="Банк" value={company.bankName} />
              <ViewRow label="БИК" value={company.bankBik} />
              <ViewRow label="Расчётный счёт" value={company.settlementAccount} />
              <ViewRow label="Корр. счёт" value={company.correspondentAccount} />
            </div>
          )}
        </Card>

        <Card>
          <h2 className="mb-1 text-sm font-semibold">Документы по рейсам</h2>
          <p className="mb-4 text-xs text-muted-foreground">Норматив сдачи комплекта и связь с выплатой — настраиваются, без жёсткой блокировки</p>
          {editing ? (
            <div className="space-y-3">
              <Input
                label="Срок загрузки документов после завершения рейса, часов"
                type="number"
                min={1}
                value={form.tripDocumentDeadlineHours}
                onChange={(e) => update("tripDocumentDeadlineHours", e.target.value)}
              />
              <label className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-1 accent-brand"
                  checked={form.blockPaymentUntilDocsConfirmed}
                  onChange={(e) => update("blockPaymentUntilDocsConfirmed", e.target.checked)}
                />
                Блокировать выплату до подтверждения комплекта. Снимите галочку, если возможны моментальные выплаты до оригиналов.
              </label>
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <ViewRow label="Срок сдачи документов" value={`${company.tripDocumentDeadlineHours ?? 72} ч`} />
              <ViewRow
                label="Выплата"
                value={company.blockPaymentUntilDocsConfirmed === false ? "Не блокируется комплектом" : "После подтверждения комплекта"}
              />
            </div>
          )}
        </Card>

        {error && <p className="text-sm text-red-500">{error}</p>}

        {editing && (
          <div className="sticky bottom-4 z-20 flex justify-end rounded-2xl border border-border bg-surface/95 p-3 shadow-lg backdrop-blur">
            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {saving ? "Сохранение…" : "Сохранить"}
            </Button>
          </div>
        )}
      </form>
    </div>
  );
}
