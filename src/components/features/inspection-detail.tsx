"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Ban,
  CheckCircle2,
  Download,
  GitCompare,
  MapPin,
  Wrench,
} from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { cn, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { formatDurationSec, formatKm, itemResultLabel } from "@/lib/inspection-options";

export type InspectionDetailData = {
  id: string;
  number: string | null;
  title: string;
  typeLabel: string;
  result: string;
  resultLabel: string;
  lifecycle: string;
  assignmentStatusLabel?: string | null;
  dueAt?: string | null;
  performedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  durationSec: number | null;
  odometerKm: number | null;
  odometerManual: boolean;
  geoLat: number | null;
  geoLng: number | null;
  confirmationText: string | null;
  notes: string | null;
  cancelReason: string | null;
  checkedCount: number;
  totalCount: number;
  okCount: number;
  remarksCount: number;
  criticalCount: number;
  vehicle: { id: string; truckNumber: string; title: string } | null;
  trailer: { id: string; truckNumber: string; title: string } | null;
  driver: { fullName: string } | null;
  performedByName: string | null;
  trip: { id: string; number?: string | null; route?: string | null } | null;
  items: Array<{
    id: string;
    groupLabel: string;
    label: string;
    result: string;
    note: string | null;
    tireId: string | null;
    wheelPositionLabel?: string | null;
    treadDepthMm: number | null;
    pressureBar: number | null;
    problem: { id: string; number: string; title: string; operationBan?: boolean } | null;
    photos: Array<{ id: string; url: string; fileName: string }>;
  }>;
  problems: Array<{ id: string; number: string; title: string; status: string; operationBan: boolean }>;
  audits: Array<{ id: string; action: string; field: string | null; oldValue: string | null; newValue: string | null; reason: string | null; actorName: string; createdAt: string }>;
};

const TONE: Record<string, string> = {
  ok: "text-emerald-700 bg-emerald-50 border-emerald-200",
  remark: "text-amber-800 bg-amber-50 border-amber-200",
  critical: "text-red-700 bg-red-50 border-red-200",
  pending: "text-slate-600 bg-slate-50 border-slate-200",
};

export function InspectionDetail({
  inspection,
  canAdmin,
  onClose,
  onChanged,
}: {
  inspection: InspectionDetailData;
  canAdmin: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [compare, setCompare] = useState<null | { diffs: Array<{ label: string; from: string; to: string; kind: string }> }>(null);
  const [amend, setAmend] = useState<{ itemId: string; result: string; note: string; reason: string } | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [busy, setBusy] = useState("");
  const [warehouse, setWarehouse] = useState<Array<{ id: string; number: string; size?: string; model?: string; manufacturer?: string; status: string }>>([]);

  async function loadCompare() {
    const res = await fetch(`/api/driver-inspections/${inspection.id}?compare=1`);
    const json = await res.json();
    if (res.ok) setCompare({ diffs: json.diffs || [] });
  }

  async function run(action: string, extra?: Record<string, unknown>) {
    setBusy(action);
    const res = await fetch(`/api/driver-inspections/${inspection.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...extra }),
    });
    setBusy("");
    if (res.ok) onChanged();
    else {
      const json = await res.json();
      alert(json.error || "Ошибка");
    }
  }

  return (
    <ResizableModal
      open
      onClose={onClose}
      title={inspection.number ? `Осмотр ${inspection.number.replace(/^INS-0+/, "№")}` : inspection.title}
      subtitle={inspection.title}
      storageKey="inspection-detail-v2"
      defaultWidthRatio={0.48}
      defaultHeightRatio={0.72}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Закрыть
          </Button>
          <a href={`/api/driver-inspections/${inspection.id}?pdf=1`} target="_blank" rel="noreferrer">
            <Button variant="secondary">
              <Download size={14} /> PDF
            </Button>
          </a>
        </>
      }
    >
      <div className="space-y-5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONE[inspection.result] || TONE.ok)}>
            {inspection.resultLabel}
          </span>
          {inspection.assignmentStatusLabel && (
            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-semibold">
              {inspection.assignmentStatusLabel}
            </span>
          )}
          {inspection.number && <span className="text-muted-foreground">{inspection.number}</span>}
          <span className="text-muted-foreground">{inspection.typeLabel}</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Info label="Дата" value={formatDateTime(inspection.performedAt)} />
          <Info label="Выполнить до" value={inspection.dueAt ? formatDateTime(inspection.dueAt) : "—"} />
          <Info label="Начало" value={inspection.startedAt ? formatDateTime(inspection.startedAt) : "—"} />
          <Info label="Завершение" value={inspection.completedAt ? formatDateTime(inspection.completedAt) : "—"} />
          <Info label="Длительность" value={formatDurationSec(inspection.durationSec)} />
          <Info label="ТС" value={inspection.vehicle ? `${inspection.vehicle.title}` : "—"} />
          <Info label="Прицеп" value={inspection.trailer ? maskPlateRu(inspection.trailer.truckNumber) : "—"} />
          <Info label="Водитель" value={inspection.performedByName || inspection.driver?.fullName || "—"} />
          <Info
            label="Пробег"
            value={`${formatKm(inspection.odometerKm)}${inspection.odometerManual ? " · внесено вручную" : ""}`}
          />
          <Info label="Рейс" value={inspection.trip?.number || inspection.trip?.route || "—"} />
          <div>
            <div className="text-xs text-muted-foreground">Координаты</div>
            {inspection.geoLat != null && inspection.geoLng != null ? (
              <a
                className="inline-flex items-center gap-1 text-brand hover:underline"
                href={`https://yandex.ru/maps/?pt=${inspection.geoLng},${inspection.geoLat}&z=16`}
                target="_blank"
                rel="noreferrer"
              >
                <MapPin size={12} /> {inspection.geoLat.toFixed(4)}, {inspection.geoLng.toFixed(4)}
              </a>
            ) : (
              "—"
            )}
          </div>
        </div>
        <div className="grid grid-cols-4 gap-2 rounded-2xl bg-surface-hover/50 p-3 text-center">
          <Stat n={`${inspection.checkedCount}/${inspection.totalCount}`} l="Проверено" />
          <Stat n={inspection.okCount} l="В норме" className="text-emerald-700" />
          <Stat n={inspection.remarksCount} l="Замечаний" className="text-amber-700" />
          <Stat n={inspection.criticalCount} l="Критических" className="text-red-700" />
        </div>
        {inspection.confirmationText && (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-emerald-800">
            <CheckCircle2 size={14} className="mr-1 inline" /> {inspection.confirmationText}
          </p>
        )}

        <div>
          <div className="mb-2 flex items-center justify-between">
            <h3 className="font-semibold">Чек-лист</h3>
            <Button size="sm" variant="secondary" onClick={loadCompare}>
              <GitCompare size={14} /> Сравнить с предыдущим
            </Button>
          </div>
          {compare && (
            <div className="mb-3 rounded-xl border border-border p-3">
              <p className="mb-2 text-xs font-medium text-muted-foreground">Изменения относительно прошлого осмотра</p>
              {compare.diffs.length === 0 ? (
                <p className="text-sm text-muted-foreground">Расхождений нет</p>
              ) : (
                <ul className="space-y-1">
                  {compare.diffs.map((d) => (
                    <li key={d.label} className="text-sm">
                      <span className="font-medium">{d.label}:</span> {itemResultLabel(d.from)} → {itemResultLabel(d.to)}
                      {d.kind === "new_remark" && <span className="ml-1 text-amber-700">новое замечание</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <div className="space-y-2">
            {inspection.items.map((item, idx) => (
              <div key={item.id} className={cn("rounded-xl border p-3", TONE[item.result] || TONE.pending, idx % 2 === 1 && "bg-surface-hover/20")}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[11px] uppercase tracking-wide opacity-70">{item.groupLabel}</div>
                    <div className="font-medium">{item.label}</div>
                    <div className="text-xs">{itemResultLabel(item.result)}</div>
                    {item.note && <p className="mt-1 text-sm">{item.note}</p>}
                    {(item.wheelPositionLabel || item.treadDepthMm != null) && (
                      <p className="mt-1 text-xs opacity-80">
                        {item.wheelPositionLabel}
                        {item.treadDepthMm != null ? ` · протектор ${item.treadDepthMm} мм` : ""}
                        {item.pressureBar != null ? ` · ${item.pressureBar} бар` : ""}
                      </p>
                    )}
                  </div>
                  {canAdmin && inspection.lifecycle === "completed" && (
                    <Button size="sm" variant="ghost" onClick={() => setAmend({ itemId: item.id, result: item.result, note: item.note || "", reason: "" })}>
                      Исправить
                    </Button>
                  )}
                </div>
                {item.photos.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {item.photos.map((p) => (
                      <a key={p.id} href={p.url} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.url} alt="" className="h-20 w-20 rounded-lg object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                {item.problem && (
                  <Link className="mt-2 inline-flex items-center gap-1 text-brand hover:underline" href={`/carrier/fleet/maintenance?id=${item.problem.id}`}>
                    Проблема {item.problem.number}
                    {item.problem.operationBan ? " · запрет эксплуатации" : ""}
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>

        {inspection.problems.length > 0 && (
          <div>
            <h3 className="mb-2 font-semibold">Связанные проблемы</h3>
            <div className="space-y-1">
              {inspection.problems.map((p) => (
                <Link key={p.id} href={`/carrier/fleet/maintenance?id=${p.id}`} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 hover:border-brand/40">
                  <span>
                    {p.number} · {p.title}
                  </span>
                  {p.operationBan && (
                    <span className="inline-flex items-center gap-1 text-xs text-red-700">
                      <Ban size={12} /> Запрет
                    </span>
                  )}
                </Link>
              ))}
            </div>
          </div>
        )}

        {canAdmin && inspection.lifecycle === "completed" && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy === "service_task"}
              onClick={() => run("service_task", { taskName: `По осмотру ${inspection.number || ""}` })}
            >
              <Wrench size={14} /> Сервисная задача
            </Button>
            {inspection.items.some((i) => i.tireId || i.wheelPositionLabel) && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy === "warehouse_tires"}
                onClick={async () => {
                  const tireItem = inspection.items.find((i) => i.tireId || i.wheelPositionLabel);
                  if (!tireItem) return;
                  setBusy("warehouse_tires");
                  const res = await fetch(`/api/driver-inspections/${inspection.id}`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "warehouse_tires", itemId: tireItem.id }),
                  });
                  const json = await res.json();
                  setBusy("");
                  if (res.ok) setWarehouse(json.tires || []);
                  else alert(json.error || "Не удалось загрузить склад");
                }}
              >
                Шины на складе
              </Button>
            )}
          </div>
        )}
        {warehouse.length > 0 && (
          <div className="rounded-xl border border-border p-3 text-sm">
            <p className="mb-2 font-medium">Подходящие шины на складе</p>
            <ul className="space-y-1">
              {warehouse.map((t) => (
                <li key={t.id}>
                  <Link className="text-brand hover:underline" href="/carrier/fleet/tires">
                    {t.number}
                    {t.size ? ` · ${t.size}` : ""}
                    {t.manufacturer ? ` · ${t.manufacturer}` : ""} {t.model || ""}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        )}

        {inspection.audits.length > 0 && (
          <div>
            <h3 className="mb-2 font-semibold">Журнал изменений</h3>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {inspection.audits.map((a) => (
                <li key={a.id}>
                  {formatDateTime(a.createdAt)} · {a.actorName} · {a.action}
                  {a.field ? ` · ${a.field}` : ""} {a.oldValue ? `${a.oldValue} → ${a.newValue}` : ""}
                  {a.reason ? ` (${a.reason})` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        {canAdmin && inspection.lifecycle !== "cancelled" && (
          <div className="rounded-xl border border-red-200 p-3">
            <p className="mb-2 text-xs text-muted-foreground">Аннулирование сохраняет запись и причину. Полное удаление недоступно.</p>
            <div className="flex gap-2">
              <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} placeholder="Причина аннулирования" />
              <Button variant="danger" size="sm" disabled={!cancelReason.trim() || busy === "cancel"} onClick={() => run("cancel", { reason: cancelReason })}>
                Аннулировать
              </Button>
            </div>
          </div>
        )}
        {inspection.lifecycle === "cancelled" && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-slate-700">
            Аннулирован: {inspection.cancelReason}
          </p>
        )}
      </div>

      {amend && (
        <div className="mt-4 space-y-2 rounded-xl border border-border p-3">
          <p className="text-sm font-medium">Исправление пункта</p>
          <Textarea label="Новое описание" value={amend.note} onChange={(e) => setAmend({ ...amend, note: e.target.value })} />
          <Input label="Причина" value={amend.reason} onChange={(e) => setAmend({ ...amend, reason: e.target.value })} />
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setAmend(null)}>
              Отмена
            </Button>
            <Button
              disabled={!amend.reason.trim()}
              onClick={async () => {
                await run("amend", amend);
                setAmend(null);
              }}
            >
              Сохранить исправление
            </Button>
          </div>
        </div>
      )}
    </ResizableModal>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function Stat({ n, l, className }: { n: string | number; l: string; className?: string }) {
  return (
    <div>
      <div className={cn("text-lg font-bold", className)}>{n}</div>
      <div className="text-[11px] text-muted-foreground">{l}</div>
    </div>
  );
}
