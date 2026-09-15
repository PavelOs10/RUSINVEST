"use client";

import { useEffect, useRef, useState } from "react";
import { User, Plus, Trash2, Camera, Copy, Star, ChevronDown, Check } from "lucide-react";
import { Button } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { cn } from "@/lib/utils";
import {
  maskPhoneInput,
  maskPassportSeries,
  maskPassportNumber,
  maskDivisionCode,
  maskSnils,
  maskLicenseSeries,
  maskLicenseNumber,
  maskInn,
  isValidPersonInn,
} from "@/lib/formatters";
import {
  IDENTITY_DOCUMENT_TYPES,
  DRIVER_STATUS_OPTIONS,
  LICENSE_CATEGORY_OPTIONS,
  emptyIdentityDocument,
  emptyLicenseForm,
  splitDriverFullName,
  formatDriverClipboardText,
  licenseToDocument,
  licenseFromDocuments,
  formatDriverRating,
  type DriverIdentityDocInput,
  type DriverPhoneInput,
  type LicenseFormInput,
} from "@/lib/driver-options";
import type { DriverPayload } from "@/lib/driver-service";

export type DriverDetail = {
  id: string;
  lastName?: string | null;
  firstName?: string | null;
  middleName?: string | null;
  fullName: string;
  phone: string;
  birthDate?: string | Date | null;
  inn?: string | null;
  citizenship?: string | null;
  snils?: string | null;
  avatarPath?: string | null;
  licenseNumber?: string | null;
  licenseCategories?: string[] | null;
  drivingExperienceYears?: number | null;
  rating?: number | null;
  status?: string;
  assignedVehicleId?: string | null;
  assignedVehicle?: {
    id: string;
    displayName?: string | null;
    truckNumber: string;
    makeModel?: string | null;
    assignedTrailer?: { id?: string; truckNumber: string; trailerNumber?: string | null; displayName?: string | null } | null;
  } | null;
  vehicle?: { id: string; displayName?: string | null; truckNumber: string; makeModel?: string | null } | null;
  currentLocation?: string | null;
  phones?: Array<{ id: string; phone: string; label?: string | null }>;
  identityDocuments?: Array<{
    id: string;
    documentType: string;
    series?: string | null;
    number: string;
    divisionCode?: string | null;
    issueDate?: string | Date | null;
    expiryDate?: string | Date | null;
    issuedBy?: string | null;
    registrationAddress?: string | null;
    isPrimary?: boolean;
  }>;
};

type TruckOption = { id: string; displayName?: string | null; truckNumber: string; makeModel?: string | null };
type TrailerOption = { id: string; displayName?: string | null; truckNumber: string; trailerNumber?: string | null };

const labelCls = "text-[11px] font-medium text-muted-foreground leading-tight";
const inputCls =
  "w-full h-9 rounded-lg border border-border bg-surface px-2.5 text-sm text-foreground placeholder:text-muted-foreground/50 focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/20";
const fieldWrap = "space-y-0.5 min-w-0";

function Field({
  label,
  required,
  className,
  error,
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn(fieldWrap, className)}>
      <label className={labelCls}>
        {label}
        {required && <span className="text-red-500"> *</span>}
      </label>
      {children}
      {error && <p className="text-[10px] text-red-500">{error}</p>}
    </div>
  );
}

function CInput(props: React.InputHTMLAttributes<HTMLInputElement> & { label: string; required?: boolean; error?: string }) {
  const { label, required, className, error, ...rest } = props;
  return (
    <Field label={label} required={required} className={className} error={error}>
      <input className={cn(inputCls, error && "border-red-500")} {...rest} />
    </Field>
  );
}

function CSelect({
  label,
  options,
  className,
  required,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement> & {
  label: string;
  required?: boolean;
  options: { value: string; label: string }[];
}) {
  return (
    <Field label={label} required={required} className={className}>
      <select className={inputCls} {...props}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
}

function CollapsibleSection({
  title,
  action,
  defaultOpen = true,
  children,
  className,
}: {
  title: string;
  action?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={cn("rounded-xl border border-border bg-surface/40 p-4 space-y-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-1.5 text-sm font-semibold hover:text-brand transition-colors"
        >
          <ChevronDown size={14} className={cn("transition-transform text-muted-foreground", !open && "-rotate-90")} />
          {title}
        </button>
        {action}
      </div>
      {open && <div className="space-y-3">{children}</div>}
    </div>
  );
}

function toDateInput(value?: string | Date | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
}

function driverToForm(driver: DriverDetail) {
  const names =
    driver.lastName || driver.firstName
      ? {
          lastName: driver.lastName || "",
          firstName: driver.firstName || "",
          middleName: driver.middleName || "",
        }
      : splitDriverFullName(driver.fullName);

  const passportDocs = (driver.identityDocuments || []).filter((d) => d.documentType !== "driver_license");

  return {
    lastName: names.lastName,
    firstName: names.firstName,
    middleName: names.middleName,
    birthDate: toDateInput(driver.birthDate),
    inn: driver.inn || "",
    citizenship: driver.citizenship || "Россия",
    snils: driver.snils ? maskSnils(driver.snils) : "",
    rating: driver.rating ?? null,
    licenseCategories: driver.licenseCategories?.length ? driver.licenseCategories : [],
    experienceYears: driver.drivingExperienceYears != null ? String(driver.drivingExperienceYears) : "",
    phones:
      driver.phones?.length
        ? driver.phones.map((p) => ({ id: p.id, phone: maskPhoneInput(p.phone), label: p.label || "" }))
        : [{ phone: maskPhoneInput(driver.phone), label: "" }],
    identityDocuments:
      passportDocs.length
        ? passportDocs.map((d) => ({
            id: d.id,
            documentType: d.documentType,
            series: d.series ? maskPassportSeries(d.series) : "",
            number: maskPassportNumber(d.number),
            divisionCode: d.divisionCode ? maskDivisionCode(d.divisionCode) : "",
            issueDate: toDateInput(d.issueDate),
            expiryDate: toDateInput(d.expiryDate),
            issuedBy: d.issuedBy || "",
            registrationAddress: d.registrationAddress || "",
            isPrimary: d.isPrimary,
          }))
        : [emptyIdentityDocument(true)],
    license: (() => {
      const license = licenseFromDocuments(driver.identityDocuments);
      return {
        ...license,
        series: license.series ? maskLicenseSeries(license.series) : "",
        number: license.number ? maskLicenseNumber(license.number) : "",
      };
    })(),
    assignedVehicleId: driver.assignedVehicleId || "",
    status: driver.status || "active",
  };
}

const emptyForm = () => ({
  lastName: "",
  firstName: "",
  middleName: "",
  birthDate: "",
  inn: "",
  citizenship: "Россия",
  snils: "",
  rating: null as number | null,
  licenseCategories: [] as string[],
  experienceYears: "",
  phones: [{ phone: "", label: "" }] as DriverPhoneInput[],
  identityDocuments: [emptyIdentityDocument(true)] as DriverIdentityDocInput[],
  license: emptyLicenseForm(),
  assignedVehicleId: "",
  status: "active",
});

export function DriverForm({
  mode,
  driver,
  driverId,
  trucks = [],
  trailers = [],
  onSaved,
  onCancel,
  submitLabel,
}: {
  mode: "create" | "edit";
  driver?: DriverDetail;
  driverId?: string;
  trucks?: TruckOption[];
  trailers?: TrailerOption[];
  onSaved: () => void;
  onCancel?: () => void;
  submitLabel?: string;
}) {
  const resolvedDriverId = driverId || driver?.id;
  const fileRef = useRef<HTMLInputElement>(null);
  const [trailerId, setTrailerId] = useState(
    () => driver?.assignedVehicle?.assignedTrailer?.id || ""
  );
  const [form, setForm] = useState(() => (driver ? driverToForm(driver) : emptyForm()));
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    driver?.id && driver.avatarPath ? `/api/fleet/driver-avatar?driverId=${driver.id}` : null
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  const [login, setLogin] = useState({ email: "", password: "" });
  const [hasLogin, setHasLogin] = useState(false);
  const [loginMsg, setLoginMsg] = useState<{ text: string; error: boolean } | null>(null);
  const [savingLogin, setSavingLogin] = useState(false);

  useEffect(() => {
    if (!resolvedDriverId) return;
    fetch(`/api/fleet/${resolvedDriverId}/login`)
      .then((r) => r.json())
      .then((d) => {
        if (d && typeof d === "object") {
          setHasLogin(!!d.hasLogin);
          if (d.email) setLogin((l) => ({ ...l, email: d.email }));
        }
      })
      .catch(() => {});
  }, [resolvedDriverId]);

  async function saveLogin() {
    if (!resolvedDriverId) return;
    setSavingLogin(true);
    setLoginMsg(null);
    const res = await fetch(`/api/fleet/${resolvedDriverId}/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: login.email, password: login.password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setLoginMsg({ text: data?.error || "Не удалось сохранить вход", error: true });
    } else {
      setHasLogin(true);
      setLogin((l) => ({ ...l, password: "" }));
      setLoginMsg({ text: data.created ? "Вход создан" : "Вход обновлён", error: false });
    }
    setSavingLogin(false);
  }

  function update<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function updateLicense(patch: Partial<LicenseFormInput>) {
    update("license", { ...form.license, ...patch });
  }

  function toggleLicenseCategory(category: string) {
    setForm((f) => ({
      ...f,
      licenseCategories: f.licenseCategories.includes(category)
        ? f.licenseCategories.filter((c) => c !== category)
        : [...f.licenseCategories, category],
    }));
  }

  function onAvatarPick(file: File | null) {
    if (!file) return;
    setAvatarFile(file);
    setAvatarPreview(URL.createObjectURL(file));
  }

  function addPhone() {
    update("phones", [...form.phones, { phone: "", label: "" }]);
  }

  function removePhone(index: number) {
    if (form.phones.length <= 1) return;
    update("phones", form.phones.filter((_, i) => i !== index));
  }

  function updatePhone(index: number, field: keyof DriverPhoneInput, value: string) {
    update("phones", form.phones.map((p, i) => (i === index ? { ...p, [field]: value } : p)));
  }

  function addDocument() {
    update("identityDocuments", [...form.identityDocuments, emptyIdentityDocument(false)]);
  }

  function removeDocument(index: number) {
    if (form.identityDocuments.length <= 1) return;
    const next = form.identityDocuments.filter((_, i) => i !== index);
    if (!next.some((d) => d.isPrimary)) next[0] = { ...next[0], isPrimary: true };
    update("identityDocuments", next);
  }

  function updateDocument(index: number, patch: Partial<DriverIdentityDocInput>) {
    update("identityDocuments", form.identityDocuments.map((d, i) => (i === index ? { ...d, ...patch } : d)));
  }

  function setPrimaryDocument(index: number) {
    update("identityDocuments", form.identityDocuments.map((d, i) => ({ ...d, isPrimary: i === index })));
  }

  function buildIdentityDocuments() {
    const licenseDoc = licenseToDocument(form.license);
    const docs = [...form.identityDocuments.filter((d) => d.documentType !== "driver_license")];
    if (licenseDoc) docs.push(licenseDoc);
    return docs;
  }

  async function uploadAvatar(id: string) {
    if (!avatarFile) return;
    const fd = new FormData();
    fd.append("file", avatarFile);
    fd.append("driverId", id);
    await fetch("/api/fleet/driver-avatar", { method: "POST", body: fd });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await save(true);
  }

  function copyClipboardText() {
    const truck = trucks.find((t) => t.id === form.assignedVehicleId);
    const trailer = trailers.find((t) => t.id === trailerId);
    const text = formatDriverClipboardText({
      ...form,
      experienceYears: form.experienceYears,
      truck,
      trailer,
    });
    void navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  const innDigits = form.inn.replace(/\D/g, "");
  const innError = innDigits && !isValidPersonInn(innDigits) ? "ИНН физлица — 12 цифр" : undefined;

  async function save(closeAfter: boolean) {
    setError("");

    if (innDigits && !isValidPersonInn(innDigits)) {
      setError("ИНН должен содержать 12 цифр");
      return;
    }
    if (!form.license.number.trim()) {
      setError("Укажите номер водительского удостоверения");
      return;
    }
    if (!form.license.expiryDate) {
      setError("Укажите срок действия водительского удостоверения");
      return;
    }

    setSaving(true);
    const identityDocuments = buildIdentityDocuments();

    const payload: DriverPayload = {
      lastName: form.lastName,
      firstName: form.firstName,
      middleName: form.middleName,
      birthDate: form.birthDate || null,
      inn: form.inn || null,
      citizenship: form.citizenship || null,
      snils: form.snils || null,
      status: form.status,
      rating: form.rating,
      licenseCategories: form.licenseCategories,
      drivingExperienceYears: form.experienceYears.trim() ? Number(form.experienceYears) : null,
      phones: form.phones,
      identityDocuments,
      assignedVehicleId: form.assignedVehicleId || null,
    };

    try {
      if (mode === "create") {
        const res = await fetch("/api/fleet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type: "driver", ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Ошибка сохранения");
        if (data.id) await uploadAvatar(data.id);
      } else if (driver?.id) {
        const res = await fetch(`/api/fleet/${driver.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType: "driver", ...payload }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Ошибка сохранения");
        await uploadAvatar(driver.id);
      }
      if (payload.assignedVehicleId && trailerId) {
        await fetch(`/api/fleet/${payload.assignedVehicleId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entityType: "vehicle", assignedTrailerId: trailerId }),
        });
      }
      if (closeAfter) {
        onSaved();
      } else {
        setError("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка сохранения");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-sm max-w-5xl mx-auto">
      <div className="flex gap-4 items-start">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="relative h-20 w-20 shrink-0 rounded-full border border-dashed border-border bg-surface-hover overflow-hidden flex items-center justify-center hover:border-brand/50"
          title="Фото"
        >
          {avatarPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
          ) : (
            <User className="h-7 w-7 text-muted-foreground" />
          )}
          <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-brand p-1 text-white">
            <Camera size={12} />
          </span>
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => onAvatarPick(e.target.files?.[0] || null)} />
        <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0">
          <CInput label="Фамилия" required value={form.lastName} onChange={(e) => update("lastName", e.target.value)} />
          <CInput label="Имя" required value={form.firstName} onChange={(e) => update("firstName", e.target.value)} />
          <CInput label="Отчество" value={form.middleName} onChange={(e) => update("middleName", e.target.value)} />
        </div>
        <div
          className={cn(
            "shrink-0 rounded-xl border px-3 py-2 text-center",
            form.rating == null ? "border-border bg-surface-hover" : "border-brand/20 bg-brand/5"
          )}
        >
          <div
            className={cn(
              "flex items-center gap-1 font-semibold",
              form.rating == null ? "text-muted-foreground" : "text-brand"
            )}
          >
            {form.rating != null && <Star size={14} className="fill-brand" />}
            {formatDriverRating(form.rating)}
          </div>
          <p className="text-[10px] text-muted-foreground mt-0.5">Рейтинг</p>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <DateInput label="Дата рождения" value={form.birthDate} onChange={(e) => update("birthDate", e.target.value)} inputClassName="h-9 text-sm" />
        <CInput
          label="ИНН"
          value={form.inn}
          onChange={(e) => update("inn", maskInn(e.target.value))}
          placeholder="12 цифр"
          inputMode="numeric"
          error={innError}
        />
        <CInput label="Гражданство" value={form.citizenship} onChange={(e) => update("citizenship", e.target.value)} />
        <CInput label="СНИЛС" value={form.snils} onChange={(e) => update("snils", maskSnils(e.target.value))} placeholder="XXX-XXX-XXX XX" />
      </div>

      <CSelect
        label="Статус"
        options={DRIVER_STATUS_OPTIONS.map((s) => ({ value: s.value, label: s.label }))}
        value={form.status}
        onChange={(e) => update("status", e.target.value)}
        className="max-w-sm"
      />

      <CollapsibleSection
        title="Паспортные данные"
        action={
          <button type="button" onClick={addDocument} className="text-xs text-brand hover:underline inline-flex items-center gap-0.5">
            <Plus size={12} /> документ
          </button>
        }
      >
        {form.identityDocuments.map((doc, index) => (
          <div key={index} className="rounded-xl border border-border bg-surface/60 p-3 space-y-3">
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {doc.isPrimary ? "Основной документ" : `Доп. ${index}`}
              </span>
              <div className="flex items-center gap-1.5">
                {!doc.isPrimary && (
                  <button type="button" onClick={() => setPrimaryDocument(index)} className="text-[10px] text-brand hover:underline">
                    основной
                  </button>
                )}
                {form.identityDocuments.length > 1 && (
                  <button type="button" onClick={() => removeDocument(index)} className="text-red-500 p-0.5 hover:bg-red-500/10 rounded">
                    <Trash2 size={12} />
                  </button>
                )}
              </div>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              <CSelect
                label="Вид"
                className="col-span-2"
                options={IDENTITY_DOCUMENT_TYPES.filter((t) => t.value !== "driver_license").map((t) => ({ value: t.value, label: t.label }))}
                value={doc.documentType}
                onChange={(e) => updateDocument(index, { documentType: e.target.value })}
              />
              <CInput label="Серия" value={doc.series || ""} onChange={(e) => updateDocument(index, { series: maskPassportSeries(e.target.value) })} placeholder="00 00" />
              <CInput label="Номер" required value={doc.number} onChange={(e) => updateDocument(index, { number: maskPassportNumber(e.target.value) })} placeholder="000 000" />
              <CInput
                label="Код подр."
                value={doc.divisionCode || ""}
                onChange={(e) => updateDocument(index, { divisionCode: maskDivisionCode(e.target.value) })}
                placeholder="000-000"
              />
              <DateInput label="Выдан" value={doc.issueDate || ""} onChange={(e) => updateDocument(index, { issueDate: e.target.value })} inputClassName="h-9 text-sm" />
              <CInput
                label="Кем выдан"
                className="col-span-2 sm:col-span-3"
                value={doc.issuedBy || ""}
                onChange={(e) => updateDocument(index, { issuedBy: e.target.value })}
              />
              <CInput
                label="Прописка"
                className="col-span-2 sm:col-span-6"
                value={doc.registrationAddress || ""}
                onChange={(e) => updateDocument(index, { registrationAddress: e.target.value })}
              />
            </div>
          </div>
        ))}
      </CollapsibleSection>

      <CollapsibleSection title="Водительское удостоверение">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <CInput label="Страна выдачи" required value={form.license.country} onChange={(e) => updateLicense({ country: e.target.value })} />
          <CInput label="Серия" value={form.license.series} onChange={(e) => updateLicense({ series: maskLicenseSeries(e.target.value) })} placeholder="00 00" />
          <CInput label="Номер" required value={form.license.number} onChange={(e) => updateLicense({ number: maskLicenseNumber(e.target.value) })} placeholder="000000" />
          <DateInput label="Дата выдачи" value={form.license.issueDate} onChange={(e) => updateLicense({ issueDate: e.target.value })} inputClassName="h-9 text-sm" />
          <DateInput label="Действует до" required value={form.license.expiryDate} onChange={(e) => updateLicense({ expiryDate: e.target.value })} inputClassName="h-9 text-sm" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className={cn(fieldWrap, "col-span-2")}>
            <label className={labelCls}>Категории</label>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {LICENSE_CATEGORY_OPTIONS.map((cat) => {
                const active = form.licenseCategories.includes(cat);
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => toggleLicenseCategory(cat)}
                    className={cn(
                      "h-7 min-w-[2rem] px-2 rounded-lg border text-xs font-medium transition-colors",
                      active ? "border-brand bg-brand/10 text-brand" : "border-border text-muted-foreground hover:border-brand/40"
                    )}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>
          <CInput
            label="Стаж вождения, лет"
            type="number"
            min={0}
            max={70}
            value={form.experienceYears}
            onChange={(e) => update("experienceYears", e.target.value)}
            placeholder="напр. 8"
          />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Телефоны"
        action={
          <button type="button" onClick={addPhone} className="text-xs text-brand hover:underline inline-flex items-center gap-0.5">
            <Plus size={12} /> добавить
          </button>
        }
      >
        {form.phones.map((p, index) => (
          <div key={index} className="flex gap-2 items-end">
            <CInput
              label={index === 0 ? "Номер" : " "}
              required={index === 0}
              value={p.phone}
              onChange={(e) => updatePhone(index, "phone", maskPhoneInput(e.target.value))}
              placeholder="+7 (___) ___-__-__"
              className="flex-1"
            />
            <CInput
              label="Тип"
              value={p.label || ""}
              onChange={(e) => updatePhone(index, "label", e.target.value)}
              placeholder="осн."
              className="w-24"
            />
            {form.phones.length > 1 && (
              <button type="button" onClick={() => removePhone(index)} className="h-9 px-2 text-red-500 hover:bg-red-500/10 rounded-lg shrink-0">
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </CollapsibleSection>

      {(trucks.length > 0 || trailers.length > 0) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
          {trucks.length > 0 && (
            <CSelect
              label="Тягач / машина"
              options={[
                { value: "", label: "Не назначен" },
                ...trucks.map((v) => ({ value: v.id, label: String(v.displayName || v.truckNumber) })),
              ]}
              value={form.assignedVehicleId}
              onChange={(e) => update("assignedVehicleId", e.target.value)}
            />
          )}
          {trailers.length > 0 && (
            <CSelect
              label="Прицеп"
              options={[
                { value: "", label: "Не назначен" },
                ...trailers.map((t) => ({ value: t.id, label: String(t.displayName || t.truckNumber) })),
              ]}
              value={trailerId}
              onChange={(e) => setTrailerId(e.target.value)}
            />
          )}
        </div>
      )}

      {resolvedDriverId && (
        <CollapsibleSection title="Сканы документов" defaultOpen={false}>
          <label className="text-xs text-muted-foreground block">
            Паспорт / права
            <input
              type="file"
              accept="image/*,.pdf"
              className="block mt-1 text-xs"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file || !resolvedDriverId) return;
                const fd = new FormData();
                fd.append("file", file);
                fd.append("entityType", "driver");
                fd.append("entityId", resolvedDriverId);
                fd.append("documentType", "identity_scan");
                await fetch("/api/documents", { method: "POST", body: fd });
                e.target.value = "";
              }}
            />
          </label>
        </CollapsibleSection>
      )}

      {resolvedDriverId && (
        <CollapsibleSection title="Доступ водителя на сайт" defaultOpen={false}>
          <p className="text-xs text-muted-foreground">
            Логин (email) и пароль, с которыми водитель войдёт на сайт и увидит свои рейсы.
            Вход привязывается к телефону водителя — если меняли телефон, сначала сохраните карточку.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <CInput
              label="Email (логин)"
              type="email"
              value={login.email}
              onChange={(e) => setLogin({ ...login, email: e.target.value })}
              placeholder="driver@example.ru"
            />
            <CInput
              label={hasLogin ? "Новый пароль (необязательно)" : "Пароль"}
              type="text"
              value={login.password}
              onChange={(e) => setLogin({ ...login, password: e.target.value })}
              placeholder={hasLogin ? "оставьте пустым, чтобы не менять" : "минимум 6 символов"}
            />
          </div>
          {loginMsg && (
            <p className={cn("text-xs", loginMsg.error ? "text-red-500" : "text-emerald-600 dark:text-emerald-400")}>
              {loginMsg.text}
            </p>
          )}
          <Button type="button" variant="accent" size="sm" onClick={saveLogin} disabled={savingLogin}>
            {savingLogin ? "..." : hasLogin ? "Обновить вход" : "Создать вход"}
          </Button>
        </CollapsibleSection>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1"
        onClick={copyClipboardText}
      >
        {copied ? <Check size={14} /> : <Copy size={14} />}
        {copied ? "Скопировано" : "Скопировать письменные данные"}
      </Button>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-3 flex-wrap sticky bottom-0 bg-surface/95 py-3 border-t border-border">
        <Button type="submit" disabled={saving} className="bg-emerald-500 hover:bg-emerald-600 shadow-emerald-500/20">
          {saving ? "Сохранение..." : submitLabel || (mode === "create" ? "Добавить водителя" : "Сохранить")}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            Отмена
          </Button>
        )}
      </div>
    </form>
  );
}
