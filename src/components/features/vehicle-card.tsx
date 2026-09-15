"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Plus, Trash2, Truck } from "lucide-react";
import { Button, Input, Select, Badge, Tabs } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { maskPlateRu, maskTrailerPlateRu, maskStsSeries, maskStsNumber } from "@/lib/formatters";
import { cn } from "@/lib/utils";
import {
  FLEET_STATUS_OPTIONS,
  OWNERSHIP_OPTIONS,
  TRUCK_BODY_TYPES,
  TRAILER_BODY_TYPES,
  COUNTER_TYPE_OPTIONS,
  getFleetStatusLabel,
  type FleetVehicle,
} from "@/lib/fleet-options";
import { DOCUMENT_TYPE_LABELS, VEHICLE_DOCUMENT_TYPE_OPTIONS, VEHICLE_DOC_TYPES_WITH_EXPIRY } from "@/lib/constants";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import {
  FUEL_TYPE_OPTIONS,
  emptyFuelSettings,
  emptyFuelTank,
  emptyFuelNorm,
  parseFuelSettings,
  formatTankCapacities,
  tanksRequiredError,
  type VehicleFuelSettings,
  type FuelTank,
  type FuelNorm,
} from "@/lib/fuel-options";
import { FuelLevelChart } from "@/components/features/fuel-level-chart";
import { AxleLayoutEditor } from "@/components/features/axle-layout-editor";
import { defaultAxleLayout, parseAxleLayout, type AxleLayout } from "@/lib/axle-layout";
import { Eye } from "lucide-react";

type Doc = {
  id: string;
  fileName: string;
  documentType?: string;
  mimeType?: string;
  expiryDate?: string | null;
};

function docExpiryStatus(expiryDate?: string | null): "expired" | "soon" | "ok" | null {
  if (!expiryDate) return null;
  const exp = new Date(expiryDate).getTime();
  if (Number.isNaN(exp)) return null;
  const now = Date.now();
  const warnMs = 30 * 24 * 60 * 60 * 1000;
  if (exp < now) return "expired";
  if (exp - now <= warnMs) return "soon";
  return "ok";
}

function formatDateRu(value?: string | null) {
  if (!value) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("ru-RU");
}

type TabId = "info" | "settings" | "fuel" | "files" | "inspections";

const emptyForm = {
  displayName: "",
  manufactureYear: "",
  truckNumber: "",
  fleetStatus: "active",
  ownershipType: "own",
  vehicleGroup: "",
  make: "",
  model: "",
  vin: "",
  stsSeries: "",
  stsNumber: "",
  garageNumber: "",
  bodyType: "",
  assignedTrailerId: "",
  odometerKm: "",
  counterType: "odometer",
  secondCounterEnabled: false,
  gibddFinesEnabled: false,
  defaultProblemResponsibleUserId: "",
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
  const [fuelSettings, setFuelSettings] = useState<VehicleFuelSettings>(emptyFuelSettings({ withTank: true }));
  const [axleLayout, setAxleLayout] = useState<AxleLayout>(() => defaultAxleLayout(vehicleKind));
  const [saveError, setSaveError] = useState("");
  const [staff, setStaff] = useState<Array<{ id: string; fullName: string }>>([]);
  const [inspections, setInspections] = useState<Array<{ id: string; performedAt: string; resultLabel: string; result: string; typeLabel: string; driver?: { fullName: string } | null }>>([]);
  const avatarRef = useRef<HTMLInputElement>(null);
  const [uploadDocType, setUploadDocType] = useState<string>(VEHICLE_DOCUMENT_TYPE_OPTIONS[0].value);
  const [pendingDocs, setPendingDocs] = useState<DropFile[]>([]);
  const [uploadExpiryDate, setUploadExpiryDate] = useState("");
  const [fuelChart, setFuelChart] = useState<{
    chart: Array<{ t: string; level: number; source: string }>;
    chartEvents: Array<{ id: string; t: string; kind: string; volume: number; level: number | null; status: string }>;
    levelLiters: number | null;
    levelSource: string | null;
    calculatedLevel: number | null;
    staleDutHours: number | null;
    lastDutAt: string | null;
    tanksLabel: string | null;
    odometerKm: number | null;
    odometerSource: string | null;
    odometerUpdatedAt: string | null;
    periodKm: number | null;
  } | null>(null);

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
      setFuelSettings(emptyFuelSettings({ withTank: !isTrailer }));
      setAxleLayout(defaultAxleLayout(vehicleKind));
      setSaveError("");
      return;
    }
    setSavedVehicleId(vehicle.id);
    setForm({
      displayName: vehicle.displayName || "",
      manufactureYear: vehicle.manufactureYear ? String(vehicle.manufactureYear) : "",
      truckNumber: vehicle.truckNumber
        ? (isTrailer ? maskTrailerPlateRu : maskPlateRu)(vehicle.truckNumber)
        : "",
      fleetStatus: vehicle.fleetStatus || "active",
      ownershipType: vehicle.ownershipType || "own",
      vehicleGroup: vehicle.vehicleGroup || "",
      make: vehicle.make || (vehicle.makeModel ? vehicle.makeModel.split(" ")[0] : ""),
      model: vehicle.model || (vehicle.makeModel ? vehicle.makeModel.split(" ").slice(1).join(" ") : ""),
      vin: vehicle.vin || "",
      stsSeries: vehicle.stsSeries ? maskStsSeries(vehicle.stsSeries) : "",
      stsNumber: vehicle.stsNumber ? maskStsNumber(vehicle.stsNumber) : "",
      garageNumber: vehicle.garageNumber || "",
      bodyType: vehicle.bodyType || (isTrailer ? "semi_trailer" : "cargo"),
      assignedTrailerId: vehicle.assignedTrailerId || "",
      odometerKm: vehicle.odometerKm != null ? String(vehicle.odometerKm) : "",
      counterType: vehicle.counterType || "odometer",
      secondCounterEnabled: !!vehicle.secondCounterEnabled,
      gibddFinesEnabled: !!vehicle.gibddFinesEnabled,
      defaultProblemResponsibleUserId: vehicle.defaultProblemResponsibleUserId || "",
    });
    setAvatarPreview(vehicle.avatarPath ? `/api/fleet/vehicle-avatar?vehicleId=${vehicle.id}` : null);
    setFuelSettings(parseFuelSettings(vehicle.fuelSettings));
    setAxleLayout(parseAxleLayout(vehicle.axleLayout, vehicleKind));
    setSaveError("");
  }, [vehicle, isTrailer]);

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => setStaff(Array.isArray(d) ? d : []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!savedVehicleId) return;
    fetch(`/api/documents?entityType=vehicle&entityId=${savedVehicleId}`)
      .then((r) => r.json())
      .then((d) => setDocs(Array.isArray(d) ? d : []));
  }, [savedVehicleId]);

  useEffect(() => {
    if (!savedVehicleId || activeTab !== "fuel" || isTrailer) return;
    fetch(`/api/fuel-refuels/vehicle/${savedVehicleId}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.context) {
          setFuelChart({
            chart: j.context.chart || [],
            chartEvents: j.context.chartEvents || [],
            levelLiters: j.context.levelLiters,
            levelSource: j.context.levelSource,
            calculatedLevel: j.context.calculatedLevel,
            staleDutHours: j.context.staleDutHours,
            lastDutAt: j.context.lastDutAt,
            tanksLabel: j.context.tanksLabel,
            odometerKm: j.context.vehicle?.odometerKm ?? null,
            odometerSource: j.context.vehicle?.odometerSource ?? null,
            odometerUpdatedAt: j.context.vehicle?.odometerUpdatedAt ?? null,
            periodKm: j.context.periodKm ?? null,
          });
        }
      })
      .catch(() => undefined);
  }, [savedVehicleId, activeTab, isTrailer]);

  useEffect(() => {
    if (!savedVehicleId || activeTab !== "inspections") return;
    fetch(`/api/driver-inspections?vehicleId=${savedVehicleId}`)
      .then((r) => r.json())
      .then((j) => setInspections(j.inspections || []))
      .catch(() => undefined);
  }, [savedVehicleId, activeTab]);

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

  async function deleteDoc(docId: string) {
    if (!confirm("Удалить файл?")) return;
    const res = await fetch(`/api/documents/${docId}`, { method: "DELETE" });
    if (res.ok) {
      setDocs((list) => list.filter((d) => d.id !== docId));
    }
  }

  async function uploadDoc(file: File, documentType = "additional_charge_doc", expiryDate = "") {
    const id = savedVehicleId;
    if (!id) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", "vehicle");
    fd.append("entityId", id);
    fd.append("documentType", documentType);
    if (expiryDate) fd.append("expiryDate", expiryDate);
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    if (res.ok) {
      const list = await fetch(`/api/documents?entityType=vehicle&entityId=${id}`).then((r) => r.json());
      setDocs(Array.isArray(list) ? list : []);
      setUploadExpiryDate("");
    }
  }

  async function save() {
    setSaving(true);
    setSaveError("");
    const tankError = tanksRequiredError(vehicleKind, fuelSettings);
    if (tankError) {
      setSaveError(tankError);
      setActiveTab("fuel");
      setSaving(false);
      return;
    }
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
      make: form.make || null,
      model: form.model || null,
      makeModel: [form.make, form.model].filter(Boolean).join(" ") || null,
      vin: form.vin || null,
      stsSeries: form.stsSeries || null,
      stsNumber: form.stsNumber || null,
      garageNumber: form.garageNumber || null,
      bodyType: form.bodyType || null,
      assignedTrailerId: !isTrailer && form.assignedTrailerId ? form.assignedTrailerId : null,
      odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
      counterType: form.counterType,
      secondCounterEnabled: form.secondCounterEnabled,
      gibddFinesEnabled: form.gibddFinesEnabled,
      fuelSettings,
      axleLayout,
      vehicleType: isTrailer ? "universal" : "container_truck",
      defaultProblemResponsibleUserId: form.defaultProblemResponsibleUserId || null,
      defaultProblemResponsibleName:
        staff.find((s) => s.id === form.defaultProblemResponsibleUserId)?.fullName || null,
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
    if (!res.ok) {
      setSaveError(saved?.error || "Не удалось сохранить карточку ТС");
      if (String(saved?.error || "").toLowerCase().includes("бак")) setActiveTab("fuel");
      setSaving(false);
      return;
    }
    if (saved?.id) {
      setSavedVehicleId(saved.id);
      await uploadAvatar(saved.id);
      if (mode === "create" && !isTrailer) {
        try {
          const tRes = await fetch("/api/service-reminders/templates");
          const tJson = await tRes.json();
          const make = (form.make || "").toLowerCase();
          const model = (form.model || form.displayName || "").toLowerCase();
          const offered = ((tJson.templates || []) as Array<{ id: string; name: string; make?: string | null; model?: string | null }>).filter((t) => {
            const makeHit = t.make && make && t.make.toLowerCase() === make;
            const modelHit =
              t.model && model && model.includes(t.model.toLowerCase());
            return Boolean(makeHit || modelHit);
          });
          if (offered.length) {
            const names = offered.map((t) => t.name).join(", ");
            if (window.confirm(`Для этой модели есть регламент (${names}). Применить к новому ТС? История ТО не создаётся — только правила.`)) {
              await fetch("/api/service-reminders/templates", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "apply",
                  templateId: offered[0].id,
                  vehicleIds: [saved.id],
                }),
              });
            }
          }
        } catch {
          /* шаблон необязателен */
        }
      }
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

      {vehicle?.lastInspection && (
        <a
          href={`/carrier/fleet/driver-inspections?vehicleId=${vehicle.id}`}
          className={cn(
            "block rounded-xl border px-3 py-2 text-sm",
            vehicle.lastInspection.warning ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-900"
          )}
        >
          <span className="font-medium">Последний осмотр: </span>
          {vehicle.lastInspection.lastInspectionAt
            ? new Date(vehicle.lastInspection.lastInspectionAt).toLocaleString("ru-RU")
            : "нет данных"}
          {vehicle.lastInspection.lastInspectionResult === "ok"
            ? " · без замечаний"
            : vehicle.lastInspection.lastInspectionResult === "critical"
              ? " · критический"
              : vehicle.lastInspection.lastInspectionResult === "remarks"
                ? " · с замечанием"
                : vehicle.lastInspection.warning
                  ? " · требуется осмотр"
                  : ""}
        </a>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={isTrailer ? "Госномер прицепа *" : "Госномер *"}
          value={form.truckNumber}
          onChange={(e) => update("truckNumber", (isTrailer ? maskTrailerPlateRu : maskPlateRu)(e.target.value))}
          placeholder={isTrailer ? "АА 0000 00" : "А 000 АА 00"}
          required
          disabled={readOnly}
        />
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
        <Input label="Марка" value={form.make} onChange={(e) => update("make", e.target.value)} disabled={readOnly} placeholder="напр. Volvo" />
        <Input label="Модель" value={form.model} onChange={(e) => update("model", e.target.value)} disabled={readOnly} placeholder="напр. FH" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Группа" value={form.vehicleGroup} onChange={(e) => update("vehicleGroup", e.target.value)} disabled={readOnly} />
        <Input label="VIN" value={form.vin} onChange={(e) => update("vin", e.target.value)} disabled={readOnly} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="СТС — серия" value={form.stsSeries} onChange={(e) => update("stsSeries", maskStsSeries(e.target.value))} disabled={readOnly} placeholder="00 АА" />
        <Input label="СТС — номер" value={form.stsNumber} onChange={(e) => update("stsNumber", maskStsNumber(e.target.value))} disabled={readOnly} placeholder="000000" />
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

      {!isTrailer && (
        <Select
          label="Ответственный по проблемам ТС (по умолчанию)"
          options={[{ value: "", label: "Не задан — назначать владельца компании" }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]}
          value={form.defaultProblemResponsibleUserId}
          onChange={(e) => update("defaultProblemResponsibleUserId", e.target.value)}
          disabled={readOnly}
        />
      )}
      <AxleLayoutEditor
        kind={isTrailer ? "trailer" : "truck"}
        value={axleLayout}
        readOnly={readOnly}
        onChange={setAxleLayout}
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
      {savedVehicleId && (
        <section>
          <h3 className="text-sm font-semibold mb-2">График уровня топлива</h3>
          <div className="mb-2 space-y-1 text-xs text-muted-foreground">
            {fuelChart?.levelLiters != null && fuelChart.levelSource && fuelChart.levelSource !== "calculated" ? (
              <p>
                Уровень {Math.round(fuelChart.levelLiters)} л · {fuelChart.levelSource === "dut" ? "ДУТ" : fuelChart.levelSource === "can" ? "CAN" : fuelChart.levelSource}
                {fuelChart.lastDutAt
                  ? ` · ${new Date(fuelChart.lastDutAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </p>
            ) : fuelChart?.calculatedLevel != null ? (
              <p>Остаток ~{Math.round(fuelChart.calculatedLevel)} л · расчётный</p>
            ) : null}
            {fuelChart?.odometerKm != null && (
              <p>
                Последний одометр: {Math.round(fuelChart.odometerKm).toLocaleString("ru-RU")} км
                {fuelChart.odometerSource === "glonass"
                  ? " · ГЛОНАСС"
                  : fuelChart.odometerSource === "manual"
                    ? " · вручную"
                    : fuelChart.odometerSource
                      ? ` · ${fuelChart.odometerSource}`
                      : ""}
                {fuelChart.odometerUpdatedAt
                  ? ` · ${new Date(fuelChart.odometerUpdatedAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </p>
            )}
            {fuelChart?.periodKm != null && <p>Пробег за период: {fuelChart.periodKm.toLocaleString("ru-RU")} км</p>}
            {(fuelChart?.tanksLabel || formatTankCapacities(fuelSettings)) && (
              <p>Баки: {fuelChart?.tanksLabel || formatTankCapacities(fuelSettings)}</p>
            )}
            {fuelChart?.staleDutHours != null && (
              <p className="text-amber-700">ДУТ: данные не поступают {fuelChart.staleDutHours} ч.</p>
            )}
          </div>
          <FuelLevelChart points={fuelChart?.chart || []} events={fuelChart?.chartEvents || []} />
        </section>
      )}
      <section>
        <div className="flex items-center justify-between gap-3 mb-3">
          <h3 className="text-sm font-semibold">Топливные баки{!isTrailer && <span className="text-red-500"> *</span>}</h3>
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
            isTrailer ? (
              <p className="text-sm text-muted-foreground">Баки не добавлены</p>
            ) : (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
                Баки не добавлены. Без объёма бака карточку тягача сохранить нельзя — это основной параметр контроля топлива.
              </p>
            )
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
        <div className="space-y-3 rounded-xl border border-border bg-surface/40 p-3">
          <Select
            label="Тип документа"
            options={VEHICLE_DOCUMENT_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            value={uploadDocType}
            onChange={(e) => setUploadDocType(e.target.value)}
            className="!w-48"
          />
          {VEHICLE_DOC_TYPES_WITH_EXPIRY.has(uploadDocType) && (
            <DateInput
              label="Действует до"
              value={uploadExpiryDate}
              onChange={(e) => setUploadExpiryDate(e.target.value)}
              className="!w-40"
              inputClassName="h-[42px]"
            />
          )}
          <FileDropzone
            files={pendingDocs}
            onChange={setPendingDocs}
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
            label="Перетащите файлы или нажмите, чтобы выбрать"
          />
          <Button
            type="button"
            variant="secondary"
            disabled={!pendingDocs.length}
            onClick={async () => {
              const ordered = [...pendingDocs].sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)));
              for (const f of ordered) {
                if (f.file) await uploadDoc(f.file, uploadDocType, uploadExpiryDate);
              }
              setPendingDocs([]);
            }}
          >
            <Plus size={16} className="mr-1" /> Загрузить файлы
          </Button>
        </div>
      )}
      {!savedVehicleId && mode === "create" && (
        <p className="text-sm text-muted-foreground">Сохраните карточку, чтобы загружать файлы</p>
      )}
      <ul className="space-y-2">
        {docs.map((d) => {
          const expiryStatus = docExpiryStatus(d.expiryDate);
          return (
            <li key={d.id} className="flex items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium truncate">{d.fileName}</p>
                <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                  <span>{DOCUMENT_TYPE_LABELS[d.documentType || ""] || d.documentType || "Файл"}</span>
                  {d.expiryDate && (
                    <span
                      className={cn(
                        "rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                        expiryStatus === "expired" && "bg-red-50 text-red-700 dark:bg-red-500/20 dark:text-red-300",
                        expiryStatus === "soon" && "bg-amber-50 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
                        expiryStatus === "ok" && "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
                      )}
                    >
                      до {formatDateRu(d.expiryDate)}
                    </span>
                  )}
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
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => deleteDoc(d.id)}
                    className="p-2 rounded-lg text-red-500 hover:bg-red-500/10"
                    title="Удалить файл"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
        {!docs.length && savedVehicleId && <li className="text-muted-foreground text-sm">Файлы не загружены</li>}
      </ul>
    </div>
  );

  const inspectionsTab = (
    <div className="space-y-3 text-sm">
      <a className="text-brand hover:underline" href={`/carrier/fleet/driver-inspections?vehicleId=${savedVehicleId || vehicle?.id || ""}`}>
        Открыть все осмотры ТС
      </a>
      {inspections.length === 0 ? (
        <p className="text-muted-foreground">Осмотров пока нет</p>
      ) : (
        <ul className="space-y-2">
          {inspections.slice(0, 20).map((i) => (
            <li key={i.id}>
              <a
                href={`/carrier/fleet/driver-inspections?id=${i.id}&vehicleId=${savedVehicleId || ""}`}
                className="block rounded-xl border border-border px-3 py-2 hover:border-brand/40"
              >
                <div className="font-medium">{i.typeLabel} · {i.resultLabel}</div>
                <div className="text-xs text-muted-foreground">
                  {new Date(i.performedAt).toLocaleString("ru-RU")}
                  {i.driver?.fullName ? ` · ${i.driver.fullName}` : ""}
                </div>
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <ResizableModal
      open
      onClose={onClose}
      title={title}
      storageKey={`vehicle-card-${vehicleKind}`}
      headerAccent={
        vehicle ? (
          <Badge status={vehicle.fleetStatus || "active"} label={getFleetStatusLabel(vehicle.fleetStatus)} />
        ) : undefined
      }
      footer={
        <>
          {readOnly && (
            <Button variant="accent" onClick={() => setEditMode(true)}>Редактировать</Button>
          )}
          {editMode && (
            <Button variant="accent" onClick={save} disabled={saving || !form.truckNumber.trim()}>
              {saving ? "Сохранение..." : "Сохранить"}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>{readOnly ? "Закрыть" : "Отмена"}</Button>
        </>
      }
    >
      <div className="mb-4">
        <Tabs
          tabs={[
            { id: "info", label: "Информация" },
            { id: "settings", label: "Настройки" },
            { id: "fuel", label: "Топливо" },
            { id: "files", label: "Файлы" },
            { id: "inspections", label: "Осмотры" },
          ]}
          active={activeTab}
          onChange={(id) => setActiveTab(id as TabId)}
        />
      </div>
      {saveError && (
        <p className="mb-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{saveError}</p>
      )}
      {activeTab === "info" && infoTab}
      {activeTab === "settings" && settingsTab}
      {activeTab === "fuel" && fuelTab}
      {activeTab === "files" && filesTab}
      {activeTab === "inspections" && inspectionsTab}
    </ResizableModal>
  );
}
