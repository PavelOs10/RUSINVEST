"use client";

import { useEffect, useState } from "react";
import { Button, Input, Select, Badge } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";

type Driver = {
  id: string;
  fullName: string;
  phone: string;
  licenseNumber?: string | null;
  status: string;
  currentLocation?: string | null;
  assignedVehicleId?: string | null;
  vehicle?: { id: string; displayName?: string | null; truckNumber: string; assignedTrailerId?: string | null } | null;
};

type Truck = {
  id: string;
  displayName?: string | null;
  truckNumber: string;
  assignedTrailerId?: string | null;
};

type Trailer = { id: string; displayName?: string | null; truckNumber: string };

type Doc = {
  id: string;
  fileName: string;
  filePath: string;
  verificationStatus: string;
};

export function DriverCard({
  driver,
  trucks: initialTrucks,
  trailers = [],
  onClose,
  onSaved,
}: {
  driver: Driver;
  trucks: Truck[];
  trailers?: Trailer[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [trucks, setTrucks] = useState(initialTrucks);
  const [form, setForm] = useState({
    fullName: driver.fullName,
    phone: driver.phone,
    licenseNumber: driver.licenseNumber || "",
    currentLocation: driver.currentLocation || "",
    assignedVehicleId: driver.assignedVehicleId || driver.vehicle?.id || "",
    assignedTrailerId: driver.vehicle?.assignedTrailerId || "",
  });
  const [docs, setDocs] = useState<Doc[]>([]);
  const [saving, setSaving] = useState(false);
  const [showNewVehicle, setShowNewVehicle] = useState(false);
  const [newVehicle, setNewVehicle] = useState({ displayName: "", truckNumber: "" });
  const [addingVehicle, setAddingVehicle] = useState(false);

  useEffect(() => {
    fetch(`/api/documents?entityType=company&entityId=${driver.id}`)
      .then((r) => r.json())
      .then((d) => setDocs(Array.isArray(d) ? d : []));
  }, [driver.id]);

  useEffect(() => {
    if (!form.assignedVehicleId) return;
    const truck = trucks.find((t) => t.id === form.assignedVehicleId);
    if (truck?.assignedTrailerId && !form.assignedTrailerId) {
      setForm((f) => ({ ...f, assignedTrailerId: truck.assignedTrailerId || "" }));
    }
  }, [form.assignedVehicleId, form.assignedTrailerId, trucks]);

  async function save() {
    setSaving(true);
    await fetch(`/api/fleet/${driver.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        entityType: "driver",
        fullName: form.fullName,
        phone: form.phone,
        licenseNumber: form.licenseNumber,
        currentLocation: form.currentLocation || null,
        assignedVehicleId: form.assignedVehicleId || null,
      }),
    });

    if (form.assignedVehicleId) {
      await fetch(`/api/fleet/${form.assignedVehicleId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entityType: "vehicle",
          assignedTrailerId: form.assignedTrailerId || null,
        }),
      });
    }

    setSaving(false);
    onSaved();
  }

  async function uploadDoc(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", "company");
    fd.append("entityId", driver.id);
    fd.append("documentType", "additional_charge_doc");
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    if (res.ok) {
      const list = await fetch(`/api/documents?entityType=company&entityId=${driver.id}`).then((r) => r.json());
      setDocs(Array.isArray(list) ? list : []);
    }
  }

  async function addVehicle() {
    if (!newVehicle.truckNumber.trim()) return;
    setAddingVehicle(true);
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "vehicle",
        vehicleKind: "truck",
        displayName: newVehicle.displayName || newVehicle.truckNumber,
        truckNumber: newVehicle.truckNumber,
        ownershipType: "own",
        vehicleType: "container_truck",
        containerTypesSupported: ["ft20", "ft40"],
      }),
    });
    const vehicle = await res.json();
    if (vehicle?.id) {
      const entry = { id: vehicle.id, displayName: vehicle.displayName, truckNumber: vehicle.truckNumber };
      setTrucks((prev) => [...prev, entry]);
      setForm((f) => ({ ...f, assignedVehicleId: vehicle.id }));
      setShowNewVehicle(false);
      setNewVehicle({ displayName: "", truckNumber: "" });
    }
    setAddingVehicle(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold">Карточка водителя</h2>
            <Badge status={driver.status} label={driver.status === "active" ? "Активен" : "Неактивен"} />
          </div>
          <button type="button" onClick={onClose} className="text-muted-foreground hover:text-foreground text-xl leading-none">×</button>
        </div>

        <div className="space-y-4">
          <Input label="Фамилия, имя, отчество" value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} />
          <Input label="Телефон" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
          <Input label="Номер ВУ" value={form.licenseNumber} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} />
          <CityAutocomplete
            label="Город базирования"
            value={form.currentLocation}
            onChange={(v) => setForm({ ...form, currentLocation: v })}
          />

          <div className="space-y-2 rounded-xl border border-border p-3">
            <p className="text-sm font-medium">Транспортное средство</p>
            <Select
              label="Тягач"
              options={[
                { value: "", label: "Не назначено" },
                ...trucks.map((v) => ({ value: v.id, label: String(v.displayName || v.truckNumber) })),
              ]}
              value={form.assignedVehicleId}
              onChange={(e) => setForm({ ...form, assignedVehicleId: e.target.value, assignedTrailerId: "" })}
            />
            <Select
              label="Прицеп"
              options={[
                { value: "", label: "Не назначен" },
                ...trailers.map((t) => ({ value: t.id, label: String(t.displayName || t.truckNumber) })),
              ]}
              value={form.assignedTrailerId}
              onChange={(e) => setForm({ ...form, assignedTrailerId: e.target.value })}
            />
            {!showNewVehicle ? (
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowNewVehicle(true)}>
                + Добавить новое ТС
              </Button>
            ) : (
              <div className="rounded-xl border border-border p-3 space-y-2">
                <p className="text-sm font-medium">Новое ТС</p>
                <Input label="Название" value={newVehicle.displayName} onChange={(e) => setNewVehicle({ ...newVehicle, displayName: e.target.value })} />
                <Input label="Госномер *" value={newVehicle.truckNumber} onChange={(e) => setNewVehicle({ ...newVehicle, truckNumber: e.target.value })} />
                <div className="flex gap-2">
                  <Button type="button" variant="accent" size="sm" onClick={addVehicle} disabled={addingVehicle}>
                    {addingVehicle ? "..." : "Сохранить ТС"}
                  </Button>
                  <Button type="button" variant="secondary" size="sm" onClick={() => setShowNewVehicle(false)}>Отмена</Button>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground/80">Копии документов на водителя</p>
            <Input type="file" accept="image/*,.pdf" onChange={(e) => e.target.files?.[0] && uploadDoc(e.target.files[0])} />
            <ul className="space-y-1 text-sm">
              {docs.map((d) => (
                <li key={d.id} className="flex justify-between gap-2 rounded-lg border border-border px-3 py-2">
                  <span className="truncate">{d.fileName}</span>
                  <a href={`/api/documents/${d.id}`} className="text-brand shrink-0" target="_blank" rel="noreferrer">Скачать</a>
                </li>
              ))}
              {!docs.length && <li className="text-muted-foreground text-xs">Документы не загружены</li>}
            </ul>
          </div>

          <div className="flex gap-2 pt-2">
            <Button variant="accent" onClick={save} disabled={saving}>{saving ? "Сохранение..." : "Сохранить"}</Button>
            <Button variant="secondary" onClick={onClose}>Закрыть</Button>
          </div>
        </div>
      </div>
    </div>
  );
}
