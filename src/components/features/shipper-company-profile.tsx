"use client";

import { useCallback, useEffect, useState } from "react";
import { Building2, Calendar, Loader2, Pencil, Save, X } from "lucide-react";
import { Button, Card, Input, Textarea } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { useToast } from "@/components/ui/toast";
import { COMPANY_STATUS_LABELS } from "@/lib/constants";
import { VAT_MODE_OPTIONS } from "@/lib/order-options";
import { TAX_REGIME_OPTIONS } from "@/lib/status-semantics";
import { maskPhoneInput } from "@/lib/formatters";
import { formatDate, formatDateTime } from "@/lib/utils";
import { parseJsonList } from "@/lib/shipper-profile";
import { DocumentListItem, DocumentUpload } from "@/components/features/document-upload";

type Check = { title: string; ok: boolean; action?: string };
type Signer = { name: string; title: string };
type Site = { name: string; address: string };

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
  edoOperator?: string | null;
  edoId?: string | null;
  logisticsProfile?: string | null;
  standardRequirements?: string | null;
  signersJson?: unknown;
  sitesJson?: unknown;
  profileUpdatedAt?: string | null;
  status: string;
  createdAt?: string;
  completeness?: { percent: number; checks: Check[] };
  audit?: Array<{ id: string; summary: string; createdAt: string; user?: { fullName: string } | null }>;
  revisions?: Array<{
    id: string;
    version: number;
    changedFields: string[];
    createdAt: string;
    actor?: { fullName: string } | null;
  }>;
  documents?: Array<{
    id: string;
    fileName: string;
    documentType: string;
    verificationStatus: string;
    uploadedAt?: string | Date | null;
  }>;
  profileVersion?: number;
  profileNeedsReview?: boolean;
  summary?: { registeredAt: string; daysOnPlatform: number; completedTrips: number; factors: Check[] };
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
  edoOperator: "",
  edoId: "",
  logisticsProfile: "",
  standardRequirements: "",
  signersText: "",
  sitesText: "",
};

function linesToSigners(text: string): Signer[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, title = ""] = line.split("|").map((s) => s.trim());
      return { name, title };
    });
}

function linesToSites(text: string): Site[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [name, address = ""] = line.split("|").map((s) => s.trim());
      return address ? { name, address } : { name: "", address: name };
    });
}

function signersToLines(value: unknown) {
  return parseJsonList(value)
    .map((row) => [row.name, row.title].filter(Boolean).join(" | "))
    .join("\n");
}

function sitesToLines(value: unknown) {
  return parseJsonList(value)
    .map((row) => [row.name, row.address].filter(Boolean).join(" | "))
    .join("\n");
}

function ViewRow({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{value || "—"}</dd>
    </div>
  );
}

export function ShipperCompanyProfile() {
  const toast = useToast();
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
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
        phone: data.phone || "",
        email: data.email || "",
        vatMode: data.vatMode || "vat_22",
        taxRegime: data.taxRegime || "osn",
        bankName: data.bankName || "",
        bankBik: data.bankBik || "",
        settlementAccount: data.settlementAccount || "",
        correspondentAccount: data.correspondentAccount || "",
        edoOperator: data.edoOperator || "",
        edoId: data.edoId || "",
        logisticsProfile: data.logisticsProfile || "",
        standardRequirements: data.standardRequirements || "",
        signersText: signersToLines(data.signersJson),
        sitesText: sitesToLines(data.sitesJson),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка");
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

  async function fillByInn() {
    if (!form.inn.trim()) return;
    setLookingUp(true);
    try {
      const res = await fetch(`/api/companies/lookup?inn=${encodeURIComponent(form.inn)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "ИНН не найден");
      setForm((prev) => ({
        ...prev,
        companyName: data.companyName || prev.companyName,
        kpp: data.kpp || prev.kpp,
        ogrn: data.ogrn || prev.ogrn,
        city: data.city || prev.city,
        address: data.address || prev.address,
      }));
      toast("Реквизиты подставлены по ИНН");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Не удалось заполнить по ИНН", "error");
    } finally {
      setLookingUp(false);
    }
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
          signersJson: linesToSigners(form.signersText),
          sitesJson: linesToSites(form.sitesText),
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

  const completeness = company.completeness;
  const factors = completeness?.checks || company.summary?.factors || [];

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-brand/10 p-3 text-brand">
            <Building2 size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-foreground">Профиль компании</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Реквизиты, ЭДО, площадки и требования. Они подставляются в новые заявки и документы.
            </p>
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

      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Calendar size={13} /> На платформе
          </p>
          <p className="mt-1 text-lg font-semibold">{company.summary?.daysOnPlatform ?? "—"} дн.</p>
          <p className="text-xs text-muted-foreground">
            с {company.summary?.registeredAt ? formatDate(company.summary.registeredAt) : "—"}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Заполненность профиля</p>
          <p className="mt-1 text-lg font-semibold">{completeness?.percent ?? 0}%</p>
          <p className="text-xs text-muted-foreground">
            {company.profileUpdatedAt ? `обновлён ${formatDateTime(company.profileUpdatedAt)}` : "ещё не сохраняли"}
            {company.profileVersion ? ` · версия ${company.profileVersion}` : ""}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Завершённые перевозки</p>
          <p className="mt-1 text-lg font-semibold">{company.summary?.completedTrips ?? 0}</p>
        </Card>
      </div>

      {company.profileNeedsReview && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Критичные реквизиты изменены и ожидают проверки РУСИНВЕСТ. Операции не блокируются автоматически.
        </div>
      )}

      {factors.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold">Что ещё заполнить</h2>
          <ul className="mt-3 space-y-2">
            {factors.map((f) => (
              <li key={f.title} className="flex items-start gap-2 text-sm">
                <span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${f.ok ? "bg-emerald-500" : "bg-amber-400"}`} />
                <span>
                  {f.title}
                  {!f.ok && f.action ? <span className="block text-xs text-muted-foreground">{f.action}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Card title="Реквизиты">
          {editing ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Название" value={form.companyName} onChange={(e) => update("companyName", e.target.value)} required />
              <div className="flex items-end gap-2">
                <Input label="ИНН" value={form.inn} onChange={(e) => update("inn", e.target.value)} />
                <Button type="button" variant="secondary" size="sm" disabled={lookingUp} onClick={() => void fillByInn()}>
                  {lookingUp ? "…" : "По ИНН"}
                </Button>
              </div>
              <Input label="КПП" value={form.kpp} onChange={(e) => update("kpp", e.target.value)} />
              <Input label="ОГРН" value={form.ogrn} onChange={(e) => update("ogrn", e.target.value)} />
              <CityAutocomplete label="Город" value={form.city} onChange={(v) => update("city", v)} />
              <Input label="Адрес" value={form.address} onChange={(e) => update("address", e.target.value)} />
              <Input label="Контакт" value={form.contactPerson} onChange={(e) => update("contactPerson", e.target.value)} />
              <Input label="Телефон" value={form.phone} onChange={(e) => update("phone", maskPhoneInput(e.target.value))} />
              <Input label="Email" value={form.email} onChange={(e) => update("email", e.target.value)} />
              <Input
                label="НДС"
                value={VAT_MODE_OPTIONS.find((o) => o.value === form.vatMode)?.label || form.vatMode}
                readOnly
              />
            </div>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              <ViewRow label="Название" value={company.companyName} />
              <ViewRow label="ИНН" value={company.inn} />
              <ViewRow label="КПП" value={company.kpp} />
              <ViewRow label="ОГРН" value={company.ogrn} />
              <ViewRow label="Город" value={company.city} />
              <ViewRow label="Адрес" value={company.address} />
              <ViewRow label="Контакт" value={company.contactPerson} />
              <ViewRow label="Телефон" value={company.phone} />
              <ViewRow label="Email" value={company.email} />
              <ViewRow label="НДС" value={VAT_MODE_OPTIONS.find((o) => o.value === company.vatMode)?.label} />
              <ViewRow label="Налоговый режим" value={TAX_REGIME_OPTIONS.find((o) => o.value === company.taxRegime)?.label} />
            </dl>
          )}
        </Card>

        <Card title="Банк">
          {editing ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Банк" value={form.bankName} onChange={(e) => update("bankName", e.target.value)} />
              <Input label="БИК" value={form.bankBik} onChange={(e) => update("bankBik", e.target.value)} />
              <Input label="Расчётный счёт" value={form.settlementAccount} onChange={(e) => update("settlementAccount", e.target.value)} />
              <Input label="Корр. счёт" value={form.correspondentAccount} onChange={(e) => update("correspondentAccount", e.target.value)} />
            </div>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              <ViewRow label="Банк" value={company.bankName} />
              <ViewRow label="БИК" value={company.bankBik} />
              <ViewRow label="Расчётный счёт" value={company.settlementAccount} />
              <ViewRow label="Корр. счёт" value={company.correspondentAccount} />
            </dl>
          )}
        </Card>

        <Card title="ЭДО, площадки и требования">
          {editing ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input label="Оператор ЭДО" value={form.edoOperator} onChange={(e) => update("edoOperator", e.target.value)} placeholder="Диадок, СБИС…" />
              <Input label="Идентификатор ЭДО" value={form.edoId} onChange={(e) => update("edoId", e.target.value)} />
              <div className="sm:col-span-2">
                <Textarea
                  label="Логистический профиль"
                  value={form.logisticsProfile}
                  onChange={(e) => update("logisticsProfile", e.target.value)}
                  placeholder="Типовые направления, объёмы, особенности складов"
                />
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Стандартные требования к перевозке"
                  value={form.standardRequirements}
                  onChange={(e) => update("standardRequirements", e.target.value)}
                  placeholder="Подставится в поле «Особые условия» новой заявки"
                />
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Подписанты (каждый с новой строки: ФИО | должность)"
                  value={form.signersText}
                  onChange={(e) => update("signersText", e.target.value)}
                />
              </div>
              <div className="sm:col-span-2">
                <Textarea
                  label="Площадки (каждый с новой строки: название | адрес)"
                  value={form.sitesText}
                  onChange={(e) => update("sitesText", e.target.value)}
                />
              </div>
            </div>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-2">
              <ViewRow label="Оператор ЭДО" value={company.edoOperator} />
              <ViewRow label="Идентификатор ЭДО" value={company.edoId} />
              <ViewRow label="Логистический профиль" value={company.logisticsProfile} />
              <ViewRow label="Стандартные требования" value={company.standardRequirements} />
              <ViewRow label="Подписанты" value={signersToLines(company.signersJson) || "—"} />
              <ViewRow label="Площадки" value={sitesToLines(company.sitesJson) || "—"} />
            </dl>
          )}
        </Card>

        {editing && (
          <div className="flex gap-2">
            <Button type="submit" disabled={saving}>
              <Save size={16} />
              {saving ? "Сохранение…" : "Сохранить"}
            </Button>
          </div>
        )}
      </form>

      <Card title="Корпоративные документы">
        <p className="mb-3 text-sm text-muted-foreground">
          Устав, доверенности, карточка предприятия. Не рейтинг и не SLA — просто файлы компании.
        </p>
        {company.id && (
          <DocumentUpload
            entityType="company"
            entityId={company.id}
            typeOptions={[{ value: "other", label: "Документ компании" }]}
            defaultType="other"
            onUploaded={() => void load()}
          />
        )}
        <div className="mt-4 space-y-2">
          {(company.documents || []).length === 0 ? (
            <p className="text-sm text-muted-foreground">Файлов пока нет</p>
          ) : (
            (company.documents || []).map((doc) => (
              <DocumentListItem
                key={doc.id}
                doc={{ ...doc, uploadedAt: doc.uploadedAt ?? undefined }}
                hideVerification
              />
            ))
          )}
        </div>
      </Card>

      {(company.revisions || []).length > 0 && (
        <Card title="Версии критичных реквизитов">
          <ul className="space-y-2 text-sm">
            {company.revisions!.map((row) => (
              <li key={row.id} className="rounded-xl bg-surface px-4 py-3">
                <p className="font-medium">Версия {row.version}</p>
                <p className="mt-1 text-muted-foreground">{row.changedFields.join("; ")}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.actor?.fullName || "—"} · {formatDateTime(row.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(company.audit || []).length > 0 && (
        <Card title="История критических реквизитов">
          <ul className="space-y-2 text-sm">
            {company.audit!.map((row) => (
              <li key={row.id} className="rounded-xl bg-surface px-4 py-3">
                <p>{row.summary}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {row.user?.fullName || "—"} · {formatDateTime(row.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
