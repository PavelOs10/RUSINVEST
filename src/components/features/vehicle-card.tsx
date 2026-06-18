"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Plus, Trash2, Truck } from "lucide-react";
import { Button, Input, Select, Badge, Tabs } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import {
  FLEET_STATUS_OPTIONS,
  OWNERSHIP_OPTIONS,
  TRUCK_BODY_TYPES,
  TRAILER_BODY_TYPES,
  COUNTER_TYPE_OPTIONS,
  getFleetStatusLabel,
  type FleetVehicle,
} from "@/lib/fleet-options";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import {
  FUEL_TYPE_OPTIONS,
  emptyFuelSettings,
  emptyFuelTank,
  emptyFuelNorm,
  parseFuelSettings,
  type VehicleFuelSettings,
  type FuelTank,
  type FuelNorm,
} from "@/lib/fuel-options";
import { Eye } from "lucide-react";

type Doc = {
  id: string;
  fileName: string;
  documentType?: string;
  mimeType?: string;
};

type TabId = "info" | "settings" | "fuel" | "files";

const emptyForm = {
  displayName: "",
  manufactureYear: "",
  truckNumber: "",
  fleetStatus: "active",
  ownershipType: "own",
  vehicleGroup: "",
  makeModel: "",
  vin: "",
  stsNumber: "",
  garageNumber: "",
  bodyType: "",
  assignedTrailerId: "",
  odometerKm: "",
  counterType: "odometer",
  secondCounterEnabled: false,
  gibddFinesEnabled: false,
};

export function VehicleCard({
  vehicle,
  vehicleKind,
  mode,
  trailers = [],
  onClose,
  onSaved,
}: {
  vehicle?: FleetVehicle | null;
  vehicleKind: "truck" | "trailer";
  mode: "create" | "view" | "edit";
  trailers?: Array<{ id: string; displayName?: string | null; truckNumber: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [editMode, setEditMode] = useState(mode !== "view");
  const [activeTab, setActiveTab] = useState<TabId>("info");
  const [form, setForm] = useState(emptyForm);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedVehicleId, setSavedVehicleId] = useState<string | null>(vehicle?.id || null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    vehicle?.id && vehicle.avatarPath ? `/api/fleet/vehicle-avatar?vehicleId=${vehicle.id}` : null
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [fuelSettings, setFuelSettings] = useState<VehicleFuelSettings>(emptyFuelSettings());
  const avatarRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const readOnly = mode === "view" && !editMode;
  const isTrailer = vehicleKind === "trailer";
  const title = mode === "create"
    ? isTrailer ? "Добавление прицепа" : "Добавление ТС"
    : isTrailer ? "Карточка прицепа" : "Карточка ТС";

  const bodyTypes = isTrailer ? TRAILER_BODY_TYPES : TRUCK_BODY_TYPES;

  useEffect(() => {
    if (!vehicle) {
      setForm({
        ...emptyForm,
        bodyType: isTrailer ? "semi_trailer" : "cargo",
      });
      setSavedVehicleId(null);
      setAvatarPreview(null);
      setFuelSettings(emptyFuelSettings());
      return;
    }
    setSavedVehicleId(vehicle.id);
    setForm({
      displayName: vehicle.displayName || "",
      manufactureYear: vehicle.manufactureYear ? String(vehicle.manufactureYear) : "",
      truckNumber: vehicle.truckNumber || "",
      fleetStatus: vehicle.fleetStatus || "active",
      ownershipType: vehicle.ownershipType || "own",
      vehicleGroup: vehicle.vehicleGroup || "",
      makeModel: vehicle.makeModel || "",
      vin: vehicle.vin || "",
      stsNumber: vehicle.stsNumber || "",
      garageNumber: vehicle.garageNumber || "",
      bodyType: vehicle.bodyType || (isTrailer ? "semi_trailer" : "cargo"),
      assignedTrailerId: vehicle.assignedTrailerId || "",
      odometerKm: vehicle.odometerKm != null ? String(vehicle.odometerKm) : "",
      counterType: vehicle.counterType || "odometer",
      secondCounterEnabled: !!vehicle.secondCounterEnabled,
      gibddFinesEnabled: !!vehicle.gibddFinesEnabled,
    });
    setAvatarPreview(vehicle.avatarPath ? `/api/fleet/vehicle-avatar?vehicleId=${vehicle.id}` : null);
    setFuelSettings(parseFuelSettings(vehicle.fuelSettings));
  }, [vehicle, isTrailer]);

  useEffect(() => {
    if (!savedVehicleId) return;
    fetch(`/api/documents?entityType=vehicle&entityId=${savedVehicleId}`)
      .then((r) => r.json())
      .then((d) => setDocs(Array.isArray(d) ? d : []));
  }, [savedVehicleId]);

  function update(field: string, value: string | boolean) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function uploadAvatar(vehicleId: string) {
    if (!avatarFile) return;
    const fd = new FormData();
    fd.append("file", avatarFile);
    fd.append("vehicleId", vehicleId);
    await fetch("/api/fleet/vehicle-avatar", { method: "POST", body: fd });
    setAvatarPreview(`/api/fleet/vehicle-avatar?vehicleId=${vehicleId}&t=${Date.now()}`);
    setAvatarFile(null);
  }

  async function uploadDoc(file: File, documentType = "additional_charge_doc") {
    const id = savedVehicleId;
    if (!id) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", "vehicle");
    fd.append("entityId", id);
    fd.append("documentType", documentType);
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    if (res.ok) {
      const list = await fetch(`/api/documents?entityType=vehicle&entityId=${id}`).then((r) => r.json());
      setDocs(Array.isArray(list) ? list : []);
    }
  }

  async function save() {
    setSaving(true);
    const payload = {
      entityType: "vehicle",
      vehicleKind,
      displayName: form.displayName || null,
      manufactureYear: form.manufactureYear ? Number(form.manufactureYear) : null,
      truckNumber: form.truckNumber,
      trailerNumber: isTrailer ? form.truckNumber : null,
      fleetStatus: form.fleetStatus,
      ownershipType: form.ownershipType,
      vehicleGroup: form.vehicleGroup || null,
      makeModel: form.makeModel || null,
      vin: form.vin || null,
      stsNumber: form.stsNumber || null,
      garageNumber: form.garageNumber || null,
      bodyType: form.bodyType || null,
      assignedTrailerId: !isTrailer && form.assignedTrailerId ? form.assignedTrailerId : null,
      odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
      counterType: form.counterType,
      secondCounterEnabled: form.secondCounterEnabled,
      gibddFinesEnabled: form.gibddFinesEnabled,
      fuelSettings,
      vehicleType: isTrailer ? "universal" : "container_truck",
    };

    const res = await fetch(
      mode === "create" ? "/api/fleet" : `/api/fleet/${vehicle!.id}`,
      {
        method: mode === "create" ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "create" ? { type: "vehicle", ...payload } : payload),
      }
    );
    const saved = await res.json();
    if (res.ok && saved?.id) {
      setSavedVehicleId(saved.id);
      await uploadAvatar(saved.id);
      onSaved();
    }
    setSaving(false);
  }

  const infoTab = (
    <div className="space-y-4">
      <div className="flex gap-4 items-start">
        <button
          type="button"
          disabled={readOnly}
          onClick={() => avatarRef.current?.click()}
          className="relative h-20 w-20 shrink-0 rounded-xl border border-dashed border-border bg-surface-hover overflow-hidden flex items-center justify-center hover:border-brand/50 disabled:opacity-60"
        >
          {avatarPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatarPreview} alt="" className="h-full w-full object-cover" />
          ) : (
            <Truck className="h-8 w-8 text-muted-foreground" />
          )}
          {!readOnly && (
            <span className="absolute -bottom-0.5 -right-0.5 rounded-full bg-brand p-1 text-white">
              <Camera size={12} />
            </span>
          )}
        </button>
        <input
          ref={avatarRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setAvatarFile(file);
            setAvatarPreview(URL.createObjectURL(file));
          }}
        />
        <div className="flex-1 grid gap-4 sm:grid-cols-2">
          <Input label="Название *" value={form.displayName} onChange={(e) => update("displayName", e.target.value)} required disabled={readOnly} />
          <Input label="Год выпуска" type="number" value={form.manufactureYear} onChange={(e) => update("manufactureYear", e.target.value)} disabled={readOnly} />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input label={isTrailer ? "Госномер прицепа *" : "Госномер *"} value={form.truckNumber} onChange={(e) => update("truckNumber", e.target.value)} required disabled={readOnly} />
        <Select
          label="Тип"
          options={bodyTypes.map((o) => ({ value: o.value, label: o.label }))}
          value={form.bodyType}
          onChange={(e) => update("bodyType", e.target.value)}
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Select
          label="Статус"
          options={FLEET_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={form.fleetStatus}
          onChange={(e) => update("fleetStatus", e.target.value)}
          disabled={readOnly}
        />
        <Select
          label="Вид собственности"
          options={OWNERSHIP_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          value={form.ownershipType}
          onChange={(e) => update("ownershipType", e.target.value)}
          disabled={readOnly}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Группа" value={form.vehicleGroup} onChange={(e) => update("vehicleGroup", e.target.value)} disabled={readOnly} />
        <Input label="Марка/модель" value={form.makeModel} onChange={(e) => update("makeModel", e.target.value)} disabled={readOnly} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="VIN" value={form.vin} onChange={(e) => update("vin", e.target.value)} disabled={readOnly} />
        <Input label="СТС (номер)" value={form.stsNumber} onChange={(e) => update("stsNumber", e.target.value)} disabled={readOnly} />
      </div>

      <Input label="Гаражный номер" value={form.garageNumber} onChange={(e) => update("garageNumber", e.target.value)} disabled={readOnly} />

      {!isTrailer && (
        <Select
          label="Прицеп"
          options={[
            { value: "", label: "Не назначен" },
            ...trailers.map((t) => ({ value: t.id, label: String(t.displayName || t.truckNumber) })),
          ]}
          value={form.assignedTrailerId}
          onChange={(e) => update("assignedTrailerId", e.target.value)}
          disabled={readOnly}
        />
      )}

      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={form.gibddFinesEnabled}
          onChange={(e) => update("gibddFinesEnabled", e.target.checked)}
          disabled={readOnly}
        />
        Получать штрафы ГИБДД
        <span className="text-xs text-muted-foreground">(интеграция в разработке)</span>
      </label>
    </div>
  );

  const settingsTab = (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium mb-3">Тип счётчика</p>
        <div className="flex flex-wrap gap-2">
          {COUNTER_TYPE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={readOnly}
              onClick={() => update("counterType", opt.value)}
              className={`rounded-xl border px-4 py-2 text-sm transition-colors ${
                form.counterType === opt.value
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border hover:border-brand/30"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={form.secondCounterEnabled}
          onChange={(e) => update("secondCounterEnabled", e.target.checked)}
          disabled={readOnly}
        />
        Включить второй счётчик
      </label>

      <Input
        label={form.counterType === "motohours" ? "Моточасы" : "Одометр, км"}
        type="number"
        value={form.odometerKm}
        onChange={(e) => update("odometerKm", e.target.value)}
        disabled={readOnly}
      />
    </div>
  );

  const fuelTypeSelect = (value: string, onChange: (v: string) => void) => (
    <Select
      options={FUEL_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      disabled={readOnly}
    />
  );

  function updateTank(id: string, patch: Partial<FuelTank>) {
    setFuelSettings((s) => ({
      ...s,
      tanks: s.tanks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  }

  function updateNorm(id: string, patch: Partial<FuelNorm>) {
    setFuelSettings((s) => ({
      ...s,
      norms: s.norms.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
  }

  const fuelTab = (
    <div className="space-y-8 max-w-3xl">
      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-semibold">Топливные баки</h3>
          {!readOnly && (
            <Button
              type="button"
              variant="secondary"
              className="!py-1.5 !px-3 text-xs"
              onClick={() => setFuelSettings((s) => ({ ...s, tanks: [...s.tanks, emptyFuelTank()] }))}
            >
              <Plus size={14} className="mr-1" /> Добавить бак
            </Button>
          )}
        </div>
        <div className="space-y-3">
          {fuelSettings.tanks.map((tank, idx) => (
            <div key={tank.id} className="grid gap-3 sm:grid-cols-[1fr_140px_auto] items-end rounded-xl border border-border p-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Бак {idx + 1} — вид топлива</p>
                {fuelTypeSelect(tank.fuelType, (v) => updateTank(tank.id, { fuelType: v }))}
              </div>
              <Input
                label="Объём, л"
                type="number"
                min="0"
                value={tank.volumeLiters}
                onChange={(e) => updateTank(tank.id, { volumeLiters: e.target.value })}
                disabled={readOnly}
              />
              {!readOnly && (
                <button
                  type="button"
                  className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 mb-1"
                  onClick={() => setFuelSettings((s) => ({ ...s, tanks: s.tanks.filter((t) => t.id !== tank.id) }))}
                  title="Удалить бак"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
          {!fuelSettings.tanks.length && (
            <p className="text-sm text-muted-foreground">Баки не добавлены</p>
          )}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-semibold">Нормы среднего расхода на 100 км</h3>
          {!readOnly && (
            <Button
              type="button"
              variant="secondary"
              className="!py-1.5 !px-3 text-xs"
              onClick={() => setFuelSettings((s) => ({ ...s, norms: [...s.norms, emptyFuelNorm()] }))}
            >
              <Plus size={14} className="mr-1" /> Добавить норму
            </Button>
          )}
        </div>
        <div className="space-y-3">
          {fuelSettings.norms.map((norm, idx) => (
            <div key={norm.id} className="grid gap-3 sm:grid-cols-[120px_1fr_140px_auto] items-end rounded-xl border border-border p-4">
              <p className="text-sm font-medium pb-2">Норма {idx + 1}</p>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Тип топлива</p>
                {fuelTypeSelect(norm.fuelType, (v) => updateNorm(norm.id, { fuelType: v }))}
              </div>
              <Input
                label="л/100 км"
                type="number"
                min="0"
                step="0.1"
                value={norm.litersPer100km}
                onChange={(e) => updateNorm(norm.id, { litersPer100km: e.target.value })}
                disabled={readOnly}
              />
              {!readOnly && (
                <button
                  type="button"
                  className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 mb-1"
                  onClick={() => setFuelSettings((s) => ({ ...s, norms: s.norms.filter((n) => n.id !== norm.id) }))}
                  title="Удалить норму"
                >
                  <Trash2 size={16} />
                </button>
              )}
            </div>
          ))}
          {!fuelSettings.norms.length && (
            <p className="text-sm text-muted-foreground">Нормы не добавлены</p>
          )}
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold mb-3">Максимальная погрешность ДУТ</h3>
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-border p-4">
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              className="h-4 w-4 rounded-full accent-brand"
              checked={fuelSettings.dutTolerance.litersEnabled}
              onChange={(e) =>
                setFuelSettings((s) => ({
                  ...s,
                  dutTolerance: { ...s.dutTolerance, litersEnabled: e.target.checked },
                }))
              }
              disabled={readOnly}
            />
            <span className="whitespace-nowrap">Литры</span>
          </label>
          <div className="flex items-center gap-1">
            <Input
              type="number"
              min="0"
              step="0.1"
              value={fuelSettings.dutTolerance.liters}
              onChange={(e) =>
                setFuelSettings((s) => ({
                  ...s,
                  dutTolerance: { ...s.dutTolerance, liters: e.target.value },
                }))
              }
              disabled={readOnly || !fuelSettings.dutTolerance.litersEnabled}
              className="!w-24"
            />
            <span className="text-sm text-muted-foreground">л.</span>
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer ml-2">
            <input
              type="checkbox"
              className="h-4 w-4 rounded-full accent-brand"
              checked={fuelSettings.dutTolerance.percentEnabled}
              onChange={(e) =>
                setFuelSettings((s) => ({
                  ...s,
                  dutTolerance: { ...s.dutTolerance, percentEnabled: e.target.checked },
                }))
              }
              disabled={readOnly}
            />
            <span className="whitespace-nowrap">Проценты</span>
          </label>
          <div className="flex items-center gap-1">
            <Input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={fuelSettings.dutTolerance.percent}
              onChange={(e) =>
                setFuelSettings((s) => ({
                  ...s,
                  dutTolerance: { ...s.dutTolerance, percent: e.target.value },
                }))
              }
              disabled={readOnly || !fuelSettings.dutTolerance.percentEnabled}
              className="!w-24"
            />
            <span className="text-sm text-muted-foreground">%</span>
          </div>
        </div>
      </section>
    </div>
  );

  const filesTab = (
    <div className="space-y-4">
      {!readOnly && savedVehicleId && (
        <>
          <input
            ref={fileRef}
            type="file"
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadDoc(file);
              e.target.value = "";
            }}
          />
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
            <Plus size={16} className="mr-1" /> Добавить файл
          </Button>
        </>
      )}
      {!savedVehicleId && mode === "create" && (
        <p className="text-sm text-muted-foreground">Сохраните карточку, чтобы загружать файлы</p>
      )}
      <ul className="space-y-2">
        {docs.map((d) => (
          <li key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium truncate">{d.fileName}</p>
              <p className="text-xs text-muted-foreground">
                {DOCUMENT_TYPE_LABELS[d.documentType || ""] || d.documentType || "Файл"}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <a
                href={`/api/documents/${d.id}?inline=1`}
                target="_blank"
                rel="noreferrer"
                className="p-2 rounded-lg text-brand hover:bg-brand/10"
                title="Просмотр"
              >
                <Eye size={16} />
              </a>
              <a href={`/api/documents/${d.id}?download=1`} download={d.fileName} className="text-brand text-xs hover:underline">
                Скачать
              </a>
            </div>
          </li>
        ))}
        {!docs.length && savedVehicleId && <li className="text-muted-foreground text-sm">Файлы не загружены</li>}
      </ul>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface" onClick={onClose}>
      <div className="flex flex-col h-full" onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-4 shrink-0">
          <div>
            <h2 className="text-xl font-bold">{title}</h2>
            {vehicle && (
              <Badge status={vehicle.fleetStatus || "active"} label={getFleetStatusLabel(vehicle.fleetStatus)} />
            )}
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground text-2xl leading-none px-2">×</button>
        </header>

        <div className="px-6 pt-4 shrink-0">
          <Tabs
            tabs={[
              { id: "info", label: "Информация" },
              { id: "settings", label: "Настройки" },
              { id: "fuel", label: "Топливо" },
              { id: "files", label: "Файлы" },
            ]}
            active={activeTab}
            onChange={(id) => setActiveTab(id as TabId)}
          />
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-4">
          {activeTab === "info" && infoTab}
          {activeTab === "settings" && settingsTab}
          {activeTab === "fuel" && fuelTab}
          {activeTab === "files" && filesTab}
        </div>

        <footer className="flex gap-3 flex-wrap border-t border-border px-6 py-4 shrink-0">
          {readOnly && (
            <Button variant="accent" onClick={() => setEditMode(true)}>Редактировать</Button>
          )}
          {editMode && (
            <Button variant="accent" onClick={save} disabled={saving || !form.truckNumber.trim()}>
              {saving ? "Сохранение..." : "Сохранить"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>{readOnly ? "Закрыть" : "Отмена"}</Button>
        </footer>
      </div>
    </div>
  );
}
