"use client";

import { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileText,
  Package,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { Button, Input, Select, Textarea, Badge } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatDateTime, formatCurrency, cn } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  FLEET_PROBLEM_EXECUTOR_TYPES,
  FLEET_PROBLEM_PRIORITIES,
  OPERATION_PERMISSIONS,
  SLA_PAUSE_REASONS,
  dueLabel,
  getFleetProblemCategory,
  getFleetProblemPriority,
  getFleetProblemStatusLabel,
  labelFrom,
  formatMinutes,
  FLEET_PROBLEM_SOURCES,
} from "@/lib/fleet-problem-options";
import type { StaffOpt } from "@/components/features/fleet-problem-form";

export type ProblemDetail = {
  id: string;
  number: string;
  title: string;
  description: string | null;
  comment: string | null;
  category: string;
  priority: string;
  status: string;
  overdue: boolean;
  waitingReason: string | null;
  repairClass: string | null;
  operationPermission: string;
  acceptedAt: string | null;
  repairStartedAt: string | null;
  repairDeadline: string | null;
  expectedReturnAt: string | null;
  plannedRepairAt: string | null;
  cancelReason: string | null;
  reactionSlaMinutes: number | null;
  repairSlaMinutes: number | null;
  reactionSlaMet: boolean | null;
  repairSlaMet: boolean | null;
  slaPaused?: boolean;
  slaRemainingMinutes: number | null;
  timing?: { totalMinutes: number; pausedMinutes: number; activeMinutes: number; reactionMinutes: number | null };
  slaPauses?: Array<{
    id: string;
    reason: string;
    startedAt: string;
    endedAt: string | null;
    createdByName: string | null;
    comment: string | null;
  }>;
  source: string;
  discoveredAt: string;
  discoveredByName: string | null;
  odometerKm: number | null;
  dueDate: string | null;
  responsibleUserId: string | null;
  responsibleName: string | null;
  executorType: string | null;
  executorName: string | null;
  operationBan: boolean;
  repairDescription: string | null;
  repairedAt: string | null;
  repairOdometerKm: number | null;
  laborCost: number | null;
  partsCost: number | null;
  totalCost: number | null;
  resolvedAt: string | null;
  closedAt: string | null;
  vehicle: { id: string; truckNumber: string; displayName: string | null; makeModel?: string | null } | null;
  trailer: { id: string; truckNumber: string; displayName: string | null } | null;
  tire: { id: string; number: string; model: string | null; manufacturer: string | null; positionCode: string | null } | null;
  driver: { id: string; fullName: string } | null;
  trip: { id: string; startCity: string; endCity: string; status: string } | null;
  workOrder: { id: string; orderNumber: number; cost: number | null } | null;
  events: Array<{ id: string; actorName: string; action: string; message: string; createdAt: string }>;
  comments: Array<{ id: string; authorName: string; body: string; createdAt: string }>;
  files: Array<{ id: string; fileName: string; kind: string; authorName: string | null; createdAt: string }>;
  parts: Array<{
    id: string;
    quantityReserved: number;
    quantityUsed: number;
    status: string;
    warehouse?: { id: string; name: string } | null;
    sparePart: { id: string; name: string; article: string | null; unit: string; available: number; price: number | null };
  }>;
  expenses: Array<{ id: string; title: string; amount: number; category: string }>;
};

type WarehousePart = {
  id: string;
  name: string;
  article: string | null;
  unit: string;
  available: number;
  price: number | null;
  warehouse: string | null;
};

export function FleetProblemDetail({
  problem,
  staff,
  warehouseParts,
  onClose,
  onChanged,
}: {
  problem: ProblemDetail;
  staff: StaffOpt[];
  warehouseParts: WarehousePart[];
  onClose: () => void;
  onChanged: (p: ProblemDetail) => void;
}) {
  const [tab, setTab] = useState<"overview" | "repair" | "parts" | "files" | "history">("overview");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [comment, setComment] = useState("");
  const [partId, setPartId] = useState("");
  const [partQty, setPartQty] = useState("1");
  const [pauseOpen, setPauseOpen] = useState(false);
  const [pause, setPause] = useState({ reason: "waiting_parts", comment: "", expectedReturnAt: "", plannedRepairAt: "" });
  const [cancelReason, setCancelReason] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [dropFiles, setDropFiles] = useState<DropFile[]>([]);
  const [repair, setRepair] = useState({
    repairDescription: problem.repairDescription || "",
    repairedAt: problem.repairedAt ? problem.repairedAt.slice(0, 16) : "",
    repairOdometerKm: problem.repairOdometerKm != null ? String(problem.repairOdometerKm) : "",
    executorType: problem.executorType || "mechanic",
    executorName: problem.executorName || "",
    laborCost: problem.laborCost != null ? String(problem.laborCost) : "",
    useReservedParts: true,
  });

  const cat = getFleetProblemCategory(problem.category);
  const pri = getFleetProblemPriority(problem.priority);
  const due = dueLabel(problem.dueDate, problem.status);
  const plate = problem.vehicle
    ? problem.vehicle.displayName
      ? `${problem.vehicle.displayName} · ${maskPlateRu(problem.vehicle.truckNumber)}`
      : maskPlateRu(problem.vehicle.truckNumber)
    : "ТС не указано";

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    setError("");
    const res = await fetch(`/api/fleet-problems/${problem.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      setError(json.error || "Не удалось сохранить");
      return;
    }
    onChanged(json.problem);
  }

  async function upload(list: DropFile[]) {
    const incoming = list.map((f) => f.file).filter((f): f is File => Boolean(f));
    if (!incoming.length) return;
    setBusy(true);
    for (const file of incoming) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`/api/fleet-problems/${problem.id}/files`, { method: "POST", body: fd });
      const json = await res.json();
      if (res.ok) onChanged(json.problem);
      else setError(json.error || "Не удалось загрузить файл");
    }
    setBusy(false);
    setDropFiles([]);
  }

  const closed = problem.status === "closed" || problem.status === "cancelled";
  const canAct = !closed && problem.status !== "resolved";
  const exploitation = labelFrom(OPERATION_PERMISSIONS, problem.operationPermission) || (problem.operationBan ? "Запрещена" : "Разрешена");
  const slaLeft = problem.slaPaused
    ? "На паузе"
    : problem.slaRemainingMinutes == null
      ? "Не задан"
      : problem.slaRemainingMinutes >= 0
        ? `Осталось ${formatMinutes(problem.slaRemainingMinutes)}`
        : `Просрочено на ${formatMinutes(-problem.slaRemainingMinutes)}`;

  const tabs = [
    { id: "overview", label: "Карточка" },
    { id: "repair", label: "Ремонт" },
    { id: "parts", label: "Склад" },
    { id: "files", label: `Файлы (${problem.files.length})` },
    { id: "history", label: "История" },
  ] as const;

  return (
    <ResizableModal
      open
      onClose={onClose}
      title={`${problem.number} · ${problem.title}`}
      subtitle={plate}
      storageKey="fleet-problem-detail"
      defaultWidthRatio={0.72}
      headerAccent={
        <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-medium", pri.badgeClass)}>{pri.label}</span>
      }
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-muted-foreground">
            Источник: {labelFrom(FLEET_PROBLEM_SOURCES, problem.source)}
            {problem.waitingReason === "waiting_parts" ? " · Ожидает запчасти" : ""}
          </div>
          <div className="flex flex-wrap gap-2">
            {(problem.status === "open" || problem.status === "detected") && (
              <Button disabled={busy} onClick={() => patch({ action: "take" })}>
                Принять в работу
              </Button>
            )}
            {canAct && !problem.slaPaused && (
              <Button variant="secondary" disabled={busy} onClick={() => setPauseOpen(true)}>
                Пауза SLA
              </Button>
            )}
            {canAct && problem.slaPaused && (
              <Button variant="secondary" disabled={busy} onClick={() => patch({ action: "resume_sla" })}>
                Возобновить SLA
              </Button>
            )}
            {canAct && problem.status !== "in_repair" && (
              <Button variant="secondary" disabled={busy} onClick={() => patch({ action: "start_repair" })}>
                Начать ремонт
              </Button>
            )}
            {problem.status === "resolved" && (
              <Button disabled={busy} onClick={() => patch({ action: "close" })}>
                Подтвердить и закрыть
              </Button>
            )}
            {canAct && (
              <Button variant="danger" disabled={busy} onClick={() => setCancelOpen(true)}>
                Отменить
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Закрыть окно
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        {problem.tire && (
          <Link href="/carrier/fleet/tires" className="block rounded-xl border border-border bg-surface px-3 py-2 text-sm hover:border-brand/40">
            Шина {problem.tire.number}
            {problem.tire.manufacturer ? ` · ${problem.tire.manufacturer}` : ""} {problem.tire.model || ""}
          </Link>
        )}

        {pauseOpen && (
          <div className="space-y-3 rounded-2xl border border-border p-4">
            <div className="font-semibold">Пауза SLA</div>
            <Select
              label="Причина"
              options={SLA_PAUSE_REASONS.map((r) => ({ value: r.value, label: r.label }))}
              value={pause.reason}
              onChange={(e) => setPause({ ...pause, reason: e.target.value })}
            />
            {pause.reason === "in_trip" && (
              <div className="grid gap-3 sm:grid-cols-2">
                <DateInput
                  label="Ожидаемое возвращение"
                  type="datetime-local"
                  value={pause.expectedReturnAt}
                  onChange={(e) => setPause({ ...pause, expectedReturnAt: e.target.value })}
                />
                <DateInput
                  label="Плановый ремонт"
                  type="datetime-local"
                  value={pause.plannedRepairAt}
                  onChange={(e) => setPause({ ...pause, plannedRepairAt: e.target.value })}
                />
              </div>
            )}
            <Textarea label="Комментарий *" value={pause.comment} onChange={(e) => setPause({ ...pause, comment: e.target.value })} />
            <div className="flex gap-2">
              <Button
                disabled={busy || !pause.comment.trim()}
                onClick={async () => {
                  await patch({
                    action: "pause_sla",
                    reason: pause.reason,
                    comment: pause.comment,
                    expectedReturnAt: pause.expectedReturnAt || null,
                    plannedRepairAt: pause.plannedRepairAt || null,
                  });
                  setPauseOpen(false);
                }}
              >
                Поставить на паузу
              </Button>
              <Button variant="secondary" onClick={() => setPauseOpen(false)}>
                Отмена
              </Button>
            </div>
          </div>
        )}
        {cancelOpen && (
          <div className="space-y-3 rounded-2xl border border-red-200 p-4">
            <div className="font-semibold">Отмена проблемы</div>
            <Textarea label="Причина отмены *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
            <div className="flex gap-2">
              <Button
                variant="danger"
                disabled={busy || !cancelReason.trim()}
                onClick={async () => {
                  await patch({ action: "cancel", cancelReason });
                  setCancelOpen(false);
                }}
              >
                Отменить проблему
              </Button>
              <Button variant="secondary" onClick={() => setCancelOpen(false)}>
                Назад
              </Button>
            </div>
          </div>
        )}

        {!problem.responsibleUserId && !problem.responsibleName && problem.status !== "closed" && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            Проблема в очереди без ответственного. Назначьте сотрудника, который доведёт её до закрытия.
          </div>
        )}

        {problem.operationBan && problem.status !== "closed" && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            <ShieldAlert size={16} className="mt-0.5 shrink-0" />
            Действует запрет эксплуатации. ТС нельзя назначить на новый рейс, пока ответственный не подтвердит устранение.
          </div>
        )}

        <div className="flex flex-wrap gap-1 border-b border-border">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={cn(
                "px-3 py-2 text-sm font-medium",
                tab === t.id ? "border-b-2 border-brand text-brand" : "text-muted-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "overview" && (
          <div className="grid gap-4 lg:grid-cols-[1.4fr_0.9fr]">
            <div className="space-y-4">
              <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white" style={{ background: cat.color }}>
                    <Wrench size={16} />
                  </span>
                  <span className="font-semibold">{cat.label}</span>
                  <Badge status={problem.status} label={getFleetProblemStatusLabel(problem.status)} />
                  {problem.overdue && !problem.slaPaused && <Badge status="overdue" label="Просрочено" />}
                  {problem.slaPaused && <Badge status="in_progress" label="SLA на паузе" />}
                </div>
                <dl className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-muted-foreground">Статус</dt>
                    <dd className="font-medium">{getFleetProblemStatusLabel(problem.status)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Эксплуатация</dt>
                    <dd className={cn("font-medium", problem.operationBan && "text-red-600")}>{exploitation}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Срок</dt>
                    <dd className={cn("font-medium", due.overdue && !problem.slaPaused && "text-red-600")}>
                      {problem.dueDate ? formatDateTime(problem.dueDate) : due.text}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">SLA</dt>
                    <dd className={cn("font-medium", problem.slaRemainingMinutes != null && problem.slaRemainingMinutes < 0 && !problem.slaPaused && "text-red-600")}>
                      {slaLeft}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Ответственный</dt>
                    <dd className="font-medium">{problem.responsibleName || "не назначен"}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Открыта</dt>
                    <dd className="font-medium">{formatDateTime(problem.discoveredAt)}</dd>
                  </div>
                </dl>
                {problem.description && <p className="mt-3 text-sm leading-relaxed text-foreground/90">{problem.description}</p>}
                {(problem.status === "resolved" || problem.status === "closed") && problem.timing && (
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-surface-hover px-3 py-2 text-xs">
                    <div>Реакция: {formatMinutes(problem.timing.reactionMinutes)} {problem.reactionSlaMet == null ? "" : problem.reactionSlaMet ? "· в SLA" : "· вне SLA"}</div>
                    <div>Активное время: {formatMinutes(problem.timing.activeMinutes)} {problem.repairSlaMet == null ? "" : problem.repairSlaMet ? "· в SLA" : "· вне SLA"}</div>
                    <div>Календарное время: {formatMinutes(problem.timing.totalMinutes)}</div>
                    <div>Паузы: {formatMinutes(problem.timing.pausedMinutes)}</div>
                  </div>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Select
                  label="Ответственный"
                  options={[{ value: "", label: "Не назначен" }, ...staff.map((s) => ({ value: s.id, label: s.fullName }))]}
                  value={problem.responsibleUserId || ""}
                  onChange={(e) => patch({ responsibleUserId: e.target.value || null })}
                />
                <Select
                  label="Приоритет"
                  options={FLEET_PROBLEM_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
                  value={problem.priority}
                  onChange={(e) => patch({ priority: e.target.value })}
                />
                <DateInput
                  label="Срок устранения"
                  value={problem.dueDate ? problem.dueDate.slice(0, 10) : ""}
                  onChange={(e) => patch({ dueDate: e.target.value || null })}
                />
                <Select
                  label="Эксплуатация"
                  options={OPERATION_PERMISSIONS.map((p) => ({ value: p.value, label: p.label }))}
                  value={problem.operationPermission || (problem.operationBan ? "banned" : "allowed")}
                  onChange={(e) => patch({ operationPermission: e.target.value })}
                  disabled={closed}
                />
              </div>

              <div>
                <Textarea label="Новый комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
                <Button
                  className="mt-2"
                  size="sm"
                  disabled={busy || !comment.trim()}
                  onClick={async () => {
                    await patch({ action: "comment", body: comment });
                    setComment("");
                  }}
                >
                  Добавить комментарий
                </Button>
                <div className="mt-3 space-y-2">
                  {problem.comments.map((c) => (
                    <div key={c.id} className="rounded-xl bg-surface-hover px-3 py-2 text-sm">
                      <div className="text-xs text-muted-foreground">
                        {c.authorName} · {formatDateTime(c.createdAt)}
                      </div>
                      <div>{c.body}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="rounded-2xl border border-border p-4 text-sm">
                <div className="mb-2 font-semibold">Связанные модули</div>
                <div className="space-y-1.5">
                  {problem.trip && (
                    <Link className="block text-brand hover:underline" href={`/carrier/trips/${problem.trip.id}`}>
                      Рейс {problem.trip.startCity} → {problem.trip.endCity}
                    </Link>
                  )}
                  <Link className="block text-brand hover:underline" href="/carrier/fleet/driver-inspections">
                    Осмотры водителями
                  </Link>
                  <Link className="block text-brand hover:underline" href="/carrier/fleet/warehouse">
                    Склад
                  </Link>
                  <Link className="block text-brand hover:underline" href="/carrier/fleet/service-book">
                    Сервисная книжка
                    {problem.workOrder ? ` · №${problem.workOrder.orderNumber}` : ""}
                  </Link>
                  <Link className="block text-brand hover:underline" href="/carrier/fleet/analytics">
                    Сводка по ТС и расходы
                  </Link>
                </div>
              </div>
              {problem.expenses.length > 0 && (
                <div className="rounded-2xl border border-border p-4 text-sm">
                  <div className="mb-2 font-semibold">Расходы ТС</div>
                  {problem.expenses.map((e) => (
                    <div key={e.id} className="flex justify-between">
                      <span>{e.title}</span>
                      <span className="font-medium">{formatCurrency(e.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {tab === "repair" && (
          <div className="space-y-4">
            {problem.status === "closed" ? (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                <CheckCircle2 className="mb-2 inline" size={18} /> Ремонт подтверждён и закрыт {formatDateTime(problem.closedAt)}.
                {problem.workOrder && ` Сервисная книжка №${problem.workOrder.orderNumber}.`}
              </div>
            ) : problem.status === "resolved" ? (
              <div className="rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900">
                Исполнитель сообщил об устранении. Ответственный должен подтвердить результат, стоимость и документы — после этого проблема станет закрытой, запрет эксплуатации будет снят.
              </div>
            ) : null}

            <Textarea
              label="Что сделано *"
              value={repair.repairDescription}
              onChange={(e) => setRepair({ ...repair, repairDescription: e.target.value })}
              disabled={problem.status === "closed"}
            />
            <div className="grid gap-4 sm:grid-cols-2">
              <DateInput
                label="Дата ремонта *"
                type="datetime-local"
                value={repair.repairedAt}
                onChange={(e) => setRepair({ ...repair, repairedAt: e.target.value })}
                disabled={problem.status === "closed"}
              />
              <Input
                label="Пробег на ремонте, км"
                type="number"
                value={repair.repairOdometerKm}
                onChange={(e) => setRepair({ ...repair, repairOdometerKm: e.target.value })}
                disabled={problem.status === "closed"}
              />
              <Select
                label="Тип исполнителя *"
                options={FLEET_PROBLEM_EXECUTOR_TYPES.map((e) => ({ value: e.value, label: e.label }))}
                value={repair.executorType}
                onChange={(e) => setRepair({ ...repair, executorType: e.target.value })}
                disabled={problem.status === "closed"}
              />
              <Input
                label={repair.executorType === "external" ? "СТО / внешний сервис *" : "Механик *"}
                value={repair.executorName}
                onChange={(e) => setRepair({ ...repair, executorName: e.target.value })}
                disabled={problem.status === "closed"}
              />
              <Input
                label="Стоимость работ, ₽"
                type="number"
                value={repair.laborCost}
                onChange={(e) => setRepair({ ...repair, laborCost: e.target.value })}
                disabled={problem.status === "closed"}
              />
              <label className="flex items-center gap-2 self-end text-sm">
                <input
                  type="checkbox"
                  checked={repair.useReservedParts}
                  onChange={(e) => setRepair({ ...repair, useReservedParts: e.target.checked })}
                  disabled={problem.status === "closed"}
                />
                Списать зарезервированные запчасти
              </label>
            </div>
            {problem.status !== "closed" && problem.status !== "resolved" && (
              <Button
                disabled={busy}
                onClick={() =>
                  patch({
                    action: "repair",
                    ...repair,
                  })
                }
              >
                <Wrench size={16} /> Зафиксировать завершение ремонта
              </Button>
            )}
            {problem.totalCost != null && (
              <div className="text-sm text-muted-foreground">
                Работы {formatCurrency(problem.laborCost || 0)} · запчасти {formatCurrency(problem.partsCost || 0)} · итого{" "}
                <span className="font-semibold text-foreground">{formatCurrency(problem.totalCost)}</span>
              </div>
            )}
          </div>
        )}

        {tab === "parts" && (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Выберите позицию и количество — система покажет доступность. Резерв уменьшает доступный остаток, но не физический. Списание в ремонт выполняется при завершении ремонта.
            </p>
            {problem.status !== "closed" && (
              <div className="flex flex-wrap items-end gap-2">
                <Select
                  label="Позиция склада"
                  className="min-w-[240px]"
                  options={[
                    { value: "", label: "Выберите запчасть" },
                    ...warehouseParts.map((p) => ({
                      value: p.id,
                      label: `${p.name}${p.article ? ` [${p.article}]` : ""} · доступно ${p.available} ${p.unit}`,
                    })),
                  ]}
                  value={partId}
                  onChange={(e) => setPartId(e.target.value)}
                />
                <Input label="Кол-во" type="number" className="w-24" value={partQty} onChange={(e) => setPartQty(e.target.value)} />
                <Button
                  disabled={busy || !partId}
                  onClick={() => patch({ action: "reserve_parts", items: [{ sparePartId: partId, quantity: Number(partQty) }] })}
                >
                  <Package size={16} /> Зарезервировать
                </Button>
              </div>
            )}
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                    <th className="px-3 py-2">Позиция</th>
                    <th className="px-3 py-2">Резерв</th>
                    <th className="px-3 py-2">Списано</th>
                    <th className="px-3 py-2">Статус</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {problem.parts.length === 0 ? (
                    <tr>
                      <td className="px-3 py-4 text-muted-foreground" colSpan={5}>
                        Запчасти не резервировались
                      </td>
                    </tr>
                  ) : (
                    problem.parts.map((p) => (
                      <tr key={p.id} className="border-b border-border/60">
                        <td className="px-3 py-2">
                          {p.sparePart.name}
                          {p.sparePart.article && <span className="ml-1 text-xs text-muted-foreground">{p.sparePart.article}</span>}
                          {p.warehouse?.name && (
                            <div className="text-[11px] text-muted-foreground">{p.warehouse.name}</div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          {p.quantityReserved} {p.sparePart.unit}
                        </td>
                        <td className="px-3 py-2">
                          {p.quantityUsed} {p.sparePart.unit}
                        </td>
                        <td className="px-3 py-2">{p.status === "reserved" ? "Резерв" : p.status === "used" ? "Списано" : "Снято"}</td>
                        <td className="px-3 py-2">
                          {p.status === "reserved" && problem.status !== "closed" && (
                            <Button size="sm" variant="ghost" onClick={() => patch({ action: "release_part", partRowId: p.id })}>
                              Снять резерв
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "files" && (
          <div className="space-y-3">
            {problem.status !== "closed" && problem.status !== "cancelled" && (
              <div className="space-y-2">
                <FileDropzone
                  files={dropFiles}
                  onChange={setDropFiles}
                  accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx"
                />
                <Button
                  size="sm"
                  disabled={busy || !dropFiles.length}
                  onClick={() => upload(dropFiles)}
                >
                  Загрузить
                </Button>
              </div>
            )}
            {problem.files.length === 0 ? (
              <p className="text-sm text-muted-foreground">Файлов пока нет</p>
            ) : (
              <ul className="space-y-2">
                {problem.files.map((f) => (
                  <li key={f.id} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
                    <span className="flex items-center gap-2">
                      <FileText size={14} />
                      <a className="text-brand hover:underline" href={`/api/fleet-problems/files/${f.id}`} target="_blank" rel="noreferrer">
                        {f.fileName}
                      </a>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {f.authorName} · {formatDateTime(f.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {tab === "history" && (
          <div className="space-y-3">
            <p className="text-xs text-muted-foreground">Журнал событий не редактируется и не перезаписывается.</p>
            <ol className="space-y-3">
            {problem.events.map((e) => (
              <li key={e.id} className="flex gap-3 text-sm">
                <Clock size={14} className="mt-1 shrink-0 text-muted-foreground" />
                <div>
                  <div className="font-medium">{e.message}</div>
                  <div className="text-xs text-muted-foreground">
                    {e.actorName} · {formatDateTime(e.createdAt)}
                  </div>
                </div>
              </li>
            ))}
            </ol>
            {(problem.slaPauses || []).length > 0 && (
              <div className="rounded-xl border border-border p-3 text-sm">
                <div className="mb-2 font-semibold">Паузы SLA</div>
                <ul className="space-y-1 text-xs">
                  {(problem.slaPauses || []).map((p) => (
                    <li key={p.id}>
                      {labelFrom(SLA_PAUSE_REASONS, p.reason)} · {formatDateTime(p.startedAt)}
                      {p.endedAt ? ` → ${formatDateTime(p.endedAt)}` : " · активно"}
                      {p.createdByName ? ` · ${p.createdByName}` : ""}
                      {p.comment ? ` · ${p.comment}` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </ResizableModal>
  );
}
