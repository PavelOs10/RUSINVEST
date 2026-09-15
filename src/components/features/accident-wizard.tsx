"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Camera, FolderOpen, ImagePlus, MapPin, Plus, Trash2 } from "lucide-react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { maskPlateRu } from "@/lib/formatters";
import {
  ACCIDENT_ACCEPT,
  ACCIDENT_EVENT_TYPES,
  ACCIDENT_SEVERITIES,
  CAN_CONTINUE_OPTIONS,
  INJURED_OPTIONS,
  DOCUMENT_CATEGORIES,
  MAX_FILE_SIZE,
  MAX_TOTAL_SIZE,
  PHOTO_CATEGORIES,
  PHOTO_HINTS,
  REGISTRATION_METHODS,
  getPhotoCategoryLabel,
  requiredDocsForMethod,
  requiredPhotoCategories,
  suggestedProblemsForEvent,
} from "@/lib/accident-options";
import { cn } from "@/lib/utils";

export type AccidentCtx = {
  isDriver: boolean;
  canManage: boolean;
  canFinance: boolean;
  me: { id: string; fullName: string; role: string; driverId: string | null };
  vehicles: Array<{
    id: string;
    truckNumber: string;
    displayName: string | null;
    makeModel: string | null;
    vin: string | null;
    stsSeries: string | null;
    stsNumber: string | null;
    assignedTrailerId: string | null;
    driverId: string | null;
    driver: { id: string; fullName: string } | null;
    assignedTrailer: { id: string; truckNumber: string; trailerNumber: string | null; displayName: string | null } | null;
  }>;
  trailers: Array<{ id: string; truckNumber: string; trailerNumber: string | null; displayName: string | null }>;
  drivers: Array<{ id: string; fullName: string; assignedVehicleId: string | null }>;
  trips: Array<{
    id: string;
    label: string;
    assignedVehicleId: string | null;
    assignedDriverId: string | null;
    cargoName: string | null;
    containerNumber: string | null;
  }>;
  parts: Array<{ id: string; name: string; article: string | null; unit: string; available: number; price: number | null }>;
  suggested: { driverId: string | null; vehicleId: string | null };
  geo?: { lat: number; lng: number; address: string | null; source: string } | null;
};

type Participant = {
  name: string;
  organization: string;
  phone: string;
  vehicle: string;
  plate: string;
  insurer: string;
  policy: string;
  comment: string;
};

type PendingFile = { id: string; file: File; category: string; preview?: string };

type PlatformDocs = {
  sts: boolean;
  policy: boolean;
  license: boolean;
  stsName?: string | null;
  policyName?: string | null;
  policyNumber?: string | null;
  licenseNumber?: string | null;
};

export type WizardForm = {
  eventType: string;
  occurredAt: string;
  address: string;
  geoLat: string;
  geoLng: string;
  geoSource: string;
  vehicleId: string;
  trailerId: string;
  driverId: string;
  tripId: string;
  canContinue: string;
  severity: string;
  injured: string;
  registrationMethod: string;
  description: string;
  createProblems: boolean;
};

const emptyParticipant = (): Participant => ({
  name: "",
  organization: "",
  phone: "",
  vehicle: "",
  plate: "",
  insurer: "",
  policy: "",
  comment: "",
});

export function nowLocalDatetime() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

export function emptyWizardForm(ctx?: AccidentCtx | null): WizardForm {
  return {
    eventType: "accident",
    occurredAt: "",
    address: "",
    geoLat: "",
    geoLng: "",
    geoSource: "",
    vehicleId: ctx?.suggested.vehicleId || "",
    trailerId: "",
    driverId: ctx?.suggested.driverId || "",
    tripId: "",
    canContinue: "needs_check",
    severity: "medium",
    injured: "no",
    registrationMethod: "gibdd",
    description: "",
    createProblems: true,
  };
}

function plate(v?: string | null) {
  return v ? maskPlateRu(v) : "—";
}

const STEPS = ["Событие", "Техника и участники", "Фото и документы", "Проверка и отправка"];

export function AccidentWizard({
  open,
  onClose,
  ctx,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  ctx: AccidentCtx | null;
  onCreated: (id: string) => void;
}) {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<WizardForm>(emptyWizardForm(ctx));
  const [participants, setParticipants] = useState<Participant[]>([emptyParticipant()]);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [geoHint, setGeoHint] = useState<string | null>(null);
  const [platformDocs, setPlatformDocs] = useState<PlatformDocs | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setForm({ ...emptyWizardForm(ctx), occurredAt: nowLocalDatetime() });
    setParticipants([emptyParticipant()]);
    setFiles([]);
    setError(null);
    setGeoHint(null);
    setPlatformDocs(null);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const vehicle = ctx?.vehicles.find((v) => v.id === form.vehicleId);
  const trip = ctx?.trips.find((t) => t.id === form.tripId);
  const driver = ctx?.drivers.find((d) => d.id === form.driverId);

  useEffect(() => {
    if (!vehicle) return;
    setForm((prev) => ({
      ...prev,
      trailerId: prev.trailerId || vehicle.assignedTrailerId || "",
      driverId: prev.driverId || vehicle.driverId || vehicle.driver?.id || "",
    }));
  }, [vehicle?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!form.vehicleId || !form.occurredAt) return;
    const t = setTimeout(async () => {
      const params = new URLSearchParams({ vehicleId: form.vehicleId, occurredAt: new Date(form.occurredAt).toISOString() });
      const res = await fetch(`/api/accidents/context?${params}`);
      const json = await res.json().catch(() => ({}));
      if (json.geo?.lat != null) {
        setForm((prev) => {
          if (prev.geoLat) return prev;
          return {
            ...prev,
            geoLat: String(json.geo.lat),
            geoLng: String(json.geo.lng),
            address: prev.address || json.geo.address || "",
            geoSource: json.geo.source || "glonass",
          };
        });
        setGeoHint("Место предложено по ГЛОНАСС на момент события — подтвердите или измените.");
      }
      const matchTrip = (json.trips as AccidentCtx["trips"] | undefined)?.find((x) => x.assignedVehicleId === form.vehicleId);
      if (matchTrip) {
        setForm((prev) => (prev.tripId ? prev : { ...prev, tripId: matchTrip.id, driverId: prev.driverId || matchTrip.assignedDriverId || "" }));
      }
    }, 400);
    return () => clearTimeout(t);
  }, [form.vehicleId, form.occurredAt]);

  useEffect(() => {
    if (!form.vehicleId && !form.driverId) {
      setPlatformDocs(null);
      return;
    }
    const p = new URLSearchParams();
    if (form.vehicleId) p.set("vehicleId", form.vehicleId);
    if (form.driverId) p.set("driverId", form.driverId);
    fetch(`/api/accidents/context?${p}`)
      .then((r) => r.json())
      .then((json) => {
        if (json.platformDocs) setPlatformDocs(json.platformDocs);
      })
      .catch(() => undefined);
  }, [form.vehicleId, form.driverId]);

  const docs = requiredDocsForMethod(form.registrationMethod);
  const problems = suggestedProblemsForEvent(form.eventType);
  const requiredPhotos = requiredPhotoCategories({
    eventType: form.eventType,
    hasTractor: Boolean(form.vehicleId),
    hasTrailer: Boolean(form.trailerId),
    hasOtherParty: participants.some((p) => p.name || p.organization || p.plate),
  });
  const photoFilled = requiredPhotos.filter((c) => files.some((f) => f.category === c));
  const legalReady = docs.filter((d) => {
    if (d.key === "sts") return Boolean(platformDocs?.sts) || files.some((f) => f.category === "sts");
    if (d.key === "policy") return Boolean(platformDocs?.policy) || files.some((f) => f.category === "policy");
    if (d.key === "license") return Boolean(platformDocs?.license) || files.some((f) => f.category === "license");
    return files.some((f) => f.category === d.key);
  });

  const vehicleLabel = useMemo(() => {
    if (!vehicle) return "—";
    return vehicle.displayName
      ? `${vehicle.displayName} (${plate(vehicle.truckNumber)})`
      : plate(vehicle.truckNumber);
  }, [vehicle]);

  function addFiles(list: FileList | File[] | null, category: string) {
    if (!list) return;
    const incoming = Array.from(list);
    if (!incoming.length) return;
    const currentTotal = files.reduce((s, f) => s + f.file.size, 0);
    const next: PendingFile[] = [];
    let extra = 0;
    for (const file of incoming) {
      if (file.size > MAX_FILE_SIZE) {
        setError(`Файл «${file.name}» больше 50 МБ`);
        continue;
      }
      if (currentTotal + extra + file.size > MAX_TOTAL_SIZE) {
        setError("Превышен общий объём загрузки (500 МБ)");
        break;
      }
      extra += file.size;
      next.push({
        id: `${Date.now()}-${file.name}-${Math.random()}`,
        file,
        category,
        preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined,
      });
    }
    if (next.length) setFiles((prev) => [...prev, ...next]);
  }

  function moveFile(id: string, category: string) {
    setFiles((prev) => prev.map((f) => (f.id === id ? { ...f, category } : f)));
  }

  function removeFile(id: string) {
    setFiles((prev) => {
      const hit = prev.find((f) => f.id === id);
      if (hit?.preview) URL.revokeObjectURL(hit.preview);
      return prev.filter((f) => f.id !== id);
    });
  }

  function goNext() {
    setError(null);
    if (step === 2) {
      const missing = requiredPhotos.filter((c) => !files.some((f) => f.category === c));
      if (missing.length) {
        setError(
          missing.length === 1
            ? `Добавьте обязательное фото: ${getPhotoCategoryLabel(missing[0])}`
            : `Не заполнено ${missing.length} обязательные категории: ${missing.map(getPhotoCategoryLabel).join(", ")}`
        );
        return;
      }
    }
    setStep((s) => s + 1);
  }

  async function submit() {
    setError(null);
    if (!form.occurredAt) {
      setError("Укажите дату и время");
      setStep(0);
      return;
    }
    if (form.injured === "yes" && form.severity !== "critical") {
      setForm((p) => ({ ...p, severity: "critical" }));
    }
    setSaving(true);
    try {
      const res = await fetch("/api/accidents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          geoLat: form.geoLat || null,
          geoLng: form.geoLng || null,
          vehicleId: form.vehicleId || null,
          trailerId: form.trailerId || null,
          driverId: form.driverId || null,
          tripId: form.tripId || null,
          participants: participants.filter((p) => p.name || p.organization || p.plate),
          createProblems: form.createProblems,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось сохранить");
        setSaving(false);
        return;
      }
      const id = json.accident?.id as string;
      for (const f of files) {
        const fd = new FormData();
        fd.set("file", f.file);
        fd.set("category", f.category);
        await fetch(`/api/accidents/${id}/files`, { method: "POST", body: fd });
      }
      onCreated(id);
      onClose();
    } catch {
      setError("Ошибка сети");
    }
    setSaving(false);
  }

  return (
    <ResizableModal
      open={open}
      onClose={onClose}
      title="Сообщить о происшествии"
      storageKey="accident-wizard"
      subtitle={`Шаг ${step + 1} из ${STEPS.length}: ${STEPS[step]}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Отмена
          </Button>
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep((s) => s - 1)} disabled={saving}>
              Назад
            </Button>
          )}
          {step < 3 ? (
            <Button onClick={goNext}>Далее</Button>
          ) : (
            <Button onClick={submit} disabled={saving}>
              {saving ? "Отправка..." : "Отправить"}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-1">
          {STEPS.map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(i)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-medium ${
                i === step ? "bg-brand text-white" : i < step ? "bg-brand/10 text-brand" : "bg-muted/40 text-muted-foreground"
              }`}
            >
              {i + 1}. {label}
            </button>
          ))}
        </div>
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</div>}

        {step === 0 && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Select
              label="Тип происшествия *"
              options={ACCIDENT_EVENT_TYPES.map((t) => ({ value: t.value, label: t.label }))}
              value={form.eventType}
              onChange={(e) => setForm({ ...form, eventType: e.target.value })}
            />
            <Input
              label="Дата и время *"
              type="datetime-local"
              value={form.occurredAt}
              onChange={(e) => setForm({ ...form, occurredAt: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Input
                label="Место происшествия"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value, geoSource: form.geoSource === "glonass" ? "manual" : form.geoSource })}
              />
              {geoHint && <p className="mt-1 text-xs text-sky-700">{geoHint}</p>}
            </div>
            <Input label="Широта" value={form.geoLat} onChange={(e) => setForm({ ...form, geoLat: e.target.value, geoSource: "manual" })} />
            <Input label="Долгота" value={form.geoLng} onChange={(e) => setForm({ ...form, geoLng: e.target.value, geoSource: "manual" })} />
            <Select
              label="Можно ли продолжать движение?"
              options={CAN_CONTINUE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={form.canContinue}
              onChange={(e) => setForm({ ...form, canContinue: e.target.value })}
            />
            <Select
              label="Тяжесть"
              options={ACCIDENT_SEVERITIES.map((o) => ({ value: o.value, label: o.label }))}
              value={form.injured === "yes" ? "critical" : form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
            />
            <Select
              label="Пострадавшие"
              options={INJURED_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
              value={form.injured}
              onChange={(e) => setForm({ ...form, injured: e.target.value, severity: e.target.value === "yes" ? "critical" : form.severity })}
            />
            <Select
              label="Способ оформления"
              options={REGISTRATION_METHODS.map((o) => ({ value: o.value, label: o.label }))}
              value={form.registrationMethod}
              onChange={(e) => setForm({ ...form, registrationMethod: e.target.value })}
            />
            <div className="sm:col-span-2">
              <Textarea
                label="Краткое описание"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            {form.canContinue === "no" && (
              <p className="sm:col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                ТС будет автоматически недоступно для новых рейсов.
              </p>
            )}
            {form.injured === "yes" && (
              <p className="sm:col-span-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
                При наличии пострадавших случай считается критическим. Медицинские данные не храним.
              </p>
            )}
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <SearchableSelect
                label="Тягач / ТС"
                value={form.vehicleId}
                onChange={(v) => setForm({ ...form, vehicleId: v })}
                options={(ctx?.vehicles || []).map((v) => ({
                  value: v.id,
                  label: v.displayName ? `${v.displayName} (${plate(v.truckNumber)})` : plate(v.truckNumber),
                }))}
                placeholder="Выберите из автопарка"
              />
              <SearchableSelect
                label="Прицеп"
                value={form.trailerId}
                onChange={(v) => setForm({ ...form, trailerId: v })}
                options={(ctx?.trailers || []).map((v) => ({
                  value: v.id,
                  label: v.displayName || plate(v.trailerNumber || v.truckNumber),
                }))}
                placeholder="Не указан"
              />
              <SearchableSelect
                label="Водитель"
                value={form.driverId}
                onChange={(v) => setForm({ ...form, driverId: v })}
                options={(ctx?.drivers || []).map((d) => ({ value: d.id, label: d.fullName }))}
                placeholder="Определяется автоматически"
              />
              <SearchableSelect
                label="Рейс"
                value={form.tripId}
                onChange={(v) => setForm({ ...form, tripId: v })}
                options={(ctx?.trips || [])
                  .filter((t) => !form.vehicleId || t.assignedVehicleId === form.vehicleId)
                  .map((t) => ({ value: t.id, label: t.label }))}
                placeholder="Не связан"
              />
            </div>
            {vehicle && (
              <div className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/20 p-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-muted-foreground">Марка / модель</div>
                  <div className="font-medium">{vehicle.makeModel || vehicle.displayName || "—"}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">Госномер</div>
                  <div className="font-medium">{plate(vehicle.truckNumber)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">VIN</div>
                  <div className="font-medium">{vehicle.vin || "—"}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">СТС</div>
                  <div className="font-medium">{[vehicle.stsSeries, vehicle.stsNumber].filter(Boolean).join(" ") || "—"}</div>
                </div>
              </div>
            )}
            {trip && (
              <p className="text-sm text-muted-foreground">
                Рейс {trip.label}
                {trip.containerNumber ? ` · контейнер ${trip.containerNumber}` : ""}
                {trip.cargoName ? ` · ${trip.cargoName}` : ""}
              </p>
            )}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Другие участники</h3>
                <Button type="button" size="sm" variant="secondary" onClick={() => setParticipants((p) => [...p, emptyParticipant()])}>
                  <Plus size={14} /> Участник
                </Button>
              </div>
              <div className="space-y-3">
                {participants.map((p, i) => (
                  <div key={i} className="rounded-xl border border-border p-3">
                    <div className="mb-2 flex justify-end">
                      {participants.length > 1 && (
                        <button type="button" className="text-muted-foreground hover:text-red-600" onClick={() => setParticipants((rows) => rows.filter((_, j) => j !== i))}>
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                      <Input placeholder="ФИО / организация" value={p.name} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))} />
                      <Input placeholder="Организация" value={p.organization} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, organization: e.target.value } : r)))} />
                      <Input placeholder="Телефон" value={p.phone} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))} />
                      <Input placeholder="Автомобиль" value={p.vehicle} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, vehicle: e.target.value } : r)))} />
                      <Input placeholder="Госномер" value={p.plate} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, plate: e.target.value } : r)))} />
                      <Input placeholder="Страховая компания" value={p.insurer} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, insurer: e.target.value } : r)))} />
                      <Input placeholder="Полис" value={p.policy} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, policy: e.target.value } : r)))} />
                      <div className="sm:col-span-2">
                        <Input placeholder="Комментарий" value={p.comment} onChange={(e) => setParticipants((rows) => rows.map((r, j) => (j === i ? { ...r, comment: e.target.value } : r)))} />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <div className="font-medium">Как загрузить материалы</div>
              <ul className="mt-1 list-disc pl-4 text-xs">
                <li>Перетащите фото в нужную категорию или нажмите на область.</li>
                <li>В каждую категорию можно загрузить несколько файлов.</li>
                <li>Обязательные категории отмечены *.</li>
                <li>Делайте общий план и крупные фотографии повреждений.</li>
                <li>Фотографируйте госномера, положение автомобилей, дорожные знаки и разметку.</li>
              </ul>
              <div className="mt-2 font-medium">Как фотографировать</div>
              <ul className="mt-1 list-disc pl-4 text-xs">
                {PHOTO_HINTS.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <span className="rounded-full bg-muted px-2.5 py-1">
                Обязательные фото: {photoFilled.length} из {requiredPhotos.length}
              </span>
              <span className="rounded-full bg-muted px-2.5 py-1">
                Документы: {legalReady.length}/{docs.length} готовы
              </span>
              <span className="text-muted-foreground">* Обязательное фото</span>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {PHOTO_CATEGORIES.map((c) => {
                const required = requiredPhotos.includes(c.value);
                const catFiles = files.filter((f) => f.category === c.value);
                const unused = !required && c.value === "other_vehicle" && !participants.some((p) => p.name || p.plate);
                return (
                  <PhotoDrop
                    key={c.value}
                    label={c.label}
                    required={required}
                    unused={Boolean(unused)}
                    files={catFiles}
                    onAdd={(list) => addFiles(list, c.value)}
                    onRemove={removeFile}
                    onMove={moveFile}
                  />
                );
              })}
            </div>
            <div className="rounded-xl border border-border p-3">
              <div className="text-sm font-semibold">Юридические документы</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Полис, СТС и ВУ подставляются из карточек ТС и водителя, если они актуальны. Постановление и протокол можно дозагрузить позже — они не блокируют первичную фиксацию.
              </p>
              <ul className="mt-2 space-y-1.5 text-xs">
                {docs.map((d) => {
                  const fromPlatform =
                    (d.key === "sts" && platformDocs?.sts) ||
                    (d.key === "policy" && platformDocs?.policy) ||
                    (d.key === "license" && platformDocs?.license);
                  const uploaded = files.some((f) => f.category === d.key);
                  const ready = Boolean(fromPlatform || uploaded);
                  return (
                    <li key={d.key} className={ready ? "text-emerald-700" : "text-muted-foreground"}>
                      {ready ? "✓" : "○"} {d.label}
                      {fromPlatform ? " · из платформы" : uploaded ? " · загружен" : " · можно приложить позже"}
                    </li>
                  );
                })}
              </ul>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DOCUMENT_CATEGORIES.filter((d) => d.value !== "other").map((d) => (
                  <LegalDrop
                    key={d.value}
                    label={d.label}
                    files={files.filter((f) => f.category === d.value)}
                    onAdd={(list) => addFiles(list, d.value)}
                    onRemove={removeFile}
                  />
                ))}
              </div>
            </div>
            {files.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Выбрано файлов: {files.length}. Ограничение — 50 МБ на файл, 500 МБ на случай. JPG, PNG, PDF, MP4.
              </p>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border border-border p-4">
              <div className="font-semibold">Проверьте данные</div>
              <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <dt className="text-muted-foreground">Тип</dt>
                <dd>{ACCIDENT_EVENT_TYPES.find((t) => t.value === form.eventType)?.label}</dd>
                <dt className="text-muted-foreground">Когда</dt>
                <dd>{form.occurredAt.replace("T", " ")}</dd>
                <dt className="text-muted-foreground">Где</dt>
                <dd>{form.address || "—"}</dd>
                <dt className="text-muted-foreground">ТС</dt>
                <dd>{vehicleLabel}</dd>
                <dt className="text-muted-foreground">Водитель</dt>
                <dd>{driver?.fullName || "—"}</dd>
                <dt className="text-muted-foreground">Рейс</dt>
                <dd>{trip?.label || "не связан"}</dd>
                <dt className="text-muted-foreground">Движение</dt>
                <dd>{CAN_CONTINUE_OPTIONS.find((o) => o.value === form.canContinue)?.label}</dd>
              </dl>
            </div>
            <div className="rounded-xl border border-border p-4">
              <div className="font-semibold">Документы — комплект {form.registrationMethod === "gibdd" ? "ГИБДД" : form.registrationMethod === "europrotocol" ? "европротокол" : "базовый"}</div>
              <p className="mt-1 text-xs text-muted-foreground">После отправки покажем готовность. Полис, СТС и ВУ подтянутся из платформы, если они актуальны. Отсутствующие постановления не блокируют регистрацию — случай получит признак «Требуются документы».</p>
              <ul className="mt-2 space-y-1 text-xs">
                {docs.map((d) => {
                  const ready =
                    (d.key === "sts" && platformDocs?.sts) ||
                    (d.key === "policy" && platformDocs?.policy) ||
                    (d.key === "license" && platformDocs?.license) ||
                    files.some((f) => f.category === d.key);
                  return (
                    <li key={d.key}>
                      {ready ? "✓" : "○"} {d.label}
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-xs">
                Фото: {photoFilled.length}/{requiredPhotos.length} обязательных · файлов к загрузке: {files.length}
              </p>
            </div>
            <label className="flex items-start gap-2 rounded-xl border border-border p-3">
              <input type="checkbox" checked={form.createProblems} onChange={(e) => setForm({ ...form, createProblems: e.target.checked })} className="mt-1" />
              <span>
                <span className="font-medium">Создать связанные неисправности</span>
                <span className="mt-1 block text-xs text-muted-foreground">{problems.map((p) => p.title).join("; ")}</span>
              </span>
            </label>
            {form.geoLat && (
              <a className="inline-flex items-center gap-1 text-xs text-brand" href={`https://yandex.ru/maps/?pt=${form.geoLng},${form.geoLat}&z=16`} target="_blank" rel="noreferrer">
                <MapPin size={12} /> Точка на карте
              </a>
            )}
          </div>
        )}
      </div>
    </ResizableModal>
  );
}

function PhotoDrop({
  label,
  required,
  unused,
  files,
  onAdd,
  onRemove,
  onMove,
}: {
  label: string;
  required: boolean;
  unused: boolean;
  files: PendingFile[];
  onAdd: (list: FileList | File[]) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, category: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  return (
    <div
      className={cn(
        "rounded-xl border p-3 text-sm",
        unused && "opacity-60",
        required && files.length === 0 ? "border-red-300 bg-red-50/40" : "border-border",
        drag && "border-brand bg-brand/5"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files?.length) onAdd(e.dataTransfer.files);
      }}
    >
      <div className="mb-2 flex items-start justify-between gap-2">
        <div>
          <div className="font-medium">
            {label}
            {required ? " *" : ""}
          </div>
          <div className={cn("text-[11px]", files.length ? "text-emerald-700" : required ? "text-red-700" : "text-muted-foreground")}>
            {unused ? "Не требуется по этому сценарию" : files.length ? `Заполнено · ${files.length} файл${files.length === 1 ? "" : files.length < 5 ? "а" : "ов"} ✓` : required ? "Обязательно · 0 файлов" : "Не заполнено · 0 файлов"}
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground hover:border-brand/50 hover:bg-surface-hover"
      >
        <ImagePlus size={18} />
        Перетащите файлы сюда или нажмите для выбора
      </button>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]" onClick={() => cameraRef.current?.click()}>
          <Camera size={12} /> Сделать фото
        </button>
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]" onClick={() => galleryRef.current?.click()}>
          <FolderOpen size={12} /> Выбрать из галереи
        </button>
        <button type="button" className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]" onClick={() => fileRef.current?.click()}>
          Выбрать файл
        </button>
      </div>
      <input ref={fileRef} type="file" multiple accept={ACCIDENT_ACCEPT} className="hidden" onChange={(e) => { if (e.target.files) onAdd(e.target.files); e.target.value = ""; }} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { if (e.target.files) onAdd(e.target.files); e.target.value = ""; }} />
      <input ref={galleryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files) onAdd(e.target.files); e.target.value = ""; }} />
      {files.length > 0 && (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {files.map((f) => (
            <li key={f.id} className="relative">
              <div className="aspect-square overflow-hidden rounded-lg border border-border bg-muted/30">
                {f.preview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={f.preview} alt={f.file.name} className="h-full w-full object-cover" />
                ) : (
                  <span className="flex h-full items-center justify-center px-1 text-[10px]">{f.file.name}</span>
                )}
              </div>
              <button type="button" className="absolute right-1 top-1 rounded-full bg-white/90 p-0.5 text-muted-foreground" onClick={() => onRemove(f.id)} aria-label="Удалить">
                <Trash2 size={11} />
              </button>
              <select
                className="mt-1 w-full rounded border border-border bg-surface px-1 py-0.5 text-[10px]"
                value={f.category}
                onChange={(e) => onMove(f.id, e.target.value)}
                title="Переместить"
              >
                {PHOTO_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LegalDrop({
  label,
  files,
  onAdd,
  onRemove,
}: {
  label: string;
  files: PendingFile[];
  onAdd: (list: FileList | File[]) => void;
  onRemove: (id: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  return (
    <div
      className={cn("rounded-lg border px-3 py-2 text-xs", drag ? "border-brand bg-brand/5" : "border-dashed border-border")}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (e.dataTransfer.files?.length) onAdd(e.dataTransfer.files);
      }}
    >
      <div className="font-medium">{label}</div>
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        className="mt-1 w-full rounded-md border border-dashed border-border px-2 py-2 text-muted-foreground hover:border-brand/50"
      >
        Перетащите файлы сюда или нажмите для выбора
      </button>
      <input
        ref={fileRef}
        type="file"
        multiple
        accept={ACCIDENT_ACCEPT}
        className="hidden"
        onChange={(e) => {
          if (e.target.files) onAdd(e.target.files);
          e.target.value = "";
        }}
      />
      {files.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {files.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-2">
              <span className="truncate">{f.file.name}</span>
              <button type="button" onClick={() => onRemove(f.id)} className="text-muted-foreground">
                <Trash2 size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
