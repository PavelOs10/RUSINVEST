"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Search, X } from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { buildRiskHint, type CompanyScoring } from "@/lib/company-scoring";
import { fetchWithTimeout, FetchTimeoutError } from "@/lib/utils";

export type CompanyInitial = {
  id: string;
  inn?: string | null;
  companyName: string;
  companyType: string;
  city?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  vatMode?: string | null;
  manager?: string | null;
  managerContact?: string | null;
  rating?: number | null;
  isBlacklisted?: boolean;
  blacklistReason?: string | null;
  accessState?: string | null;
  accessReason?: string | null;
};

const COMPANY_TYPE_OPTIONS = [
  { value: "shipper", label: "Заказчик" },
  { value: "carrier", label: "Перевозчик" },
  { value: "shipping_line", label: "Морская линия" },
  { value: "platform_operator", label: "Оператор платформы" },
];

const VAT_OPTIONS = [
  { value: "vat_22", label: "НДС 22%" },
  { value: "vat_10", label: "НДС 10%" },
  { value: "vat_5", label: "НДС 5%" },
  { value: "vat_0", label: "НДС 0%" },
  { value: "no_vat", label: "Без НДС" },
];

type FormState = {
  inn: string;
  companyName: string;
  companyType: string;
  city: string;
  address: string;
  contactPerson: string;
  phone: string;
  email: string;
  vatMode: string;
  manager: string;
  managerContact: string;
  rating: string;
  accessState: string;
  accessReason: string;
  userEmail: string;
  userPassword: string;
  userFullName: string;
  userPhone: string;
  profileFillOnly: boolean;
};

const EMPTY_FORM: FormState = {
  inn: "",
  companyName: "",
  companyType: "carrier",
  city: "",
  address: "",
  contactPerson: "",
  phone: "",
  email: "",
  vatMode: "vat_22",
  manager: "",
  managerContact: "",
  rating: "",
  accessState: "restricted_new_ops",
  accessReason: "",
  userEmail: "",
  userPassword: "",
  userFullName: "",
  userPhone: "",
  profileFillOnly: true,
};

function formFromCompany(company: CompanyInitial): FormState {
  return {
    ...EMPTY_FORM,
    inn: company.inn ?? "",
    companyName: company.companyName ?? "",
    companyType: company.companyType ?? "carrier",
    city: company.city ?? "",
    address: company.address ?? "",
    contactPerson: company.contactPerson ?? "",
    phone: company.phone ?? "",
    email: company.email ?? "",
    vatMode: company.vatMode ?? "vat_22",
    manager: company.manager ?? "",
    managerContact: company.managerContact ?? "",
    rating: company.rating != null ? String(company.rating) : "",
    accessState:
      company.accessState ||
      (company.isBlacklisted ? "emergency_blocked" : "operational"),
    accessReason: company.accessReason || company.blacklistReason || "",
    profileFillOnly: false,
  };
}

function needsPortalAccess(companyType: string) {
  return companyType === "carrier" || companyType === "shipper" || companyType === "shipping_line";
}

function ScoringBadge({ scoring }: { scoring: CompanyScoring }) {
  const styles = {
    green: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
    yellow: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
    red: "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
  } as const;

  const dots = {
    green: "bg-emerald-500",
    yellow: "bg-amber-500",
    red: "bg-red-500",
  } as const;

  const items = scoring.level === "red" ? scoring.blocks : scoring.warnings;

  return (
    <div className={`sm:col-span-2 rounded-xl border px-4 py-3 ${styles[scoring.level]}`}>
      <div className="flex items-center gap-2 font-medium">
        <span className={`h-3 w-3 rounded-full ${dots[scoring.level]}`} />
        {scoring.title}
      </div>
      <p className="mt-1 text-sm">{scoring.summary}</p>
      {items.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AdminCompanyForm({
  company,
  trigger,
}: {
  company?: CompanyInitial | null;
  trigger?: (openForm: () => void) => React.ReactNode;
} = {}) {
  const router = useRouter();
  const isEdit = Boolean(company);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(
    company ? formFromCompany(company) : EMPTY_FORM
  );
  const [lookupLoading, setLookupLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [lookupHint, setLookupHint] = useState("");
  const [scoring, setScoring] = useState<CompanyScoring | null>(null);
  const lastLookupInn = useRef(company?.inn ?? "");

  function resetForm() {
    setForm(company ? formFromCompany(company) : EMPTY_FORM);
    setError("");
    setLookupHint("");
    setScoring(null);
    lastLookupInn.current = company?.inn ?? "";
  }

  function openForm() {
    resetForm();
    setOpen(true);
  }

  function closeForm() {
    setOpen(false);
    resetForm();
  }

  const applyLookupResult = useCallback(
    (data: Record<string, string | CompanyScoring | undefined>, inn: string) => {
      setForm((prev) => ({
        ...prev,
        inn: (data.inn as string) || inn,
        companyName: (data.companyName as string) || prev.companyName,
        city: (data.city as string) || prev.city,
        address: (data.address as string) || prev.address,
        contactPerson: (data.contactPerson as string) || prev.contactPerson,
        userFullName: (data.contactPerson as string) || prev.userFullName,
        phone: prev.phone || (data.phone as string) || "",
        userPhone: prev.userPhone || prev.phone || (data.phone as string) || "",
        email: prev.email || (data.email as string) || "",
      }));
      setScoring((data.scoring as CompanyScoring) || null);
      setLookupHint(
        data.status
          ? `Реквизиты из DaData. Статус: ${data.status}${data.scoring ? "" : ". Светофор Контура недоступен"}`
          : data.scoring
            ? "Реквизиты из DaData, надёжность — Контур.Фокус"
            : "Реквизиты получены из DaData"
      );
    },
    []
  );

  const lookupByInn = useCallback(
    async (innInput?: string) => {
      const inn = (innInput ?? form.inn).replace(/\D/g, "");
      if (inn.length !== 10 && inn.length !== 12) {
        setError("Введите ИНН из 10 или 12 цифр");
        return;
      }

      if (lastLookupInn.current === inn) return;

      setLookupLoading(true);
      setError("");
      setLookupHint("");
      setScoring(null);

      try {
        const res = await fetchWithTimeout(`/api/companies/lookup?inn=${encodeURIComponent(inn)}`, {
          credentials: "same-origin",
        });
        const data = await res.json();

        if (!res.ok) {
          setError(data.error || "Не удалось найти компанию");
          return;
        }

        lastLookupInn.current = inn;
        applyLookupResult(data, inn);
      } catch (err) {
        setError(
          err instanceof FetchTimeoutError
            ? "DaData долго не отвечает — заполните данные компании вручную"
            : "Не удалось выполнить запрос. Проверьте интернет и попробуйте снова"
        );
      } finally {
        setLookupLoading(false);
      }
    },
    [applyLookupResult, form.inn]
  );

  useEffect(() => {
    const inn = form.inn.replace(/\D/g, "");
    if (inn.length !== 10 && inn.length !== 12) return;
    if (lastLookupInn.current === inn) return;

    const timer = setTimeout(() => {
      void lookupByInn(inn);
    }, 600);

    return () => clearTimeout(timer);
  }, [form.inn, lookupByInn]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeForm();
    };

    document.addEventListener("keydown", onKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
    };
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");

    const res = await fetch(
      isEdit ? `/api/companies/${company!.id}` : "/api/companies",
      {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isEdit
            ? {
                inn: form.inn,
                companyName: form.companyName,
                companyType: form.companyType,
                city: form.city,
                address: form.address,
                contactPerson: form.contactPerson,
                phone: form.phone,
                email: form.email,
                vatMode: form.vatMode,
                manager: form.manager,
                managerContact: form.managerContact,
                rating: form.rating === "" ? null : Number(form.rating),
                accessState: form.accessState,
                accessReason: form.accessReason,
              }
            : {
                ...form,
                riskLevel: scoring?.level,
                riskHint: scoring ? buildRiskHint(scoring) : undefined,
              }
        ),
      }
    );
    const data = await res.json();

    if (!res.ok) {
      setError(data.error || "Ошибка сохранения");
      setSaving(false);
      return;
    }

    closeForm();
    router.refresh();
    setSaving(false);
  }

  const portalAccess = !isEdit && needsPortalAccess(form.companyType);

  return (
    <>
      {trigger ? (
        trigger(openForm)
      ) : (
        <Button onClick={openForm}>
          <Building2 size={18} />
          Добавить компанию
        </Button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={closeForm}
        >
          <div
            className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-company-title"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-border px-6 py-4">
              <h2 id="new-company-title" className="text-lg font-bold">
                {isEdit ? "Редактирование компании" : "Новая компания"}
              </h2>
              <Button variant="ghost" size="sm" onClick={closeForm} aria-label="Закрыть">
                <X size={18} />
              </Button>
            </div>

            <div className="overflow-y-auto px-6 py-5">
              <form id="new-company-form" onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label="ИНН"
              inputMode="numeric"
              value={form.inn}
              onChange={(e) => {
                const inn = e.target.value.replace(/\D/g, "");
                if (inn !== form.inn.replace(/\D/g, "")) {
                  lastLookupInn.current = "";
                  setScoring(null);
                }
                setForm({ ...form, inn });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void lookupByInn();
                }
              }}
              placeholder="10 или 12 цифр — подтягивается автоматически"
              required
            />
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => void lookupByInn()}
            disabled={lookupLoading}
            className="sm:mb-0"
          >
            <Search size={16} />
            {lookupLoading ? "Поиск..." : "Заполнить по ИНН"}
          </Button>
        </div>

        {lookupLoading && (
          <p className="sm:col-span-2 text-sm text-muted-foreground">Запрос данных из DaData...</p>
        )}

        {lookupHint && (
          <p className="sm:col-span-2 text-sm text-emerald-600 dark:text-emerald-400">{lookupHint}</p>
        )}

        {scoring && <ScoringBadge scoring={scoring} />}

        <Input
          label="Название компании"
          value={form.companyName}
          onChange={(e) => setForm({ ...form, companyName: e.target.value })}
          required
        />
        <Select
          label="Тип компании"
          options={COMPANY_TYPE_OPTIONS}
          value={form.companyType}
          onChange={(e) => setForm({ ...form, companyType: e.target.value })}
          required
        />
        <CityAutocomplete
          label="Город"
          value={form.city}
          onChange={(city) => setForm({ ...form, city })}
        />
        <Input
          label="Контактное лицо"
          value={form.contactPerson}
          onChange={(e) =>
            setForm({
              ...form,
              contactPerson: e.target.value,
              userFullName: form.userFullName || e.target.value,
            })
          }
        />
        <Input
          label="Телефон компании"
          value={form.phone}
          onChange={(e) =>
            setForm({
              ...form,
              phone: e.target.value,
              userPhone: form.userPhone || e.target.value,
            })
          }
        />
        <Input
          label="Email компании"
          type="email"
          value={form.email}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <Select
          label="НДС"
          options={VAT_OPTIONS}
          value={form.vatMode}
          onChange={(e) => setForm({ ...form, vatMode: e.target.value })}
        />
        <Input
          label="Менеджер"
          value={form.manager}
          onChange={(e) => setForm({ ...form, manager: e.target.value })}
        />
        <Input
          label="Контакт менеджера"
          value={form.managerContact}
          onChange={(e) => setForm({ ...form, managerContact: e.target.value })}
          placeholder="Телефон или email"
        />
        <div className="sm:col-span-2">
          <Input
            label="Адрес"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
          />
        </div>

        {isEdit && (
          <>
            <div className="sm:col-span-2 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-foreground">Рейтинг и доступ</h3>
            </div>
            <Input
              label="Рейтинг (0–5)"
              type="number"
              min={0}
              max={5}
              step={0.1}
              value={form.rating}
              onChange={(e) => setForm({ ...form, rating: e.target.value })}
              placeholder="Напр. 4.5"
            />
            <Select
              label="Состояние доступа"
              options={[
                { value: "operational", label: "Рабочая" },
                { value: "restricted_new_ops", label: "Ограничить новые операции" },
                { value: "emergency_blocked", label: "Экстренная блокировка (вход закрыт)" },
              ]}
              value={form.accessState}
              onChange={(e) => setForm({ ...form, accessState: e.target.value })}
            />
            {form.accessState !== "operational" && (
              <div className="sm:col-span-2">
                <Input
                  label="Причина ограничения / блокировки"
                  value={form.accessReason}
                  onChange={(e) => setForm({ ...form, accessReason: e.target.value })}
                  required
                />
              </div>
            )}
          </>
        )}

        {portalAccess && (
          <>
            <div className="sm:col-span-2 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-foreground">Доступ в систему</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Создаётся учётная запись для самостоятельного входа на сайт
              </p>
            </div>
            <Input
              label="Email (логин)"
              type="email"
              value={form.userEmail}
              onChange={(e) => setForm({ ...form, userEmail: e.target.value })}
              placeholder="user@company.ru"
              required
            />
            <Input
              label="Пароль"
              type="password"
              value={form.userPassword}
              onChange={(e) => setForm({ ...form, userPassword: e.target.value })}
              placeholder="Минимум 8 символов"
              required
            />
            <Input
              label="ФИО пользователя"
              value={form.userFullName}
              onChange={(e) => setForm({ ...form, userFullName: e.target.value })}
              required
            />
            <Input
              label="Телефон пользователя"
              value={form.userPhone}
              onChange={(e) => setForm({ ...form, userPhone: e.target.value })}
              required
            />
            <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={form.profileFillOnly}
                onChange={(e) => setForm({ ...form, profileFillOnly: e.target.checked })}
              />
              <span>
                Только заполнение профиля до проверки
                <span className="block text-xs text-muted-foreground">
                  Первый администратор сможет войти, но заявки и назначения закрыты, пока вы не одобрите компанию.
                </span>
              </span>
            </label>
          </>
        )}

        {scoring?.level === "red" && (
          <div className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            Контрагент в красной зоне. Рекомендуется не создавать компанию без отдельного согласования.
          </div>
        )}

        {error && (
          <div className="sm:col-span-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}
              </form>
            </div>

            <div className="flex shrink-0 justify-end gap-3 border-t border-border px-6 py-4">
              <Button type="button" variant="ghost" onClick={closeForm}>
                Отмена
              </Button>
              <Button type="submit" form="new-company-form" disabled={saving}>
                {saving ? "Сохранение..." : isEdit ? "Сохранить изменения" : "Сохранить компанию"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
