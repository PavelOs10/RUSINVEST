"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  BookOpen,
  CheckCircle2,
  MoreVertical,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { Button, Input, Select, Textarea, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { Pagination, paginate } from "@/components/ui/pagination";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  CONTROL_TYPES,
  MAINTENANCE_STATUSES,
  SERVICE_TASK_CATALOG,
  catalogDefaults,
  maintenanceStatusLabel,
} from "@/lib/planned-maintenance-options";

type VehicleOpt = {
  id: string;
  truckNumber: string;
  displayName: string | null;
  make: string | null;
  model: string | null;
  makeModel: string | null;
  vehicleKind: string;
  odometerKm: number | null;
  engineHours: number | null;
  gpsEnabled: boolean;
  odometerSource: string | null;
  odometerUpdatedAt: string | null;
  label: string;
};

type StaffOpt = { id: string; fullName: string; role: string };
type CatalogOpt = {
  id: string;
  name: string;
  taskType: string;
  isSystem: boolean;
  defaultIntervalKm: number | null;
  defaultIntervalMonths: number | null;
  estimatedLaborCost: number | null;
};
type PartOpt = { id: string; name: string; article: string | null; unit: string; available: number; unitCost: number | null };
type ProblemOpt = {
  id: string;
  number: string;
  title: string;
  status: string;
  vehicleId: string | null;
  vehicle: { truckNumber: string; displayName: string | null } | null;
};
type TemplateOpt = {
  id: string;
  name: string;
  make: string | null;
  model: string | null;
  tasks: Array<{ id: string; taskName: string; taskType: string }>;
};
type Material = {
  id: string;
  sparePartId: string;
  name: string;
  article: string | null;
  unit: string;
  quantityRequired: number;
  available: number;
  stock: "ok" | "low" | "out";
  lineCost: number | null;
};
type Reminder = {
  id: string;
  vehicleId: string;
  taskName: string;
  taskType: string;
  enabled: boolean;
  intervalKm: number | null;
  intervalEngineHours: number | null;
  intervalMonths: number | null;
  remindBeforeKm: number | null;
  remindBeforeHours: number | null;
  remindBeforeDays: number | null;
  emailNotify: boolean;
  notifyUserName: string | null;
  responsibleUserId: string | null;
  responsibleName: string | null;
  lastDoneAt: string | null;
  lastDoneOdometer: number | null;
  lastDoneEngineHours: number | null;
  nextDueAt: string | null;
  nextDueOdometer: number | null;
  nextDueEngineHours: number | null;
  estimatedLaborCost: number | null;
  estimatedPartsCost: number | null;
  plannedCost: number | null;
  vehicle: VehicleOpt;
  template: { id: string; name: string; make: string | null; model: string | null } | null;
  status: "ok" | "soon" | "due" | "overdue" | "paused";
  remainingText: string;
  forecastText: string | null;
  intervalLabel: string;
  nextServiceLabel: string;
  lastServiceLabel: string;
  notifyLabel: string;
  odometerSourceLabel: string;
  odometerUpdatedAt: string | null;
  materials: Material[];
  openProblems: Array<{ id: string; number: string; title: string; status: string }>;
};

type Summary = {
  overdue: number;
  soon: number;
  ok: number;
  plannedCost30d: number;
  upcomingCount30d: number;
  missingParts30d: number;
};

const emptyForm = {
  vehicleIds: [] as string[],
  catalogTaskId: "",
  taskName: "",
  taskType: "engine_oil",
  customTask: false,
  intervalKm: "20000",
  intervalEngineHours: "",
  intervalMonths: "12",
  remindBeforeKm: "2000",
  remindBeforeHours: "",
  remindBeforeDays: "14",
  lastDoneAt: "",
  lastDoneOdometer: "",
  lastDoneEngineHours: "",
  responsibleUserId: "",
  responsibleName: "",
  emailNotify: false,
  notifyUserName: "",
  estimatedLaborCost: "4500",
  materials: [] as Array<{ sparePartId: string; quantityRequired: string }>,
};

const emptyComplete = {
  performedAt: "",
  odometerKm: "",
  engineHours: "",
  works: "",
  executorName: "",
  laborCost: "",
  partsCost: "",
  comment: "",
  resolveProblemIds: [] as string[],
  usedParts: [] as Array<{ sparePartId: string; quantity: string }>,
};

const STATUS_CLASS: Record<Reminder["status"], string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  soon: "bg-amber-50 text-amber-800 border-amber-200",
  due: "bg-orange-50 text-orange-800 border-orange-200",
  overdue: "bg-red-50 text-red-700 border-red-200",
  paused: "bg-slate-100 text-slate-600 border-slate-200",
};

function plate(v: { truckNumber: string }) {
  return maskPlateRu(v.truckNumber);
}

function currentOdometer(r: Reminder) {
  const km = r.vehicle.odometerKm;
  const hours = r.vehicle.engineHours;
  const parts: string[] = [];
  if (km != null) parts.push(`${Math.round(km).toLocaleString("ru-RU")} км`);
  if (hours != null) parts.push(`${hours.toLocaleString("ru-RU")} м/ч`);
  return parts.join(" · ") || "—";
}

function stockDot(stock: Material["stock"]) {
  return stock === "ok" ? "bg-emerald-500" : stock === "low" ? "bg-orange-400" : "bg-red-500";
}

function stockLabel(stock: Material["stock"]) {
  return stock === "ok" ? "Есть" : stock === "low" ? "Недостаточно" : "Нет в наличии";
}

export function PlannedMaintenancePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<Reminder[] | null>(null);
  const [summary, setSummary] = useState<Summary>({ overdue: 0, soon: 0, ok: 0, plannedCost30d: 0, upcomingCount30d: 0, missingParts30d: 0 });
  const [vehicles, setVehicles] = useState<VehicleOpt[]>([]);
  const [staff, setStaff] = useState<StaffOpt[]>([]);
  const [catalog, setCatalog] = useState<CatalogOpt[]>([]);
  const [parts, setParts] = useState<PartOpt[]>([]);
  const [problems, setProblems] = useState<ProblemOpt[]>([]);
  const [templates, setTemplates] = useState<TemplateOpt[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [q, setQ] = useState("");
  const [status, setStatus] = useState(searchParams.get("status") || "");
  const [taskType, setTaskType] = useState("");
  const [responsible, setResponsible] = useState("");
  const [control, setControl] = useState("");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("id"));
  const [menuId, setMenuId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(searchParams.get("create") === "1");
  const [form, setForm] = useState(emptyForm);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeForm, setCompleteForm] = useState(emptyComplete);
  const [completeFiles, setCompleteFiles] = useState<File[]>([]);
  const [saveAsTemplate, setSaveAsTemplate] = useState(false);
  const [templateName, setTemplateName] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/service-reminders");
    const json = await res.json();
    if (!res.ok) {
      setItems([]);
      setError(json.error || "Не удалось загрузить");
      return;
    }
    setItems(json.reminders || []);
    setSummary(json.summary || { overdue: 0, soon: 0, ok: 0, plannedCost30d: 0, upcomingCount30d: 0, missingParts30d: 0 });
    setVehicles(json.vehicles || []);
    setStaff(json.staff || []);
    setCatalog(json.catalog || []);
    setParts(json.parts || []);
    setProblems(json.openProblems || []);
    setTemplates(json.templates || []);
    setError("");
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = useMemo(() => {
    return (items || []).filter((r) => {
      if (vehicleId && r.vehicleId !== vehicleId) return false;
      if (status && r.status !== status) return false;
      if (taskType && r.taskType !== taskType) return false;
      if (responsible && r.responsibleUserId !== responsible && r.responsibleName !== responsible) return false;
      if (control) {
        const has =
          (control === "km" && (r.intervalKm || r.nextDueOdometer != null)) ||
          (control === "hours" && (r.intervalEngineHours || r.nextDueEngineHours != null)) ||
          (control === "time" && (r.intervalMonths || r.nextDueAt));
        if (!has) return false;
      }
      if (q.trim()) {
        const hay = `${r.taskName} ${r.vehicle.truckNumber} ${r.vehicle.displayName || ""} ${r.vehicle.label}`.toLowerCase();
        if (!hay.includes(q.trim().toLowerCase())) return false;
      }
      return true;
    });
  }, [items, q, status, taskType, responsible, control, vehicleId]);

  useEffect(() => {
    setPage(1);
  }, [q, status, taskType, responsible, control]);

  const { slice, totalPages, safePage } = paginate(filtered, page, pageSize);
  const selected = (items || []).find((r) => r.id === selectedId) || null;

  function openAdd() {
    setForm({
      ...emptyForm,
      lastDoneAt: new Date().toISOString().slice(0, 10),
    });
    setSaveAsTemplate(false);
    setTemplateName("");
    setAddOpen(true);
  }

  async function applyTemplateToSelected(templateId: string, applyToExisting = false) {
    setSaving(true);
    setError("");
    const res = await fetch("/api/service-reminders/templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "apply",
        templateId,
        vehicleIds: form.vehicleIds,
        applyToExisting,
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось применить шаблон");
      return false;
    }
    if (!applyToExisting && json.skipped > 0) {
      const ok = window.confirm(
        `На части ТС правила уже есть (${json.skipped}). Обновить периодичность существующих правил? История выполненных ТО не изменится.`
      );
      if (ok) return applyTemplateToSelected(templateId, true);
    }
    setAddOpen(false);
    await load();
    return true;
  }

  function applyCatalog(id: string) {
    const task = catalog.find((c) => c.id === id);
    const def = catalogDefaults(task?.taskType || "other");
    setForm((f) => ({
      ...f,
      catalogTaskId: id,
      taskName: task?.name || def.label,
      taskType: task?.taskType || def.value,
      customTask: false,
      intervalKm: String(task?.defaultIntervalKm || def.intervalKm),
      intervalMonths: String(task?.defaultIntervalMonths || def.intervalMonths),
      estimatedLaborCost: String(task?.estimatedLaborCost || def.labor),
    }));
  }

  async function submitRule() {
    if (!form.vehicleIds.length || !form.taskName) {
      setError("Выберите ТС и сервисную задачу");
      return;
    }
    setSaving(true);
    setError("");
    if (form.customTask && form.taskName) {
      await fetch("/api/service-reminders/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.taskName, taskType: "custom" }),
      }).catch(() => undefined);
    }
    const res = await fetch("/api/service-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        vehicleId: form.vehicleIds[0],
        vehicleIds: form.vehicleIds,
        materials: form.materials.filter((m) => m.sparePartId && m.quantityRequired),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось сохранить правило");
      return;
    }
    setAddOpen(false);
    if (saveAsTemplate && form.taskName) {
      const v = vehicles.find((x) => x.id === form.vehicleIds[0]);
      await fetch("/api/service-reminders/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: templateName.trim() || `Регламент ${v?.displayName || v?.makeModel || "ТС"}`,
          make: v?.make || null,
          model: v?.model || v?.displayName || null,
          tasks: [
            {
              taskName: form.taskName,
              taskType: form.taskType,
              catalogTaskId: form.catalogTaskId || null,
              intervalKm: form.intervalKm,
              intervalEngineHours: form.intervalEngineHours,
              intervalMonths: form.intervalMonths,
              remindBeforeKm: form.remindBeforeKm,
              remindBeforeHours: form.remindBeforeHours,
              remindBeforeDays: form.remindBeforeDays,
              estimatedLaborCost: form.estimatedLaborCost,
            },
          ],
        }),
      }).catch(() => undefined);
    }
    await load();
    if (json.reminder?.id) setSelectedId(json.reminder.id);
  }

  async function submitComplete() {
    if (!selected) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/service-reminders/${selected.id}/complete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        performedAt: completeForm.performedAt,
        odometerKm: completeForm.odometerKm,
        engineHours: completeForm.engineHours,
        works: completeForm.works || selected.taskName,
        executorName: completeForm.executorName,
        laborCost: completeForm.laborCost,
        partsCost: completeForm.partsCost,
        comment: completeForm.comment,
        resolveProblemIds: completeForm.resolveProblemIds,
        usedParts: completeForm.usedParts
          .filter((p) => p.sparePartId && Number(p.quantity) > 0)
          .map((p) => ({ sparePartId: p.sparePartId, quantity: Number(p.quantity) })),
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setSaving(false);
      setError(json.error || "Не удалось зафиксировать ТО");
      return;
    }
    if (json.completionId && completeFiles.length) {
      for (const file of completeFiles) {
        const fd = new FormData();
        fd.append("file", file);
        await fetch(`/api/service-reminders/completions/${json.completionId}/files`, { method: "POST", body: fd });
      }
    }
    setSaving(false);
    setCompleteOpen(false);
    setCompleteFiles([]);
    await load();
  }

  async function patchReminder(id: string, body: Record<string, unknown>) {
    const res = await fetch(`/api/service-reminders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) load();
  }

  async function removeReminder(id: string) {
    if (!confirm("Удалить правило обслуживания? История выполненных ТО сохранится в сервисной книжке.")) return;
    await fetch(`/api/service-reminders/${id}`, { method: "DELETE" });
    if (selectedId === id) setSelectedId(null);
    load();
  }

  function startComplete(r: Reminder) {
    setSelectedId(r.id);
    setCompleteForm({
      ...emptyComplete,
      performedAt: new Date().toISOString().slice(0, 16),
      odometerKm: r.vehicle.odometerKm != null ? String(Math.round(r.vehicle.odometerKm)) : "",
      engineHours: r.vehicle.engineHours != null ? String(r.vehicle.engineHours) : "",
      works: r.taskName,
      laborCost: r.estimatedLaborCost != null ? String(r.estimatedLaborCost) : "",
      partsCost: r.estimatedPartsCost != null ? String(r.estimatedPartsCost) : "",
      resolveProblemIds: r.openProblems.map((p) => p.id),
      usedParts:
        r.materials.length > 0
          ? r.materials.map((m) => ({ sparePartId: m.sparePartId, quantity: String(m.quantityRequired) }))
          : [],
    });
    setCompleteOpen(true);
  }

  const selectedMake = vehicles.find((v) => form.vehicleIds[0] === v.id);
  const sameModel = selectedMake
    ? vehicles.filter((v) => {
        const key = `${v.make || ""}|${v.model || v.makeModel || v.displayName || ""}`;
        const sel = `${selectedMake.make || ""}|${selectedMake.model || selectedMake.makeModel || selectedMake.displayName || ""}`;
        return v.vehicleKind !== "trailer" && key === sel && key !== "|";
      })
    : [];

  const from = filtered.length ? (safePage - 1) * pageSize + 1 : 0;
  const to = Math.min(filtered.length, safePage * pageSize);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Плановое обслуживание</h1>
          <p className="mt-1 text-sm text-muted-foreground">Планирование ТО по пробегу, дате и моточасам</p>
        </div>
        <Button onClick={openAdd}>
          <Plus size={16} /> Добавить правило
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi tone="red" icon={<AlertTriangle size={18} />} label="Просрочено" value={summary.overdue} onClick={() => setStatus("overdue")} />
        <Kpi tone="amber" icon={<Bell size={18} />} label="Скоро ТО" value={summary.soon} onClick={() => setStatus("soon")} />
        <Kpi tone="green" icon={<CheckCircle2 size={18} />} label="В норме" value={summary.ok} onClick={() => setStatus("ok")} />
        <Kpi
          tone="brand"
          icon={<Wallet size={18} />}
          label="Плановые расходы на ближайшие 30 дней"
          value={formatCurrency(summary.plannedCost30d)}
          hint={
            summary.upcomingCount30d
              ? `${summary.upcomingCount30d} ТО за 30 дней${summary.missingParts30d ? ` · не хватает ${summary.missingParts30d} поз.` : ""}`
              : "на ближайшие 30 дней"
          }
        />
      </div>

      <div className={cn("grid items-start gap-4", selected ? "xl:grid-cols-[minmax(0,1fr)_360px]" : "")}>
        <div className="space-y-3">
          <Card className="!p-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="relative min-w-[240px] flex-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Поиск по ТС, госномеру или сервисной задаче"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select
                options={[{ value: "", label: "Статус" }, ...MAINTENANCE_STATUSES.map((s) => ({ value: s.value, label: s.label }))]}
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-[170px]"
              />
              <Select
                options={[{ value: "", label: "Тип обслуживания" }, ...SERVICE_TASK_CATALOG.map((s) => ({ value: s.value, label: s.label }))]}
                value={taskType}
                onChange={(e) => setTaskType(e.target.value)}
                className="w-[200px]"
              />
              <Select
                options={[
                  { value: "", label: "Ответственный" },
                  ...staff.map((s) => ({ value: s.id, label: s.fullName })),
                ]}
                value={responsible}
                onChange={(e) => setResponsible(e.target.value)}
                className="w-[180px]"
              />
              <Select
                options={[{ value: "", label: "Тип контроля" }, ...CONTROL_TYPES.map((s) => ({ value: s.value, label: s.label }))]}
                value={control}
                onChange={(e) => setControl(e.target.value)}
                className="w-[160px]"
              />
              <button
                type="button"
                className="mb-0.5 rounded-xl border border-border p-2.5 text-muted-foreground hover:bg-surface-hover"
                title="Сбросить фильтры"
                onClick={() => {
                  setQ("");
                  setStatus("");
                  setTaskType("");
                  setResponsible("");
                  setControl("");
                }}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
          </Card>

          {items === null ? (
            <LoadingSpinner />
          ) : filtered.length === 0 ? (
            <Card>
              <EmptyState
                title="Нет правил обслуживания"
                description="Добавьте регламент по ТС — система сама напомнит по пробегу, моточасам или дате"
                icon={<Wrench className="h-10 w-10 text-brand/50" />}
                action={
                  <Button onClick={openAdd}>
                    <Plus size={16} /> Добавить правило
                  </Button>
                }
              />
            </Card>
          ) : (
            <Card noPadding>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[1280px] text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2.5">ТС</th>
                      <th className="px-3 py-2.5">Сервисная задача</th>
                      <th className="px-3 py-2.5">Текущий пробег</th>
                      <th className="px-3 py-2.5">Периодичность</th>
                      <th className="px-3 py-2.5">Следующее обслуживание</th>
                      <th className="px-3 py-2.5">Осталось</th>
                      <th className="px-3 py-2.5">Статус</th>
                      <th className="px-3 py-2.5">Ответственный</th>
                      <th className="px-3 py-2.5">Последнее обслуживание</th>
                      <th className="px-3 py-2.5 w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {slice.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedId(r.id)}
                        className={cn(
                          "cursor-pointer border-b border-border/60 hover:bg-brand/[0.03]",
                          selectedId === r.id && "bg-brand/[0.06]",
                          r.status === "overdue" && "bg-red-50/40"
                        )}
                      >
                        <td className="px-3 py-3">
                          <div className="font-medium">{r.vehicle.displayName || r.vehicle.makeModel || "ТС"}</div>
                          <div className="text-xs text-muted-foreground">{plate(r.vehicle)}</div>
                        </td>
                        <td className="px-3 py-3 font-medium">{r.taskName}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{currentOdometer(r)}</td>
                        <td className="px-3 py-3 text-muted-foreground">{r.intervalLabel}</td>
                        <td className="px-3 py-3 whitespace-nowrap">{r.nextServiceLabel}</td>
                        <td className="px-3 py-3">
                          <div className={cn("text-sm", r.status === "overdue" && "font-semibold text-red-600")}>
                            {r.remainingText}
                            {r.forecastText && r.status !== "overdue" && r.status !== "paused" ? ` · ${r.forecastText}` : ""}
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span className={cn("inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium", STATUS_CLASS[r.status])}>
                            {maintenanceStatusLabel(r.status)}
                          </span>
                        </td>
                        <td className="px-3 py-3">{r.responsibleName || "—"}</td>
                        <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">{r.lastServiceLabel}</td>
                        <td className="relative px-2 py-3" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            className="rounded-lg p-1.5 hover:bg-surface-hover"
                            onClick={() => setMenuId(menuId === r.id ? null : r.id)}
                          >
                            <MoreVertical size={16} />
                          </button>
                          {menuId === r.id && (
                            <div className="absolute right-2 z-20 mt-1 w-52 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                              <MenuItem onClick={() => { setMenuId(null); startComplete(r); }}>Выполнить обслуживание</MenuItem>
                              <MenuItem href={`/carrier/fleet/service-book?vehicleId=${r.vehicleId}`} onClick={() => setMenuId(null)}>
                                Открыть сервисную книжку
                              </MenuItem>
                              <MenuItem
                                href={`/carrier/fleet/maintenance?create=1&source=planned_maintenance&reminderId=${r.id}&vehicleId=${r.vehicleId}&title=${encodeURIComponent(r.taskName)}&odometerKm=${r.vehicle.odometerKm ?? ""}`}
                                onClick={() => setMenuId(null)}
                              >
                                Создать проблему
                              </MenuItem>
                              <MenuItem
                                onClick={() => {
                                  setMenuId(null);
                                  patchReminder(r.id, { enabled: !r.enabled });
                                }}
                              >
                                {r.enabled ? "Приостановить" : "Возобновить"}
                              </MenuItem>
                              <MenuItem danger onClick={() => { setMenuId(null); removeReminder(r.id); }}>
                                Удалить правило
                              </MenuItem>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <p className="text-xs text-muted-foreground">
                  Показано {from}–{to} из {filtered.length}
                </p>
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    Строк на странице
                    <select
                      className="rounded-lg border border-border bg-surface px-2 py-1 text-sm"
                      value={pageSize}
                      onChange={(e) => setPageSize(Number(e.target.value))}
                    >
                      {[10, 20, 50].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={filtered.length} />
                </div>
              </div>
            </Card>
          )}
        </div>

        {selected && (
          <aside className="space-y-3 xl:sticky xl:top-4">
            <Card className="!p-0 overflow-hidden">
              <div className="flex items-start justify-between gap-2 border-b border-border px-4 py-3">
                <div>
                  <div className="text-sm font-semibold">
                    {selected.vehicle.displayName || selected.vehicle.makeModel || "ТС"} · {plate(selected.vehicle)}
                  </div>
                  <div className="mt-0.5 text-sm font-medium text-brand">{selected.taskName}</div>
                </div>
                <button type="button" className="rounded-lg p-1 text-muted-foreground hover:bg-surface-hover" onClick={() => setSelectedId(null)}>
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-4 p-4 text-sm">
                <section>
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Источник данных</div>
                  <p>
                    {currentOdometer(selected)} · {selected.odometerSourceLabel}
                    {selected.odometerUpdatedAt ? ` · обновлено ${formatDateTime(selected.odometerUpdatedAt)}` : ""}
                  </p>
                </section>
                <section>
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Срок и прогноз</div>
                  <p className="font-medium">{selected.nextServiceLabel}</p>
                  <p className="text-muted-foreground">
                    {selected.remainingText}
                    {selected.forecastText ? ` · ${selected.forecastText}` : ""}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">Периодичность: {selected.intervalLabel}</p>
                  {selected.responsibleName && <p className="text-xs text-muted-foreground">Ответственный: {selected.responsibleName}</p>}
                </section>
                <section>
                  <div className="mb-2 text-[11px] uppercase tracking-wide text-muted-foreground">Материалы и склад</div>
                  {selected.materials.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Расходники не указаны</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {selected.materials.map((m) => (
                        <li key={m.id} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <span className={cn("h-2 w-2 rounded-full", stockDot(m.stock))} />
                            {m.name}
                            <span className="text-xs text-muted-foreground">× {m.quantityRequired}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">{stockLabel(m.stock)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {selected.materials.length > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-2"
                      onClick={() => patchReminder(selected.id, { action: "reserve" })}
                    >
                      Зарезервировать на складе
                    </Button>
                  )}
                </section>
                <section className="space-y-2">
                  <div className="text-[11px] uppercase tracking-wide text-muted-foreground">Связанные действия</div>
                  <Button className="w-full" onClick={() => startComplete(selected)}>
                    Выполнить обслуживание
                  </Button>
                  <Link
                    href={`/carrier/fleet/service-book?vehicleId=${selected.vehicleId}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-brand/30 px-4 py-2.5 text-sm font-medium text-brand hover:bg-brand/5"
                  >
                    Открыть сервисную книжку
                  </Link>
                  <Link
                    href={`/carrier/fleet/maintenance?create=1&source=planned_maintenance&reminderId=${selected.id}&vehicleId=${selected.vehicleId}&title=${encodeURIComponent(selected.taskName)}&odometerKm=${selected.vehicle.odometerKm ?? ""}&description=${encodeURIComponent(`Обнаружено при плановом обслуживании «${selected.taskName}»`)}`}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border-2 border-brand/30 px-4 py-2.5 text-sm font-medium text-brand hover:bg-brand/5"
                  >
                    Создать проблему
                  </Link>
                </section>
                <section>
                  <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">Уведомления</div>
                  <p className="text-xs text-muted-foreground">
                    {selected.notifyLabel}
                    {selected.emailNotify ? " · e-mail включён" : " · внутри РУСИНВЕСТ"}
                  </p>
                </section>
              </div>
              {selected.template && (
                <div className="border-t border-border px-4 py-2 text-xs text-muted-foreground">Регламент: {selected.template.name}</div>
              )}
            </Card>
          </aside>
        )}
      </div>

      <Card className="!py-3">
        <div className="flex flex-wrap items-center justify-center gap-3 text-[11px] text-muted-foreground sm:gap-5">
          <Flow icon={<Bell size={14} />} label="Напоминание" href="/carrier/fleet/service-reminders" />
          <span className="hidden text-border sm:inline">—</span>
          <Flow icon={<Wrench size={14} />} label="Выполнить ТО" onClick={() => selected && startComplete(selected)} />
          <span className="hidden text-border sm:inline">—</span>
          <Flow icon={<Package size={14} />} label="Списание запчастей" href="/carrier/fleet/warehouse" />
          <span className="hidden text-border sm:inline">—</span>
          <Flow icon={<BookOpen size={14} />} label="Сервисная книжка" href="/carrier/fleet/service-book" />
          <span className="hidden text-border sm:inline">—</span>
          <Flow icon={<Wallet size={14} />} label="Расходы ТС" href="/carrier/fleet/analytics" />
        </div>
      </Card>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <ResizableModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Новое правило обслуживания"
        subtitle="Сначала ТС или группа, затем сервисная задача и периодичность"
        storageKey="planned-maintenance-rule"
        defaultWidthRatio={0.62}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submitRule} disabled={saving}>
              Сохранить правило
            </Button>
          </>
        }
      >
        <div className="space-y-5">
          <Select
            label="ТС *"
            options={[
              { value: "", label: "Выберите автомобиль" },
              ...vehicles
                .filter((v) => v.vehicleKind !== "trailer")
                .map((v) => ({ value: v.id, label: `${v.label} · ${v.odometerKm != null ? `${Math.round(v.odometerKm).toLocaleString("ru-RU")} км` : "нет пробега"}` })),
            ]}
            value={form.vehicleIds[0] || ""}
            onChange={(e) => {
              const v = vehicles.find((x) => x.id === e.target.value);
              setForm({
                ...form,
                vehicleIds: e.target.value ? [e.target.value] : [],
                lastDoneOdometer: v?.odometerKm != null ? String(Math.round(v.odometerKm)) : form.lastDoneOdometer,
                lastDoneEngineHours: v?.engineHours != null ? String(v.engineHours) : form.lastDoneEngineHours,
              });
            }}
          />
          {sameModel.length > 1 && (
            <div className="rounded-xl border border-border bg-surface-hover/40 p-3">
              <p className="mb-2 text-xs font-medium">Применить тот же регламент к одинаковым ТС</p>
              <div className="flex flex-wrap gap-2">
                {sameModel.map((v) => {
                  const on = form.vehicleIds.includes(v.id);
                  return (
                    <label key={v.id} className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() =>
                          setForm({
                            ...form,
                            vehicleIds: on ? form.vehicleIds.filter((id) => id !== v.id) : [...form.vehicleIds, v.id],
                          })
                        }
                      />
                      {plate(v)}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {(() => {
            const v = vehicles.find((x) => x.id === form.vehicleIds[0]);
            const offered = templates.filter((t) => {
              if (!v) return false;
              const makeHit = t.make && v.make && t.make.toLowerCase() === v.make.toLowerCase();
              const modelHit =
                t.model &&
                [v.model, v.displayName, v.makeModel].filter(Boolean).some((m) => String(m).toLowerCase().includes(t.model!.toLowerCase()));
              return Boolean(makeHit || modelHit);
            });
            if (!offered.length) return null;
            return (
              <div className="rounded-xl border border-brand/30 bg-brand/5 p-3 text-sm">
                <p className="mb-2 font-medium">Для этой модели есть регламент — применить сразу к выбранным ТС?</p>
                <div className="flex flex-wrap gap-2">
                  {offered.map((t) => (
                    <Button
                      key={t.id}
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => applyTemplateToSelected(t.id)}
                    >
                      {t.name}
                    </Button>
                  ))}
                </div>
              </div>
            );
          })()}

          {templates.length > 0 && form.vehicleIds.length > 0 && (
            <div className="flex flex-wrap items-end gap-2">
              <Select
                label="Или шаблон регламента"
                options={[{ value: "", label: "Не применять шаблон" }, ...templates.map((t) => ({ value: t.id, label: t.name }))]}
                onChange={async (e) => {
                  if (!e.target.value) return;
                  await applyTemplateToSelected(e.target.value);
                }}
              />
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Сервисная задача *"
              options={[
                { value: "", label: "Из справочника" },
                ...catalog.map((c) => ({ value: c.id, label: c.name })),
                { value: "__custom", label: "+ Создать свою задачу" },
              ]}
              value={form.customTask ? "__custom" : form.catalogTaskId}
              onChange={(e) => {
                if (e.target.value === "__custom") setForm({ ...form, customTask: true, catalogTaskId: "", taskType: "custom", taskName: "" });
                else applyCatalog(e.target.value);
              }}
            />
            {(form.customTask || !form.catalogTaskId) && (
              <Input label="Название своей задачи *" value={form.taskName} onChange={(e) => setForm({ ...form, taskName: e.target.value, customTask: true, taskType: "custom" })} />
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Периодичность — сработает более раннее условие</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Каждые, км" type="number" value={form.intervalKm} onChange={(e) => setForm({ ...form, intervalKm: e.target.value })} />
              <Input label="Каждые, моточасы" type="number" value={form.intervalEngineHours} onChange={(e) => setForm({ ...form, intervalEngineHours: e.target.value })} />
              <Input label="Каждые, мес." type="number" value={form.intervalMonths} onChange={(e) => setForm({ ...form, intervalMonths: e.target.value })} />
            </div>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Исходная точка — последнее обслуживание</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="Дата" type="date" value={form.lastDoneAt} onChange={(e) => setForm({ ...form, lastDoneAt: e.target.value })} />
              <Input label="Пробег, км" type="number" value={form.lastDoneOdometer} onChange={(e) => setForm({ ...form, lastDoneOdometer: e.target.value })} />
              <Input label="Моточасы" type="number" value={form.lastDoneEngineHours} onChange={(e) => setForm({ ...form, lastDoneEngineHours: e.target.value })} />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">Если история неизвестна — укажите текущие показания вручную. Следующее ТО посчитается автоматически.</p>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Предупреждать заранее</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Input label="За, км" type="number" value={form.remindBeforeKm} onChange={(e) => setForm({ ...form, remindBeforeKm: e.target.value })} />
              <Input label="За, м/ч" type="number" value={form.remindBeforeHours} onChange={(e) => setForm({ ...form, remindBeforeHours: e.target.value })} />
              <Input label="За, дней" type="number" value={form.remindBeforeDays} onChange={(e) => setForm({ ...form, remindBeforeDays: e.target.value })} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              label="Ответственный"
              options={[{ value: "", label: "Не назначен" }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]}
              value={form.responsibleUserId}
              onChange={(e) => {
                const s = staff.find((x) => x.id === e.target.value);
                setForm({ ...form, responsibleUserId: e.target.value, responsibleName: s?.fullName || "", notifyUserName: s?.fullName || form.notifyUserName });
              }}
            />
            <Input label="Ориентир. стоимость работ, ₽" type="number" value={form.estimatedLaborCost} onChange={(e) => setForm({ ...form, estimatedLaborCost: e.target.value })} />
            <label className="flex items-center gap-2 self-end text-sm">
              <input type="checkbox" checked={form.emailNotify} onChange={(e) => setForm({ ...form, emailNotify: e.target.checked })} />
              Дублировать напоминание на e-mail
            </label>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium">Необходимые материалы</p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setForm({ ...form, materials: [...form.materials, { sparePartId: "", quantityRequired: "1" }] })}
              >
                + позиция
              </Button>
            </div>
            <div className="space-y-2">
              {form.materials.map((m, i) => (
                <div key={i} className="grid grid-cols-[1fr_100px_36px] gap-2">
                  <Select
                    options={[{ value: "", label: "Запчасть" }, ...parts.map((p) => ({ value: p.id, label: `${p.name}${p.available >= 0 ? ` · ${p.available} ${p.unit}` : ""}` }))]}
                    value={m.sparePartId}
                    onChange={(e) => {
                      const next = [...form.materials];
                      next[i] = { ...next[i], sparePartId: e.target.value };
                      setForm({ ...form, materials: next });
                    }}
                  />
                  <Input
                    type="number"
                    value={m.quantityRequired}
                    onChange={(e) => {
                      const next = [...form.materials];
                      next[i] = { ...next[i], quantityRequired: e.target.value };
                      setForm({ ...form, materials: next });
                    }}
                  />
                  <button
                    type="button"
                    className="rounded-xl border border-border text-muted-foreground hover:text-red-600"
                    onClick={() => setForm({ ...form, materials: form.materials.filter((_, j) => j !== i) })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border p-3">
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={saveAsTemplate} onChange={(e) => setSaveAsTemplate(e.target.checked)} />
              Сохранить как шаблон регламента для этой модели
            </label>
            {saveAsTemplate && (
              <Input
                className="mt-2"
                label="Название шаблона"
                placeholder="Например, Регламент DAF XF"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
              />
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Изменение шаблона само по себе не переписывает уже выполненные ТО. Применение к существующим правилам — отдельным подтверждением.
            </p>
          </div>
        </div>
      </ResizableModal>

      <ResizableModal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Выполнить обслуживание"
        subtitle={selected ? `${selected.vehicle.label} · ${selected.taskName}` : ""}
        storageKey="planned-maintenance-complete"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCompleteOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submitComplete} disabled={saving}>
              Подтвердить ТО
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Input label="Дата *" type="datetime-local" value={completeForm.performedAt} onChange={(e) => setCompleteForm({ ...completeForm, performedAt: e.target.value })} />
            <Input label="Фактический пробег, км" type="number" value={completeForm.odometerKm} onChange={(e) => setCompleteForm({ ...completeForm, odometerKm: e.target.value })} />
            <Input label="Моточасы" type="number" value={completeForm.engineHours} onChange={(e) => setCompleteForm({ ...completeForm, engineHours: e.target.value })} />
          </div>
          <Textarea label="Выполненные работы *" value={completeForm.works} onChange={(e) => setCompleteForm({ ...completeForm, works: e.target.value })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Сервис / исполнитель" value={completeForm.executorName} onChange={(e) => setCompleteForm({ ...completeForm, executorName: e.target.value })} />
            <Input label="Стоимость работ, ₽" type="number" value={completeForm.laborCost} onChange={(e) => setCompleteForm({ ...completeForm, laborCost: e.target.value })} />
          </div>
          <Input
            label="Стоимость запчастей, ₽"
            type="number"
            value={completeForm.partsCost}
            onChange={(e) => setCompleteForm({ ...completeForm, partsCost: e.target.value })}
          />
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-medium">Использованные запчасти</p>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setCompleteForm({
                    ...completeForm,
                    usedParts: [...completeForm.usedParts, { sparePartId: "", quantity: "1" }],
                  })
                }
              >
                + позиция
              </Button>
            </div>
            {completeForm.usedParts.length === 0 ? (
              <p className="text-xs text-muted-foreground">Если позиции заданы в правиле, они спишутся автоматически. Здесь можно уточнить факт.</p>
            ) : (
              <div className="space-y-2">
                {completeForm.usedParts.map((p, i) => (
                  <div key={i} className="grid grid-cols-[1fr_100px_36px] gap-2">
                    <Select
                      options={[{ value: "", label: "Запчасть" }, ...parts.map((x) => ({ value: x.id, label: x.name }))]}
                      value={p.sparePartId}
                      onChange={(e) => {
                        const next = [...completeForm.usedParts];
                        next[i] = { ...next[i], sparePartId: e.target.value };
                        setCompleteForm({ ...completeForm, usedParts: next });
                      }}
                    />
                    <Input
                      type="number"
                      value={p.quantity}
                      onChange={(e) => {
                        const next = [...completeForm.usedParts];
                        next[i] = { ...next[i], quantity: e.target.value };
                        setCompleteForm({ ...completeForm, usedParts: next });
                      }}
                    />
                    <button
                      type="button"
                      className="rounded-xl border border-border text-muted-foreground hover:text-red-600"
                      onClick={() =>
                        setCompleteForm({ ...completeForm, usedParts: completeForm.usedParts.filter((_, j) => j !== i) })
                      }
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <Textarea label="Комментарий" value={completeForm.comment} onChange={(e) => setCompleteForm({ ...completeForm, comment: e.target.value })} />
          <div>
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Документы и фото</label>
            <input type="file" multiple onChange={(e) => setCompleteFiles(Array.from(e.target.files || []))} />
          </div>
          {selected && (selected.openProblems.length > 0 || problems.some((p) => p.vehicleId === selected.vehicleId)) && (
            <div>
              <p className="mb-2 text-sm font-medium">Проблема устранена в рамках обслуживания</p>
              <div className="space-y-1">
                {(selected.openProblems.length ? selected.openProblems : problems.filter((p) => p.vehicleId === selected.vehicleId)).map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={completeForm.resolveProblemIds.includes(p.id)}
                      onChange={(e) =>
                        setCompleteForm({
                          ...completeForm,
                          resolveProblemIds: e.target.checked
                            ? [...completeForm.resolveProblemIds, p.id]
                            : completeForm.resolveProblemIds.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {p.number}: {p.title}
                  </label>
                ))}
              </div>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            После подтверждения появится запись в сервисной книжке, запчасти спишутся со склада, расходы попадут на ТС, следующее ТО пересчитается.
          </p>
        </div>
      </ResizableModal>
    </div>
  );
}

function Kpi({
  tone,
  icon,
  label,
  value,
  hint,
  onClick,
}: {
  tone: "red" | "amber" | "green" | "brand";
  icon: React.ReactNode;
  label: string;
  value: string | number;
  hint?: string;
  onClick?: () => void;
}) {
  const tones = {
    red: "text-red-600 bg-red-50",
    amber: "text-orange-600 bg-orange-50",
    green: "text-emerald-600 bg-emerald-50",
    brand: "text-brand bg-brand/10",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="card-surface rounded-2xl border border-border bg-surface p-4 text-left shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className={cn("mt-1 text-2xl font-bold", tone === "red" && "text-red-600", tone === "amber" && "text-orange-600", tone === "green" && "text-emerald-600")}>
            {value}
          </p>
          {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
        </div>
        <div className={cn("rounded-xl p-2.5", tones[tone])}>{icon}</div>
      </div>
    </button>
  );
}

function MenuItem({
  children,
  onClick,
  href,
  danger,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
}) {
  const cls = cn("block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover", danger && "text-red-600");
  if (href) return <Link href={href} className={cls} onClick={onClick}>{children}</Link>;
  return (
    <button type="button" className={cls} onClick={onClick}>
      {children}
    </button>
  );
}

function Flow({ icon, label, href, onClick }: { icon: React.ReactNode; label: string; href?: string; onClick?: () => void }) {
  const inner = (
    <span className="flex flex-col items-center gap-1 text-center">
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface">{icon}</span>
      {label}
    </span>
  );
  if (href) return <Link href={href} className="hover:text-brand">{inner}</Link>;
  return (
    <button type="button" className="hover:text-brand" onClick={onClick}>
      {inner}
    </button>
  );
}
