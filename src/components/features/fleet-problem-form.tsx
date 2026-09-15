"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { maskPlateRu } from "@/lib/formatters";
import {
  FLEET_PROBLEM_CATEGORIES,
  FLEET_PROBLEM_EXECUTOR_TYPES,
  FLEET_PROBLEM_PRIORITIES,
  FLEET_PROBLEM_SOURCES,
  FLEET_REPAIR_CLASSES,
  OPERATION_PERMISSIONS,
} from "@/lib/fleet-problem-options";

export type ProblemVehicle = {
  id: string;
  truckNumber: string;
  displayName: string | null;
  makeModel?: string | null;
  vehicleKind?: string;
  odometerKm?: number | null;
  defaultProblemResponsibleUserId?: string | null;
  defaultProblemResponsibleName?: string | null;
  assignedTrailerId?: string | null;
  driverId?: string | null;
};

export type StaffOpt = { id: string; fullName: string; role: string };

export type Prefill = {
  vehicleId?: string;
  trailerId?: string;
  driverId?: string;
  tripId?: string;
  source?: string;
  sourceInspectionId?: string;
  sourceReminderId?: string;
  title?: string;
  description?: string;
  odometerKm?: string;
  discoveredByName?: string;
  category?: string;
  priority?: string;
};

function vehicleLabel(v: ProblemVehicle) {
  const name = v.displayName || v.makeModel;
  return name ? `${name} · ${maskPlateRu(v.truckNumber)}` : maskPlateRu(v.truckNumber);
}

const empty = {
  vehicleId: "",
  trailerId: "",
  driverId: "",
  tripId: "",
  category: "brakes",
  priority: "medium",
  title: "",
  description: "",
  discoveredAt: "",
  discoveredByName: "",
  odometerKm: "",
  dueDate: "",
  responsibleUserId: "",
  executorType: "",
  executorName: "",
  source: "manual",
  sourceInspectionId: "",
  sourceReminderId: "",
  operationBan: false,
  operationPermission: "allowed",
  repairClass: "standard",
  comment: "",
};

export function FleetProblemForm({
  open,
  onClose,
  onCreated,
  vehicles,
  drivers,
  staff,
  trips,
  prefill,
  currentUserName,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: string) => void;
  vehicles: ProblemVehicle[];
  drivers: { id: string; fullName: string }[];
  staff: StaffOpt[];
  trips: Array<{
    id: string;
    startCity: string;
    endCity: string;
    assignedVehicleId: string | null;
    assignedDriverId: string | null;
  }>;
  prefill?: Prefill | null;
  currentUserName?: string;
}) {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [files, setFiles] = useState<DropFile[]>([]);
  const [missingResponsible, setMissingResponsible] = useState(false);

  const trucks = useMemo(() => vehicles.filter((v) => v.vehicleKind !== "trailer"), [vehicles]);
  const trailers = useMemo(() => vehicles.filter((v) => v.vehicleKind === "trailer"), [vehicles]);

  useEffect(() => {
    if (!open) return;
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    const next = { ...empty, discoveredAt: local, discoveredByName: currentUserName || "", source: prefill?.source || "manual" };
    if (prefill) {
      if (prefill.vehicleId) next.vehicleId = prefill.vehicleId;
      if (prefill.trailerId) next.trailerId = prefill.trailerId;
      if (prefill.driverId) next.driverId = prefill.driverId;
      if (prefill.tripId) next.tripId = prefill.tripId;
      if (prefill.title) next.title = prefill.title;
      if (prefill.description) next.description = prefill.description;
      if (prefill.odometerKm) next.odometerKm = prefill.odometerKm;
      if (prefill.discoveredByName) next.discoveredByName = prefill.discoveredByName;
      if (prefill.category) next.category = prefill.category;
      if (prefill.priority) next.priority = prefill.priority;
      if (prefill.sourceInspectionId) next.sourceInspectionId = prefill.sourceInspectionId;
      if (prefill.sourceReminderId) next.sourceReminderId = prefill.sourceReminderId;
    }
    const v = trucks.find((t) => t.id === next.vehicleId);
    if (v) applyVehicle(next, v);
    setForm(next);
    setFiles([]);
    setError("");
    setMissingResponsible(false);
  }, [open, prefill, currentUserName, trucks]);

  function applyVehicle(base: typeof empty, v: ProblemVehicle) {
    if (!base.trailerId && v.assignedTrailerId) base.trailerId = v.assignedTrailerId;
    if (!base.driverId && v.driverId) base.driverId = v.driverId;
    if (!base.odometerKm && v.odometerKm != null) base.odometerKm = String(Math.round(v.odometerKm));
    if (v.defaultProblemResponsibleUserId) base.responsibleUserId = v.defaultProblemResponsibleUserId;
    return base;
  }

  function update<K extends keyof typeof empty>(key: K, value: (typeof empty)[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === "vehicleId") {
        const v = trucks.find((t) => t.id === value);
        if (v) applyVehicle(next, v);
      }
      if (key === "tripId") {
        const t = trips.find((x) => x.id === value);
        if (t) {
          if (t.assignedVehicleId) next.vehicleId = t.assignedVehicleId;
          if (t.assignedDriverId) next.driverId = t.assignedDriverId;
          const v = trucks.find((x) => x.id === t.assignedVehicleId);
          if (v) applyVehicle(next, v);
        }
      }
      if (key === "priority") {
        if (value === "critical") {
          next.operationBan = true;
          next.operationPermission = "banned";
        }
      }
      if (key === "operationPermission") {
        next.operationBan = value === "banned";
      }
      if (key === "operationBan") {
        next.operationPermission = value ? "banned" : next.operationPermission === "banned" ? "allowed" : next.operationPermission;
      }
      return next;
    });
  }

  const knownFromOtherModule = Boolean(prefill?.source && prefill.source !== "manual");

  async function submit() {
    if (!form.title.trim()) {
      setError("Укажите название проблемы");
      return;
    }
    if (!form.vehicleId) {
      setError("Выберите ТС");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/fleet-problems", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        operationBan: form.operationPermission === "banned" || form.operationBan,
        operationPermission: form.operationPermission,
        discoveredAt: form.discoveredAt || null,
        dueDate: form.dueDate || null,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setSaving(false);
      setError(json.error || "Не удалось сохранить");
      return;
    }
    setMissingResponsible(Boolean(json.missingResponsible));
    const id = json.problem?.id as string;
    const ordered = [...files].sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)));
    for (const drop of ordered) {
      if (!drop.file) continue;
      const fd = new FormData();
      fd.append("file", drop.file);
      await fetch(`/api/fleet-problems/${id}/files`, { method: "POST", body: fd });
    }
    setSaving(false);
    onCreated(id);
  }

  return (
    <ResizableModal
      open={open}
      onClose={onClose}
      title="Добавить проблему"
      subtitle={knownFromOtherModule ? "Известные данные подставлены из связанного модуля" : "Неисправность, замечание или техническая проблема ТС"}
      storageKey="fleet-problem-create"
      defaultWidthRatio={0.58}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? "Сохранение…" : "Создать проблему"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {knownFromOtherModule && (
          <div className="rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-sm text-foreground">
            Источник: {FLEET_PROBLEM_SOURCES.find((s) => s.value === form.source)?.label}. Повторно запрашиваются только недостающие поля.
          </div>
        )}
        {form.source === "telematics" && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            Рекомендация телематики сама по себе не блокирует ТС. Запрет эксплуатации включается только отдельным подтверждённым правилом.
          </div>
        )}
        {missingResponsible && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            Проблема в очереди без ответственного. Назначьте сотрудника, иначе она может зависнуть.
          </div>
        )}
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="ТС *"
            options={[{ value: "", label: "Выберите ТС" }, ...trucks.map((v) => ({ value: v.id, label: vehicleLabel(v) }))]}
            value={form.vehicleId}
            onChange={(e) => update("vehicleId", e.target.value)}
          />
          <Select
            label="Прицеп"
            options={[{ value: "", label: "Не указан" }, ...trailers.map((v) => ({ value: v.id, label: vehicleLabel(v) }))]}
            value={form.trailerId}
            onChange={(e) => update("trailerId", e.target.value)}
          />
          <Select
            label="Категория *"
            options={FLEET_PROBLEM_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            value={form.category}
            onChange={(e) => update("category", e.target.value)}
          />
          <Select
            label="Приоритет *"
            options={FLEET_PROBLEM_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
            value={form.priority}
            onChange={(e) => update("priority", e.target.value)}
          />
          <div className="sm:col-span-2">
            <Input label="Название проблемы *" value={form.title} onChange={(e) => update("title", e.target.value)} placeholder="Например: Тормозная система — критическая" />
          </div>
          <div className="sm:col-span-2">
            <Textarea label="Описание" value={form.description} onChange={(e) => update("description", e.target.value)} placeholder="Что произошло, симптомы, условия" />
          </div>
          <DateInput label="Дата и время обнаружения" type="datetime-local" value={form.discoveredAt} onChange={(e) => update("discoveredAt", e.target.value)} />
          <Input label="Кто обнаружил" value={form.discoveredByName} onChange={(e) => update("discoveredByName", e.target.value)} />
          <Input label="Пробег на момент обнаружения, км" type="number" value={form.odometerKm} onChange={(e) => update("odometerKm", e.target.value)} />
          <DateInput label="Срок устранения" value={form.dueDate} onChange={(e) => update("dueDate", e.target.value)} />
          <Select
            label="Класс ремонта"
            options={FLEET_REPAIR_CLASSES.map((c) => ({ value: c.value, label: c.label }))}
            value={form.repairClass}
            onChange={(e) => update("repairClass", e.target.value)}
          />
          <Select
            label="Ответственный"
            options={[{ value: "", label: "Назначить автоматически" }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]}
            value={form.responsibleUserId}
            onChange={(e) => update("responsibleUserId", e.target.value)}
          />
          <Select
            label="Водитель"
            options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
            value={form.driverId}
            onChange={(e) => update("driverId", e.target.value)}
          />
          <Select
            label="Исполнитель"
            options={[{ value: "", label: "Позже" }, ...FLEET_PROBLEM_EXECUTOR_TYPES.map((e) => ({ value: e.value, label: e.label }))]}
            value={form.executorType}
            onChange={(e) => update("executorType", e.target.value)}
          />
          <Input
            label={form.executorType === "external" ? "СТО / сервис" : "ФИО механика"}
            value={form.executorName}
            onChange={(e) => update("executorName", e.target.value)}
            placeholder={form.executorType === "external" ? "Название сервиса" : "Необязательно"}
          />
          <Select
            label="Источник"
            options={FLEET_PROBLEM_SOURCES.map((s) => ({ value: s.value, label: s.label }))}
            value={form.source}
            onChange={(e) => update("source", e.target.value)}
          />
          <Select
            label="Связанный рейс"
            options={[
              { value: "", label: "Нет" },
              ...trips.map((t) => ({ value: t.id, label: `${t.startCity} → ${t.endCity}` })),
            ]}
            value={form.tripId}
            onChange={(e) => update("tripId", e.target.value)}
          />
          <div className="sm:col-span-2 space-y-2">
            <p className="text-sm font-medium text-foreground/80">Эксплуатация</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {OPERATION_PERMISSIONS.map((p) => (
                <label
                  key={p.value}
                  className="flex cursor-pointer items-start gap-2 rounded-xl border border-border bg-surface px-3 py-2.5 text-sm"
                >
                  <input
                    type="radio"
                    name="operationPermission"
                    className="mt-0.5 accent-[#9B1F22]"
                    checked={form.operationPermission === p.value}
                    onChange={() => update("operationPermission", p.value)}
                  />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>
            <label className="flex items-start gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 accent-[#9B1F22]"
                checked={form.operationBan}
                onChange={(e) => update("operationBan", e.target.checked)}
              />
              <span>
                <span className="font-medium">Запрет эксплуатации ТС</span>
                <span className="mt-0.5 block text-muted-foreground">
                  Синхронизируется с «Запрещена». Пока запрет активен, автомобиль нельзя назначить на новый рейс.
                </span>
              </span>
            </label>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Фото / видео / документы</label>
            <FileDropzone
              files={files}
              onChange={setFiles}
              accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
              label="Перетащите фото сюда или нажмите, чтобы выбрать"
              coverHint="Нажмите на фото, чтобы сделать его первым"
            />
          </div>
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={form.comment} onChange={(e) => update("comment", e.target.value)} />
          </div>
        </div>
      </div>
    </ResizableModal>
  );
}
