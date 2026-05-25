"use client";

import { useEffect, useState } from "react";
import { Button, Input, Select, Badge } from "@/components/ui";
import {
  FLEET_STATUS_OPTIONS,
  OWNERSHIP_OPTIONS,
  TRUCK_BODY_TYPES,
  TRAILER_BODY_TYPES,
  getFleetStatusLabel,
  type FleetVehicle,
} from "@/lib/fleet-options";

type Doc = { id: string; fileName: string };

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
  requisites: "",
  garageNumber: "",
  bodyType: "",
  assignedTrailerId: "",
  odometerKm: "",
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
  const [form, setForm] = useState(emptyForm);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [saving, setSaving] = useState(false);

  const readOnly = mode === "view" && !editMode;
  const isTrailer = vehicleKind === "trailer";
  const title = mode === "create"
    ? isTrailer ? "Добавление прицепа" : "Добавление ТС"
    : isTrailer ? "Карточка прицепа" : "Карточка ТС";

  useEffect(() => {
    if (!vehicle) {
      setForm({
        ...emptyForm,
        bodyType: isTrailer ? "semi_trailer" : "cargo",
      });
      return;
    }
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
      requisites: vehicle.requisites || "",
      garageNumber: vehicle.garageNumber || "",
      bodyType: vehicle.bodyType || (isTrailer ? "semi_trailer" : "cargo"),
      assignedTrailerId: vehicle.assignedTrailerId || "",
      odometerKm: vehicle.odometerKm != null ? String(vehicle.odometerKm) : "",
    });
  }, [vehicle, isTrailer]);

  useEffect(() => {
    if (!vehicle?.id) return;
    fetch(`/api/documents?entityType=vehicle&entityId=${vehicle.id}`)
      .then((r) => r.json())
      .then((d) => setDocs(Array.isArray(d) ? d : []));
  }, [vehicle?.id]);

  function update(field: string, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  async function uploadDoc(file: File) {
    if (!vehicle?.id) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", "vehicle");
    fd.append("entityId", vehicle.id);
    fd.append("documentType", "additional_charge_doc");
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    if (res.ok) {
      const list = await fetch(`/api/documents?entityType=vehicle&entityId=${vehicle.id}`).then((r) => r.json());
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
      requisites: form.requisites || null,
      garageNumber: form.garageNumber || null,
      bodyType: form.bodyType || null,
      assignedTrailerId: !isTrailer && form.assignedTrailerId ? form.assignedTrailerId : null,
      odometerKm: form.odometerKm ? Number(form.odometerKm) : null,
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
    const stsFile = (document.getElementById("vehicle-sts-file") as HTMLInputElement)?.files?.[0];
    if (stsFile && saved?.id) {
      const fd = new FormData();
      fd.append("file", stsFile);
      fd.append("entityType", "vehicle");
      fd.append("entityId", saved.id);
      fd.append("documentType", "additional_charge_doc");
      await fetch("/api/documents", { method: "POST", body: fd });
    }
    setSaving(false);
    if (res.ok) onSaved();
  }

  const bodyTypes = isTrailer ? TRAILER_BODY_TYPES : TRUCK_BODY_TYPES;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-5">
          <div>
            <h2 className="text-lg font-bold">{title}</h2>
            {vehicle && (
              <Badge status={vehicle.fleetStatus || "active"} label={getFleetStatusLabel(vehicle.fleetStatus)} />
            )}
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>

        <div className="space-y-4">
          <Input label="Название *" value={form.displayName} onChange={(e) => update("displayName", e.target.value)} required disabled={readOnly} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Год выпуска" type="number" value={form.manufactureYear} onChange={(e) => update("manufactureYear", e.target.value)} disabled={readOnly} />
            <Input label={isTrailer ? "Госномер прицепа *" : "Госномер *"} value={form.truckNumber} onChange={(e) => update("truckNumber", e.target.value)} required disabled={readOnly} />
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
            <Select
              label="Тип"
              options={bodyTypes.map((o) => ({ value: o.value, label: o.label }))}
              value={form.bodyType}
              onChange={(e) => update("bodyType", e.target.value)}
              disabled={readOnly}
            />
            <Input label="Группа" value={form.vehicleGroup} onChange={(e) => update("vehicleGroup", e.target.value)} disabled={readOnly} />
          </div>
          <Input label="Марка/модель" value={form.makeModel} onChange={(e) => update("makeModel", e.target.value)} disabled={readOnly} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="VIN" value={form.vin} onChange={(e) => update("vin", e.target.value)} disabled={readOnly} />
            <Input label="СТС (номер)" value={form.stsNumber} onChange={(e) => update("stsNumber", e.target.value)} disabled={readOnly} />
          </div>
          <Input label="Реквизиты" value={form.requisites} onChange={(e) => update("requisites", e.target.value)} disabled={readOnly} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Гаражный номер" value={form.garageNumber} onChange={(e) => update("garageNumber", e.target.value)} disabled={readOnly} />
            {!isTrailer && (
              <Input label="Счётчик, км" type="number" value={form.odometerKm} onChange={(e) => update("odometerKm", e.target.value)} disabled={readOnly} />
            )}
          </div>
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
          {!readOnly && (
            <Input id="vehicle-sts-file" label="СТС (скан файла)" type="file" accept="image/*,.pdf" />
          )}
          {vehicle?.id && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground/80">Файлы</p>
              {!readOnly && (
                <Input type="file" accept="image/*,.pdf" onChange={(e) => e.target.files?.[0] && uploadDoc(e.target.files[0])} />
              )}
              <ul className="space-y-1 text-sm">
                {docs.map((d) => (
                  <li key={d.id} className="flex justify-between gap-2 rounded-lg border border-border px-3 py-2">
                    <span className="truncate">{d.fileName}</span>
                    <a href={`/api/documents/${d.id}`} className="text-brand shrink-0" target="_blank" rel="noreferrer">Скачать</a>
                  </li>
                ))}
                {!docs.length && <li className="text-muted-foreground text-xs">Файлы не загружены</li>}
              </ul>
            </div>
          )}

          <div className="flex gap-2 pt-2 flex-wrap">
            {readOnly && (
              <Button variant="accent" onClick={() => setEditMode(true)}>Редактировать</Button>
            )}
            {editMode && (
              <Button variant="accent" onClick={save} disabled={saving || !form.truckNumber.trim()}>
                {saving ? "Сохранение..." : "Сохранить"}
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>{readOnly ? "Закрыть" : "Отмена"}</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
