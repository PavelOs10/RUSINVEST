"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Container,
  Package,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import { Badge, Button, Input, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  ACCIDENT_ACCEPT,
  ACCIDENT_EXPENSE_CATEGORIES,
  ACCIDENT_FAULT_PARTIES,
  ACCIDENT_STATUSES,
  DOCUMENT_CATEGORIES,
  EVACUATION_STATUSES,
  PHOTO_CATEGORIES,
  POLICY_TYPES,
  REPAIR_CHAIN,
  SETTLEMENT_CHAIN,
  VEHICLE_STATES,
  coveragePercent,
  getAccidentEventLabel,
  getAccidentStatusBadge,
  getAccidentStatusLabel,
  getCanContinueLabel,
  getExpenseCategoryLabel,
  getInjuredLabel,
  getPhotoCategoryLabel,
  getRegistrationLabel,
  getSeverityLabel,
  getVehicleStateBadge,
  getVehicleStateLabel,
  repairStepIndex,
  settlementStepIndex,
} from "@/lib/accident-options";
import type { AccidentCtx } from "@/components/features/accident-wizard";

export type AccidentItem = {
  id: string;
  caseNumber: string;
  eventType: string;
  occurredAt: string;
  address: string | null;
  geoLat: number | null;
  geoLng: number | null;
  status: string;
  vehicleState: string;
  canContinue: string | null;
  severity: string | null;
  injured: string | null;
  registrationMethod: string | null;
  description: string | null;
  insuranceCaseNumber: string | null;
  insurerName: string | null;
  insurerContact: string | null;
  policyType: string | null;
  policyNumber: string | null;
  policyValidFrom?: string | null;
  policyValidTo: string | null;
  insurerCaseRegisteredAt?: string | null;
  insurerInspectionAt?: string | null;
  remainingToReceive?: number | null;
  actualExpenses?: number | null;
  coveragePercent?: number | null;
  coverageLabel?: string | null;
  coveragePreliminary?: boolean;
  closeBlockers?: string[];
  returnedToLineAt?: string | null;
  partsCost?: number | null;
  franchiseAmount: number | null;
  estimatedDamage: number | null;
  expertAssessment: number | null;
  agreedAmount: number | null;
  actualRepairCost: number | null;
  claimedAmount: number | null;
  approvedAmount: number | null;
  paidAmount: number | null;
  paidAt: string | null;
  uncoveredDamage: number | null;
  nextAction: string | null;
  nextActionDueAt: string | null;
  responsibleName: string | null;
  tripId: string | null;
  tripNumber: string | null;
  containerNumber: string | null;
  cargoName: string | null;
  customerName: string | null;
  routeLabel: string | null;
  stoName: string | null;
  stoAppointmentAt: string | null;
  vehicleHandedAt: string | null;
  repairPlannedEndAt: string | null;
  repairActualEndAt: string | null;
  repairWorks: string | null;
  repairCost: number | null;
  evacuationCompany: string | null;
  evacuationPhone: string | null;
  evacuationAddress: string | null;
  evacuationCost: number | null;
  evacuationStatus: string | null;
  downtimeHours: number | null;
  downtimeDays: number | null;
  lostRevenueEstimate: number | null;
  driverDebtAmount: number | null;
  driverDebtReason: string | null;
  driverDebtAuthorName: string | null;
  cancelReason: string | null;
  faultParty: string | null;
  docsReady: number | null;
  docsTotal: number | null;
  docs?: Array<{ key: string; label: string; ready: boolean; source: string; detail: string }>;
  attention: Array<{ id: string; title: string; tone: string }>;
  overdue: boolean;
  expensesTotal?: number;
  finance?: { claimed: number | null; approved: number | null; paid: number | null; remaining: number | null; franchise: number; uncovered: number | null };
  vehicle: { id: string; truckNumber: string; displayName: string | null; makeModel: string | null } | null;
  trailer: { id: string; truckNumber: string; trailerNumber: string | null; displayName: string | null } | null;
  driver: { id: string; fullName: string } | null;
  trip: { id: string; status: string; startCity: string; endCity: string } | null;
  workOrder: { id: string; orderNumber: number; status: string } | null;
  participants: Array<{ id: string; name: string | null; organization: string | null; phone: string | null; vehicle: string | null; plate: string | null; insurer: string | null; policy: string | null }>;
  files: Array<{ id: string; kind: string; category: string; fileName: string; mimeType: string | null }>;
  comments: Array<{ id: string; authorName: string; authorRole: string; body: string; createdAt: string }>;
  audits: Array<{ id: string; actorName: string; action: string; field: string | null; oldValue: string | null; newValue: string | null; createdAt: string }>;
  statusLog: Array<{ id: string; status: string; event: string; createdBy: string | null; createdAt: string }>;
  expenses?: Array<{ id: string; category: string; title: string; amount: number; note: string | null }>;
  parts: Array<{ id: string; status: string; quantityReserved: number; quantityUsed: number; sparePart: { id: string; name: string; unit: string } }>;
  fleetProblems: Array<{ id: string; number: string; title: string; status: string }>;
};

const TABS = [
  { id: "summary", label: "Сводка" },
  { id: "people", label: "Участники" },
  { id: "docs", label: "Фото и документы" },
  { id: "insurance", label: "Страховая" },
  { id: "repair", label: "Ремонт" },
  { id: "finance", label: "Финансы" },
  { id: "history", label: "История" },
] as const;

function plate(v?: string | null) {
  return v ? maskPlateRu(v) : "—";
}

function moneyOrDash(v: number | null | undefined) {
  if (v == null) return "—";
  return formatCurrency(v);
}

function toInputDateTime(v?: string | null) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v.slice(0, 16);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function vehicleTitle(a: AccidentItem) {
  if (!a.vehicle) return a.caseNumber;
  return a.vehicle.displayName
    ? `${a.vehicle.displayName} ${plate(a.vehicle.truckNumber)}`
    : plate(a.vehicle.truckNumber);
}

export function AccidentDetailPanel({
  accident,
  ctx,
  onChange,
  onClose,
}: {
  accident: AccidentItem;
  ctx: AccidentCtx | null;
  onChange: () => void;
  onClose?: () => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("summary");
  const [busy, setBusy] = useState(false);
  const [comment, setComment] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [expense, setExpense] = useState({ category: "sto", amount: "", title: "" });
  const [debt, setDebt] = useState({ amount: "", reason: "" });
  const [partId, setPartId] = useState("");
  const [partQty, setPartQty] = useState("1");
  const [insurer, setInsurer] = useState({
    insurerName: accident.insurerName || "",
    insuranceCaseNumber: accident.insuranceCaseNumber || "",
    insurerContact: accident.insurerContact || "",
    estimatedDamage: accident.estimatedDamage?.toString() || "",
    expertAssessment: accident.expertAssessment?.toString() || "",
    claimedAmount: accident.claimedAmount?.toString() || "",
    approvedAmount: accident.approvedAmount?.toString() || "",
    paidAmount: accident.paidAmount?.toString() || "",
    franchiseAmount: accident.franchiseAmount?.toString() || "",
    policyType: accident.policyType || "osago",
    policyNumber: accident.policyNumber || "",
    policyValidFrom: toInputDateTime(accident.policyValidFrom),
    policyValidTo: toInputDateTime(accident.policyValidTo),
    insurerCaseRegisteredAt: toInputDateTime(accident.insurerCaseRegisteredAt),
    insurerInspectionAt: toInputDateTime(accident.insurerInspectionAt),
    paidAt: toInputDateTime(accident.paidAt),
  });
  const [repair, setRepair] = useState({
    stoName: accident.stoName || "",
    repairWorks: accident.repairWorks || "",
    repairCost: accident.repairCost?.toString() || "",
    stoAppointmentAt: toInputDateTime(accident.stoAppointmentAt),
    vehicleHandedAt: toInputDateTime(accident.vehicleHandedAt),
    repairPlannedEndAt: toInputDateTime(accident.repairPlannedEndAt),
    repairActualEndAt: toInputDateTime(accident.repairActualEndAt),
    returnedToLineAt: toInputDateTime(accident.returnedToLineAt),
    evacuationCompany: accident.evacuationCompany || "",
    evacuationPhone: accident.evacuationPhone || "",
    evacuationAddress: accident.evacuationAddress || "",
    evacuationCost: accident.evacuationCost?.toString() || "",
    evacuationStatus: accident.evacuationStatus || "",
  });

  useEffect(() => {
    setInsurer({
      insurerName: accident.insurerName || "",
      insuranceCaseNumber: accident.insuranceCaseNumber || "",
      insurerContact: accident.insurerContact || "",
      estimatedDamage: accident.estimatedDamage?.toString() || "",
      expertAssessment: accident.expertAssessment?.toString() || "",
      claimedAmount: accident.claimedAmount?.toString() || "",
      approvedAmount: accident.approvedAmount?.toString() || "",
      paidAmount: accident.paidAmount?.toString() || "",
      franchiseAmount: accident.franchiseAmount?.toString() || "",
      policyType: accident.policyType || "osago",
      policyNumber: accident.policyNumber || "",
      policyValidFrom: toInputDateTime(accident.policyValidFrom),
      policyValidTo: toInputDateTime(accident.policyValidTo),
      insurerCaseRegisteredAt: toInputDateTime(accident.insurerCaseRegisteredAt),
      insurerInspectionAt: toInputDateTime(accident.insurerInspectionAt),
      paidAt: toInputDateTime(accident.paidAt),
    });
    setRepair({
      stoName: accident.stoName || "",
      repairWorks: accident.repairWorks || "",
      repairCost: accident.repairCost?.toString() || "",
      stoAppointmentAt: toInputDateTime(accident.stoAppointmentAt),
      vehicleHandedAt: toInputDateTime(accident.vehicleHandedAt),
      repairPlannedEndAt: toInputDateTime(accident.repairPlannedEndAt),
      repairActualEndAt: toInputDateTime(accident.repairActualEndAt),
      returnedToLineAt: toInputDateTime(accident.returnedToLineAt),
      evacuationCompany: accident.evacuationCompany || "",
      evacuationPhone: accident.evacuationPhone || "",
      evacuationAddress: accident.evacuationAddress || "",
      evacuationCost: accident.evacuationCost?.toString() || "",
      evacuationStatus: accident.evacuationStatus || "",
    });
    setExpense({ category: "sto", amount: "", title: "" });
    setDebt({ amount: "", reason: "" });
    setPartId("");
    setPartQty("1");
    setCancelReason("");
  }, [accident.id]);

  const canManage = Boolean(ctx?.canManage);
  const canFinance = Boolean(ctx?.canFinance);
  const visibleTabs = TABS.filter((t) => (t.id === "finance" ? canFinance : true));

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/accidents/${accident.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    setBusy(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      alert(json.error || "Не удалось сохранить");
      return;
    }
    onChange();
  }

  async function upload(fileList: FileList | null, category: string) {
    if (!fileList?.length) return;
    setBusy(true);
    for (const file of Array.from(fileList)) {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("category", category);
      const res = await fetch(`/api/accidents/${accident.id}/files`, { method: "POST", body: fd });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        alert(json.error || "Не удалось загрузить файл");
        break;
      }
    }
    setBusy(false);
    onChange();
  }

  async function moveFile(fileId: string, category: string) {
    setBusy(true);
    const res = await fetch(`/api/accidents/files/${fileId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category }),
    });
    setBusy(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      alert(json.error || "Не удалось переместить файл");
      return;
    }
    onChange();
  }

  const settleIdx = settlementStepIndex(accident.status, Boolean(accident.insuranceCaseNumber));
  const repairIdx = repairStepIndex(accident);
  const showRepair = repairIdx >= 0 || accident.vehicleState === "in_repair" || Boolean(accident.stoName) || accident.canContinue === "no";

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-surface">
      <div className="sticky top-0 z-10 border-b border-border bg-surface px-4 py-3 sm:px-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="text-base font-bold sm:text-lg">{accident.caseNumber}</div>
              <Badge status={getAccidentStatusBadge(accident.status)} label={getAccidentStatusLabel(accident.status)} />
              <Badge status={getVehicleStateBadge(accident.vehicleState)} label={`ТС: ${getVehicleStateLabel(accident.vehicleState)}`} />
              {accident.severity && <span className="text-xs text-muted-foreground">{getSeverityLabel(accident.severity)}</span>}
            </div>
            <div className="mt-1 truncate text-xs text-muted-foreground">
              {getAccidentEventLabel(accident.eventType)} · {vehicleTitle(accident)}
              {accident.driver ? ` · ${accident.driver.fullName}` : ""}
              {accident.address ? ` · ${accident.address}` : ""}
            </div>
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600" title="Закрыть">
              <X size={18} />
            </button>
          )}
        </div>
        {accident.nextAction && (
          <div className={cn("mt-2 rounded-lg px-2.5 py-1.5 text-xs", accident.overdue ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>
            Следующее действие: {accident.nextAction}
            {accident.nextActionDueAt ? ` · до ${formatDateTime(accident.nextActionDueAt)}` : ""}
            {accident.responsibleName ? ` · ${accident.responsibleName}` : ""}
          </div>
        )}
        {canManage && (
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Select
              label="Статус случая"
              options={ACCIDENT_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
              value={accident.status}
              onChange={(e) => patch({ action: "status", status: e.target.value })}
            />
            <Select
              label="Состояние ТС"
              options={VEHICLE_STATES.map((s) => ({ value: s.value, label: s.label }))}
              value={accident.vehicleState}
              onChange={(e) => patch({ vehicleState: e.target.value })}
            />
          </div>
        )}
      </div>

      <div className="sticky top-0 z-[9] flex gap-0 overflow-x-auto border-b border-border bg-surface px-2">
        {visibleTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={cn(
              "relative shrink-0 whitespace-nowrap px-2.5 py-2 text-xs font-medium sm:text-sm",
              tab === t.id ? "text-brand" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
            {tab === t.id && <span className="absolute bottom-0 left-1.5 right-1.5 h-0.5 rounded-full bg-brand" />}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 text-sm">
        {tab === "summary" && (
          <>
            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Ход урегулирования</div>
              <ol className="flex flex-wrap gap-1.5">
                {SETTLEMENT_CHAIN.map((step, i) => {
                  const done = i < settleIdx || accident.status === "closed";
                  const current = i === settleIdx && accident.status !== "closed";
                  const denied = accident.status === "denied" && i === SETTLEMENT_CHAIN.length - 1;
                  return (
                    <li
                      key={step.key}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-medium",
                        denied ? "bg-red-100 text-red-800" : current ? "bg-brand text-white" : done ? "bg-emerald-50 text-emerald-800" : "bg-muted/50 text-muted-foreground"
                      )}
                    >
                      {step.label}
                    </li>
                  );
                })}
              </ol>
              {accident.statusLog[0] && (
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Текущий этап: {accident.statusLog[accident.statusLog.length - 1]?.event} · {formatDateTime(accident.statusLog[accident.statusLog.length - 1]?.createdAt)}
                  {accident.statusLog[accident.statusLog.length - 1]?.createdBy ? ` · ${accident.statusLog[accident.statusLog.length - 1]?.createdBy}` : ""}
                </p>
              )}
            </div>
            {showRepair && (
              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Ветка ремонта</div>
                <ol className="flex flex-wrap gap-1.5">
                  {REPAIR_CHAIN.map((step, i) => {
                    const done = repairIdx > i;
                    const current = repairIdx === i;
                    return (
                      <li
                        key={step.key}
                        className={cn(
                          "rounded-full px-2.5 py-1 text-[11px] font-medium",
                          current ? "bg-violet-600 text-white" : done ? "bg-violet-50 text-violet-800" : "bg-muted/50 text-muted-foreground"
                        )}
                      >
                        {step.label}
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <section className="rounded-xl border border-border p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Основная информация</h3>
                <dl className="space-y-2 text-xs">
                  <Row label="Дата / время" value={formatDateTime(accident.occurredAt)} />
                  <Row label="Место" value={accident.address || "—"} />
                  {accident.geoLat != null && <Row label="Координаты" value={`${accident.geoLat.toFixed(5)}, ${accident.geoLng?.toFixed(5)}`} />}
                  <Row label="Тип" value={getAccidentEventLabel(accident.eventType)} />
                  <Row label="Способ оформления" value={getRegistrationLabel(accident.registrationMethod)} />
                  {accident.description && <Row label="Описание" value={accident.description} />}
                </dl>
              </section>
              <section className="rounded-xl border border-border p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Эксплуатация и риск</h3>
                <dl className="space-y-2 text-xs">
                  <Row label="Можно продолжать движение" value={<span className={accident.canContinue === "no" ? "text-red-700" : ""}>{getCanContinueLabel(accident.canContinue)}</span>} />
                  <Row label="Тяжесть" value={getSeverityLabel(accident.severity)} />
                  <Row label="Пострадавшие" value={getInjuredLabel(accident.injured)} />
                  <Row label="Состояние ТС" value={<Badge status={getVehicleStateBadge(accident.vehicleState)} label={getVehicleStateLabel(accident.vehicleState)} />} />
                  {accident.downtimeHours != null && (
                    <Row label="Простой" value={`${Math.round(accident.downtimeHours)} ч${accident.downtimeDays != null ? ` (${accident.downtimeDays} дн.)` : ""}`} />
                  )}
                </dl>
              </section>
              <section className="rounded-xl border border-border p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Краткая информация по рейсу</h3>
                <dl className="space-y-2 text-xs">
                  <Row label="№ рейса" value={accident.tripNumber || accident.trip?.id?.slice(0, 8) || "—"} />
                  <Row label="Контейнер" value={accident.containerNumber || "—"} />
                  <Row label="Груз" value={accident.cargoName || "—"} />
                  <Row label="Заказчик" value={accident.customerName || "—"} />
                  <Row label="Маршрут" value={accident.routeLabel || (accident.trip ? `${accident.trip.startCity} → ${accident.trip.endCity}` : "—")} />
                </dl>
              </section>
              <section className="rounded-xl border border-border p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Следующее действие</h3>
                {accident.nextAction ? (
                  <dl className="space-y-2 text-xs">
                    <Row label="Действие" value={accident.nextAction} />
                    <Row label="Срок" value={accident.nextActionDueAt ? formatDateTime(accident.nextActionDueAt) : "—"} />
                    <Row label="Ответственный" value={accident.responsibleName || "не назначен"} />
                  </dl>
                ) : (
                  <p className="text-xs text-muted-foreground">Нет открытого действия</p>
                )}
              </section>
            </div>

            {accident.attention.length > 0 && (
              <div>
                <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-red-700">Требуют внимания</div>
                <ul className="space-y-1.5">
                  {accident.attention.map((a, i) => (
                    <li key={a.id} className="flex gap-2 text-xs text-red-800">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white">
                        {i + 1}
                      </span>
                      {a.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Связанные модули</div>
              <div className="flex flex-wrap gap-1.5">
                <ModLink href={accident.tripId ? `/carrier/trips/${accident.tripId}` : "/carrier/trips"} icon={Truck} label="Рейс" />
                <ModLink href="/carrier/fleet/maintenance" icon={Wrench} label="Проблемы" />
                <ModLink href="/carrier/fleet/warehouse" icon={Package} label="Склад" />
                <ModLink href="/carrier/fleet/service-book" icon={BookOpen} label="Сервисная книжка" />
                <ModLink href={accident.vehicle ? `/carrier/fleet/analytics?vehicleId=${accident.vehicle.id}` : "/carrier/fleet/analytics"} icon={Container} label="Сводка по ТС" />
              </div>
            </div>

            {canManage && (
              <div className="space-y-2">
                <Select
                  label="Ответственность"
                  options={ACCIDENT_FAULT_PARTIES.map((s) => ({ value: s.value, label: s.label }))}
                  value={accident.faultParty || "not_established"}
                  onChange={(e) => patch({ faultParty: e.target.value })}
                />
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ action: "return_to_line" })}>
                  Вернуть на линию
                </Button>
                <div className="flex gap-2">
                  <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Причина аннулирования" />
                  <Button size="sm" variant="danger" disabled={busy || !cancelReason.trim()} onClick={() => patch({ action: "cancel", reason: cancelReason })}>
                    Аннулировать
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {tab === "people" && (
          <div className="space-y-3">
            <div className="rounded-xl bg-muted/30 p-3 text-xs">
              <div className="font-medium">Наш водитель</div>
              <div>{accident.driver?.fullName || "—"}</div>
            </div>
            {accident.participants.map((p) => (
              <div key={p.id} className="rounded-xl border border-border p-3 text-xs">
                <div className="font-medium">{p.name || p.organization || "Участник"}</div>
                <div className="text-muted-foreground">{[p.vehicle, p.plate, p.phone, p.insurer, p.policy].filter(Boolean).join(" · ")}</div>
              </div>
            ))}
            {!accident.participants.length && <p className="text-xs text-muted-foreground">Других участников нет</p>}
          </div>
        )}

        {tab === "docs" && (
          <div className="space-y-4">
            {accident.docs && (
              <p className="text-xs">
                Документы — {accident.docsReady}/{accident.docsTotal} готовы. Юридические материалы и фото происшествия разделены.
              </p>
            )}
            <ul className="space-y-1 text-xs">
              {(accident.docs || []).map((d) => (
                <li key={d.key} className={d.ready ? "text-emerald-700" : "text-red-700"}>
                  {d.ready ? "✓" : "○"} {d.label} · {d.detail}
                </li>
              ))}
            </ul>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Фото происшествия</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {PHOTO_CATEGORIES.map((c) => (
                  <FileCatDrop
                    key={c.value}
                    label={c.label}
                    category={c.value}
                    files={accident.files.filter((f) => f.category === c.value)}
                    busy={busy}
                    onUpload={upload}
                    onMove={moveFile}
                  />
                ))}
              </div>
            </div>
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Юридические документы</h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {DOCUMENT_CATEGORIES.filter((d) => d.value !== "other").map((c) => (
                  <FileCatDrop
                    key={c.value}
                    label={c.label}
                    category={c.value}
                    files={accident.files.filter((f) => f.category === c.value)}
                    busy={busy}
                    onUpload={upload}
                    onMove={moveFile}
                  />
                ))}
              </div>
            </div>
            <div className="flex gap-2">
              <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Сообщение в переписку по случаю" />
            </div>
            <Button
              size="sm"
              disabled={busy || !comment.trim()}
              onClick={() => {
                patch({ action: "comment", body: comment });
                setComment("");
              }}
            >
              Отправить
            </Button>
            <div className="space-y-2">
              {accident.comments.map((c) => (
                <div key={c.id} className="rounded-lg bg-muted/30 p-2 text-xs">
                  <div className="font-medium">
                    {c.authorName} · {formatDateTime(c.createdAt)}
                  </div>
                  <div>{c.body}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "insurance" && (
          <div className="space-y-3">
            {canManage ? (
              <>
                <Input label="Страховая компания" value={insurer.insurerName} onChange={(e) => setInsurer({ ...insurer, insurerName: e.target.value })} />
                <Input label="№ страхового дела" value={insurer.insuranceCaseNumber} onChange={(e) => setInsurer({ ...insurer, insuranceCaseNumber: e.target.value })} />
                <Input label="Контакт менеджера" value={insurer.insurerContact} onChange={(e) => setInsurer({ ...insurer, insurerContact: e.target.value })} />
                <Select label="Тип полиса" options={POLICY_TYPES.map((p) => ({ value: p.value, label: p.label }))} value={insurer.policyType} onChange={(e) => setInsurer({ ...insurer, policyType: e.target.value })} />
                <Input label="№ полиса" value={insurer.policyNumber} onChange={(e) => setInsurer({ ...insurer, policyNumber: e.target.value })} />
                <DateInput label="Полис действует с" type="datetime-local" value={insurer.policyValidFrom} onChange={(e) => setInsurer({ ...insurer, policyValidFrom: e.target.value })} />
                <DateInput label="Полис действует по" type="datetime-local" value={insurer.policyValidTo} onChange={(e) => setInsurer({ ...insurer, policyValidTo: e.target.value })} />
                <DateInput label="Дата регистрации дела" type="datetime-local" value={insurer.insurerCaseRegisteredAt} onChange={(e) => setInsurer({ ...insurer, insurerCaseRegisteredAt: e.target.value })} />
                <DateInput label="Дата страхового осмотра" type="datetime-local" value={insurer.insurerInspectionAt} onChange={(e) => setInsurer({ ...insurer, insurerInspectionAt: e.target.value })} />
                {canFinance && (
                  <>
                    <Input label="Предварительная оценка" value={insurer.estimatedDamage} onChange={(e) => setInsurer({ ...insurer, estimatedDamage: e.target.value })} />
                    <Input label="Экспертная / независимая оценка" value={insurer.expertAssessment} onChange={(e) => setInsurer({ ...insurer, expertAssessment: e.target.value })} />
                    <Input label="Заявлено страховой" value={insurer.claimedAmount} onChange={(e) => setInsurer({ ...insurer, claimedAmount: e.target.value })} />
                    <Input label="Согласовано" value={insurer.approvedAmount} onChange={(e) => setInsurer({ ...insurer, approvedAmount: e.target.value })} />
                    <Input label="Фактически выплачено" value={insurer.paidAmount} onChange={(e) => setInsurer({ ...insurer, paidAmount: e.target.value })} />
                    <DateInput label="Дата выплаты" type="datetime-local" value={insurer.paidAt} onChange={(e) => setInsurer({ ...insurer, paidAt: e.target.value })} />
                    <Input label="Франшиза" value={insurer.franchiseAmount} onChange={(e) => setInsurer({ ...insurer, franchiseAmount: e.target.value })} />
                  </>
                )}
                <Button size="sm" disabled={busy} onClick={() => patch(insurer)}>
                  Сохранить страховые данные
                </Button>
              </>
            ) : (
              <p className="text-xs">№ дела: {accident.insuranceCaseNumber || "ещё не присвоен"}</p>
            )}
            {canFinance && (
              <div className="rounded-xl bg-muted/30 p-3 text-xs">
                <div>Ориентировочный ущерб — {moneyOrDash(accident.estimatedDamage)}</div>
                <div>Экспертная оценка — {moneyOrDash(accident.expertAssessment)}</div>
                <div>Заявлено страховой — {moneyOrDash(accident.claimedAmount)}</div>
                <div>Согласовано — {moneyOrDash(accident.approvedAmount)}</div>
                <div>Фактически выплачено — {moneyOrDash(accident.paidAmount)}</div>
                <div>Франшиза — {moneyOrDash(accident.franchiseAmount)}</div>
                <div>Остаток к получению — {moneyOrDash(accident.remainingToReceive)}</div>
                <div>Непокрытый ущерб компании — {moneyOrDash(accident.uncoveredDamage)}</div>
                <div className="mt-2 font-medium">
                  Покрытие ущерба — {accident.coverageLabel || coveragePercent(accident.paidAmount, accident.actualExpenses || accident.estimatedDamage).label}
                  {accident.coveragePreliminary ? " · предварительно" : ""}
                </div>
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">Интеграция с API страховых не обязательна: процесс ведётся вручную, поля готовы к подключению позже.</p>
          </div>
        )}

        {tab === "repair" && (
          <div className="space-y-3">
            {canManage && (
              <>
                <Input label="СТО" value={repair.stoName} onChange={(e) => setRepair({ ...repair, stoName: e.target.value })} />
                <DateInput label="Дата записи на СТО" type="datetime-local" value={repair.stoAppointmentAt} onChange={(e) => setRepair({ ...repair, stoAppointmentAt: e.target.value })} />
                <DateInput label="Дата передачи ТС" type="datetime-local" value={repair.vehicleHandedAt} onChange={(e) => setRepair({ ...repair, vehicleHandedAt: e.target.value })} />
                <DateInput label="Плановое завершение" type="datetime-local" value={repair.repairPlannedEndAt} onChange={(e) => setRepair({ ...repair, repairPlannedEndAt: e.target.value })} />
                <DateInput label="Фактическое завершение" type="datetime-local" value={repair.repairActualEndAt} onChange={(e) => setRepair({ ...repair, repairActualEndAt: e.target.value })} />
                <DateInput label="Возврат ТС на линию" type="datetime-local" value={repair.returnedToLineAt} onChange={(e) => setRepair({ ...repair, returnedToLineAt: e.target.value })} />
                <Textarea label="Перечень работ" value={repair.repairWorks} onChange={(e) => setRepair({ ...repair, repairWorks: e.target.value })} />
                {canFinance && <Input label="Стоимость работ" value={repair.repairCost} onChange={(e) => setRepair({ ...repair, repairCost: e.target.value })} />}
                {accident.downtimeHours != null && (
                  <p className="text-xs text-muted-foreground">
                    Простой: {Math.round(accident.downtimeHours)} ч
                    {accident.downtimeDays != null ? ` (${accident.downtimeDays} дн.)` : ""}
                  </p>
                )}
                <Input label="Эвакуатор, компания" value={repair.evacuationCompany} onChange={(e) => setRepair({ ...repair, evacuationCompany: e.target.value })} />
                <Input label="Телефон эвакуатора" value={repair.evacuationPhone} onChange={(e) => setRepair({ ...repair, evacuationPhone: e.target.value })} />
                <Input label="Адрес доставки" value={repair.evacuationAddress} onChange={(e) => setRepair({ ...repair, evacuationAddress: e.target.value })} />
                <Select label="Статус эвакуации" options={[{ value: "", label: "—" }, ...EVACUATION_STATUSES.map((s) => ({ value: s.value, label: s.label }))]} value={repair.evacuationStatus} onChange={(e) => setRepair({ ...repair, evacuationStatus: e.target.value })} />
                <Button size="sm" disabled={busy} onClick={() => patch(repair)}>
                  Сохранить ремонт
                </Button>
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ action: "complete_repair" })}>
                  Завершить ремонт и записать в сервисную книжку
                </Button>
              </>
            )}
            {accident.workOrder && (
              <p className="text-xs text-emerald-700">Сервисная книжка: заказ-наряд №{accident.workOrder.orderNumber}</p>
            )}
            <div>
              <div className="mb-1 text-xs font-semibold">Связанные проблемы</div>
              {accident.fleetProblems.map((p) => (
                <Link key={p.id} href={`/carrier/fleet/maintenance?id=${p.id}`} className="block text-xs text-brand hover:underline">
                  {p.number} · {p.title} · {p.status}
                </Link>
              ))}
              {canManage && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ action: "create_problems" })}>
                    Создать неисправности
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ action: "resolve_problems" })}>
                    Закрыть связанные проблемы
                  </Button>
                </div>
              )}
            </div>
            {canManage && (
              <div className="space-y-2 rounded-xl border border-border p-3">
                <div className="text-xs font-semibold">Склад: резерв и списание</div>
                <Select
                  options={[{ value: "", label: "Запчасть" }, ...(ctx?.parts || []).map((p) => ({ value: p.id, label: `${p.name} (${p.available} ${p.unit})` }))]}
                  value={partId}
                  onChange={(e) => setPartId(e.target.value)}
                />
                <Input value={partQty} onChange={(e) => setPartQty(e.target.value)} />
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy || !partId} onClick={() => patch({ action: "reserve_part", sparePartId: partId, quantity: Number(partQty) })}>
                    Резерв
                  </Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => patch({ action: "write_off_parts" })}>
                    Списать
                  </Button>
                </div>
                {accident.parts.map((p) => (
                  <div key={p.id} className="text-xs">
                    {p.sparePart.name} × {p.quantityReserved} · {p.status}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "finance" && canFinance && (
          <div className="space-y-3">
            <div className="rounded-xl border border-border p-3 text-xs">
              <div>Фактические расходы — {accident.actualExpenses != null ? formatCurrency(accident.actualExpenses) : "Нет данных"}</div>
              <div className="text-emerald-700">Получено от страховой — {moneyOrDash(accident.paidAmount)}</div>
              <div>Непокрытый ущерб — {moneyOrDash(accident.uncoveredDamage)}</div>
              <div className="mt-2">
                Покрытие ущерба — {coveragePercent(accident.paidAmount, accident.actualExpenses || accident.estimatedDamage).label}
                {(accident.actualExpenses || 0) <= 0 ? " · предварительно" : ""}
              </div>
            </div>
            {(accident.expenses || []).map((e) => (
              <div key={e.id} className="flex justify-between text-xs">
                <span>{e.title}</span>
                <span>{formatCurrency(e.amount)}</span>
              </div>
            ))}
            <Select options={ACCIDENT_EXPENSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))} value={expense.category} onChange={(e) => setExpense({ ...expense, category: e.target.value, title: getExpenseCategoryLabel(e.target.value) })} />
            <Input value={expense.amount} onChange={(e) => setExpense({ ...expense, amount: e.target.value })} placeholder="Сумма" />
            <Button size="sm" disabled={busy || !expense.amount} onClick={() => patch({ action: "expense", ...expense, amount: Number(expense.amount) })}>
              Добавить расход
            </Button>
            <p className="text-[11px] text-muted-foreground">Суммы автоматически попадают в расходы ТС. Долг водителю не создаётся при отказе страховой.</p>
            <Input value={debt.amount} onChange={(e) => setDebt({ ...debt, amount: e.target.value })} placeholder="Сумма долга водителю" />
            <Textarea value={debt.reason} onChange={(e) => setDebt({ ...debt, reason: e.target.value })} placeholder="Основание решения уполномоченного сотрудника" />
            <Button size="sm" variant="secondary" disabled={busy || !debt.reason.trim()} onClick={() => patch({ action: "driver_debt", amount: Number(debt.amount), reason: debt.reason })}>
              Зафиксировать долг водителю
            </Button>
            {accident.driverDebtAuthorName && (
              <p className="text-xs text-muted-foreground">
                Долг {formatCurrency(accident.driverDebtAmount || 0)} · {accident.driverDebtAuthorName}: {accident.driverDebtReason}
              </p>
            )}
          </div>
        )}

        {tab === "history" && (
          <ol className="space-y-3 border-l border-border pl-4 text-xs">
            {accident.statusLog.map((e) => (
              <li key={e.id} className="relative">
                <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand" />
                <div className="font-medium">{e.event}</div>
                <div className="text-muted-foreground">
                  {formatDateTime(e.createdAt)} · {e.createdBy || "система"}
                </div>
              </li>
            ))}
            {accident.audits.map((e) => (
              <li key={e.id} className="relative text-muted-foreground">
                <span className="absolute -left-[21px] top-1.5 h-2 w-2 rounded-full bg-muted-foreground/40" />
                {formatDateTime(e.createdAt)} · {e.actorName}: {e.action}
                {e.field ? ` · ${e.field}` : ""} {e.oldValue || e.newValue ? `(${e.oldValue || "—"} → ${e.newValue || "—"})` : ""}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function Row({ label, value }: { icon?: boolean; label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}

function ModLink({ href, icon: Icon, label }: { href: string; icon: typeof Truck; label: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2 py-1.5 text-[11px] hover:border-brand/40 hover:bg-brand/5">
      <Icon size={13} className="text-brand" />
      {label}
    </Link>
  );
}

function FileCatDrop({
  label,
  category,
  files,
  busy,
  onUpload,
  onMove,
}: {
  label: string;
  category: string;
  files: AccidentItem["files"];
  busy: boolean;
  onUpload: (list: FileList | null, category: string) => void;
  onMove: (id: string, category: string) => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const moveOptions = [...PHOTO_CATEGORIES, ...DOCUMENT_CATEGORIES.filter((d) => d.value !== "other")];
  return (
    <div
      className={cn("rounded-xl border p-2.5 text-xs", drag ? "border-brand bg-brand/5" : "border-border")}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        onUpload(e.dataTransfer.files, category);
      }}
    >
      <div className="mb-1 font-medium">{label}</div>
      <button
        type="button"
        disabled={busy}
        onClick={() => inputRef.current?.click()}
        className="w-full rounded-lg border border-dashed border-border px-2 py-3 text-[11px] text-muted-foreground hover:border-brand/40"
      >
        Перетащите файлы сюда или нажмите для выбора
      </button>
      <button
        type="button"
        disabled={busy}
        onClick={() => cameraRef.current?.click()}
        className="mt-1 w-full rounded-lg border border-dashed border-border px-2 py-1.5 text-[11px] text-muted-foreground hover:border-brand/40"
      >
        Снять фото с камеры
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCIDENT_ACCEPT}
        className="hidden"
        disabled={busy}
        onChange={(e) => {
          onUpload(e.target.files, category);
          e.target.value = "";
        }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        disabled={busy}
        onChange={(e) => {
          onUpload(e.target.files, category);
          e.target.value = "";
        }}
      />
      <ul className="mt-2 space-y-1">
        {files.map((f) => (
          <li key={f.id} className="flex items-center gap-2">
            <a href={`/api/accidents/files/${f.id}`} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-brand hover:underline">
              {f.fileName}
            </a>
            <select
              className="max-w-[8rem] rounded border border-border bg-surface px-1 py-0.5 text-[10px]"
              value={category}
              disabled={busy}
              onChange={(e) => onMove(f.id, e.target.value)}
              title="Переместить"
            >
              {moveOptions.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
    </div>
  );
}
