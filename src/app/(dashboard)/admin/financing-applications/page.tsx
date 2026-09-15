"use client";

import { useCallback, useEffect, useState } from "react";
import { MessageSquare, CheckCircle, XCircle, Clock, Landmark } from "lucide-react";
import { Button, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { FINANCING_KINDS, labelFrom } from "@/lib/fleet-module-options";
import {
  FINANCING_STAGE_LABELS,
  FINANCING_STATUS_LABELS,
  financingStageLabel,
} from "@/lib/financing-status";
import { formatTermMonths, readBusinessPayload } from "@/lib/business-financing";
import { AdminFinancingPartnersModal } from "@/components/features/admin-financing-partners-modal";

type Application = {
  id: string;
  kind: string;
  status: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  amount: number | null;
  termMonths: number | null;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  city: string | null;
  notes: string | null;
  adminComment: string | null;
  approvedAmount?: number | null;
  payloadJson?: unknown;
  createdAt: string;
  company?: { companyName: string } | null;
  leasingOffer?: { title: string } | null;
};

const STATUS_LABELS = FINANCING_STATUS_LABELS;

const KIND_LABELS: Record<string, string> = {
  ...Object.fromEntries(FINANCING_KINDS.map((k) => [k.value, k.label])),
  fleet: "Парк",
};

function StatusBadge({ status, stage }: { status: string; stage?: string | null }) {
  const colors: Record<string, string> = {
    active: "bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-400",
    in_review: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400",
    needs_data: "bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-400",
    terms_received: "bg-cyan-100 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400",
    approved: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
    completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400",
    rejected: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400",
    cancelled: "bg-slate-100 text-slate-500 dark:bg-slate-500/15",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${colors[status] ?? colors.active}`}>
      {financingStageLabel(status, stage) || STATUS_LABELS[status] || status}
    </span>
  );
}

export default function AdminFinancingApplicationsPage() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [selected, setSelected] = useState<Application | null>(null);
  const [comment, setComment] = useState("");
  const [approvedAmount, setApprovedAmount] = useState("");
  const [repayAmount, setRepayAmount] = useState("");
  const [repayments, setRepayments] = useState<Array<{ id: string; amount: number; sourceType: string; occurredAt: string }>>([]);
  const [newStatus, setNewStatus] = useState("");
  const [newStage, setNewStage] = useState("");
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState("");
  const [partnersOpen, setPartnersOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/financing-applications?admin=1");
    const json = await res.json();
    setApps(json.applications ?? []);
  }, []);

  useEffect(() => { load(); }, [load]);

  function openApp(a: Application) {
    setSelected(a);
    setComment(a.adminComment ?? "");
    setApprovedAmount(a.approvedAmount != null ? String(a.approvedAmount) : "");
    setRepayAmount("");
    fetch(`/api/financing-applications/${a.id}/repayments`)
      .then((r) => r.json())
      .then((d) => setRepayments(d.repayments || []))
      .catch(() => setRepayments([]));
    setNewStatus(a.status);
    setNewStage(readBusinessPayload(a.payloadJson)?.stage ?? "");
  }

  async function saveResponse() {
    if (!selected) return;
    setSaving(true);
    const res = await fetch(`/api/financing-applications/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        status: newStatus,
        stage: newStage || null,
        adminComment: comment,
        approvedAmount: approvedAmount === "" ? null : Number(approvedAmount.replace(",", ".")),
      }),
    });
    setSaving(false);
    if (res.ok) { setSelected(null); load(); }
    else alert((await res.json()).error || "Ошибка");
  }

  const filtered = apps?.filter((a) => !filterStatus || a.status === filterStatus) ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Заявки на финансирование</h1>
          <p className="text-sm text-muted-foreground">Просмотр заявок от перевозчиков и ответы</p>
        </div>
        <Button variant="secondary" type="button" onClick={() => setPartnersOpen(true)}>
          <Landmark size={16} /> Финансовые партнёры
        </Button>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { value: "", label: "Все" },
          { value: "active", label: "Новые" },
          { value: "in_review", label: "Проверка РУСИНВЕСТ" },
          { value: "needs_data", label: "Требуются данные" },
          { value: "terms_received", label: "Предложение получено" },
          { value: "approved", label: "Одобрены" },
          { value: "rejected", label: "Отказаны" },
          { value: "completed", label: "Средства предоставлены" },
        ].map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setFilterStatus(opt.value)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${filterStatus === opt.value ? "bg-brand text-white" : "border border-border bg-surface hover:bg-surface-hover"}`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {apps === null ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <EmptyState icon="📨" title="Нет заявок" description="Заявки от перевозчиков появятся здесь" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated">
              <tr>
                {["Дата", "Тип", "Компания", "Контакт", "Сумма", "Статус", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left font-medium text-muted-foreground">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr key={a.id} className="border-b border-border/50 last:border-0 hover:bg-surface-hover cursor-pointer" onClick={() => openApp(a)}>
                  <td className="px-4 py-3 text-muted-foreground">{formatDateTime(a.createdAt)}</td>
                  <td className="px-4 py-3 font-medium">{KIND_LABELS[a.kind] ?? labelFrom(FINANCING_KINDS, a.kind)}</td>
                  <td className="px-4 py-3">{a.company?.companyName ?? "—"}</td>
                  <td className="px-4 py-3">
                    <div>{a.contactName ?? "—"}</div>
                    {a.contactPhone && <div className="text-xs text-muted-foreground">{a.contactPhone}</div>}
                  </td>
                  <td className="px-4 py-3">{a.amount != null ? formatCurrency(a.amount) : "—"}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={a.status} stage={readBusinessPayload(a.payloadJson)?.stage} />
                  </td>
                  <td className="px-4 py-3">
                    <button type="button" className="rounded-lg p-1.5 hover:bg-surface-hover">
                      <MessageSquare size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <ResizableModal
          open={!!selected}
          onClose={() => setSelected(null)}
          title="Заявка на финансирование"
          storageKey="admin-fin-app"
          footer={
            <>
              <Button variant="secondary" onClick={() => setSelected(null)}>Закрыть</Button>
              <Button onClick={saveResponse} disabled={saving}>Сохранить ответ</Button>
            </>
          }
        >
          <div className="space-y-4">
            <Card className="bg-surface-elevated">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Тип:</span> <span className="font-medium">{KIND_LABELS[selected.kind] ?? selected.kind}</span></div>
                <div><span className="text-muted-foreground">Дата:</span> <span>{formatDateTime(selected.createdAt)}</span></div>
                {selected.contactName && <div><span className="text-muted-foreground">Контакт:</span> <span>{selected.contactName}</span></div>}
                {selected.contactPhone && <div><span className="text-muted-foreground">Телефон:</span> <span>{selected.contactPhone}</span></div>}
                {selected.contactEmail && <div className="col-span-2"><span className="text-muted-foreground">E-mail:</span> <span>{selected.contactEmail}</span></div>}
                {selected.amount != null && <div><span className="text-muted-foreground">Сумма:</span> <span className="font-medium">{formatCurrency(selected.amount)}</span></div>}
                {selected.termMonths && <div><span className="text-muted-foreground">Срок:</span> <span>{formatTermMonths(selected.termMonths)}</span></div>}
                {(selected.vehicleBrand || selected.vehicleModel) && (
                  <div className="col-span-2"><span className="text-muted-foreground">ТС:</span> <span>{[selected.vehicleBrand, selected.vehicleModel].filter(Boolean).join(" ")}</span></div>
                )}
                {selected.city && <div><span className="text-muted-foreground">Город:</span> <span>{selected.city}</span></div>}
                {selected.leasingOffer && <div className="col-span-2"><span className="text-muted-foreground">Предложение:</span> <span>{selected.leasingOffer.title}</span></div>}
                {selected.notes && <div className="col-span-2"><span className="text-muted-foreground">Примечание:</span> <span>{selected.notes}</span></div>}
                {(() => {
                  const payload = readBusinessPayload(selected.payloadJson);
                  if (!payload) return null;
                  return (
                    <>
                      {payload.applicationNumber && (
                        <div><span className="text-muted-foreground">Номер:</span> <span className="font-medium">{payload.applicationNumber}</span></div>
                      )}
                      {payload.monthlyPayment != null && (
                        <div><span className="text-muted-foreground">Платёж (расчёт):</span> <span>{formatCurrency(payload.monthlyPayment)}</span></div>
                      )}
                      {payload.annualRatePercent != null && (
                        <div><span className="text-muted-foreground">Ставка:</span> <span>{payload.annualRatePercent}% годовых</span></div>
                      )}
                      {payload.totalRepay != null && (
                        <div><span className="text-muted-foreground">К возврату:</span> <span>{formatCurrency(payload.totalRepay)}</span></div>
                      )}
                      <div className="col-span-2 text-xs text-muted-foreground">
                        Синхронизация с партнёром: {payload.partnerSyncStatus === "none" || !payload.partnerSyncStatus
                          ? "не отправлялась (ручная обработка)"
                          : payload.partnerSyncStatus}
                        {payload.partnerExternalId ? ` · ID ${payload.partnerExternalId}` : ""}
                        {payload.requiresIndividualApproval ? " · требуется индивидуальное согласование" : ""}
                      </div>
                    </>
                  );
                })()}
              </div>
            </Card>

            <div>
              <label className="mb-1 block text-sm font-medium">Статус</label>
              <div className="flex flex-wrap gap-2">
                {[
                  { value: "active", label: "Новая", icon: <Clock size={14} /> },
                  { value: "in_review", label: "Проверка РУСИНВЕСТ", icon: <Clock size={14} /> },
                  { value: "needs_data", label: "Требуются данные", icon: <Clock size={14} /> },
                  { value: "terms_received", label: "Предложение получено", icon: <CheckCircle size={14} /> },
                  { value: "approved", label: "Одобрить", icon: <CheckCircle size={14} /> },
                  { value: "rejected", label: "Отказать", icon: <XCircle size={14} /> },
                  { value: "completed", label: "Средства предоставлены", icon: <CheckCircle size={14} /> },
                ].map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setNewStatus(opt.value)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium border transition-colors ${newStatus === opt.value ? "border-brand bg-brand/10 text-brand" : "border-border bg-surface hover:bg-surface-hover"}`}
                  >
                    {opt.icon}{opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Этап для перевозчика</label>
              <select
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                value={newStage}
                onChange={(e) => setNewStage(e.target.value)}
              >
                <option value="">По статусу</option>
                {Object.entries(FINANCING_STAGE_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">Одобренная сумма (из условий продукта, можно меньше запрошенной)</label>
              <input
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                value={approvedAmount}
                onChange={(e) => setApprovedAmount(e.target.value)}
                placeholder="Не придумывайте ставку — только утверждённые условия"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Комментарий администратора</label>
              <textarea
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm min-h-[100px] resize-y"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Ответ для перевозчика, условия, запрашиваемые документы..."
              />
            </div>
            <div>
              <p className="mb-1 text-sm font-medium">Погашения (след до этой заявки)</p>
              <ul className="mb-2 space-y-1 text-xs text-muted-foreground">
                {repayments.length === 0 ? <li>Пока нет записей</li> : repayments.map((r) => (
                  <li key={r.id}>{formatDateTime(r.occurredAt)} · {formatCurrency(Number(r.amount))} · {r.sourceType}</li>
                ))}
              </ul>
              <div className="flex gap-2">
                <input
                  className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  placeholder="Сумма погашения"
                  value={repayAmount}
                  onChange={(e) => setRepayAmount(e.target.value)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  onClick={async () => {
                    if (!selected || !repayAmount) return;
                    const res = await fetch(`/api/financing-applications/${selected.id}/repayments`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ amount: Number(repayAmount.replace(",", ".")), sourceType: "manual" }),
                    });
                    if (!res.ok) {
                      alert((await res.json()).error || "Ошибка");
                      return;
                    }
                    setRepayAmount("");
                    const data = await (await fetch(`/api/financing-applications/${selected.id}/repayments`)).json();
                    setRepayments(data.repayments || []);
                  }}
                >
                  Записать
                </Button>
              </div>
            </div>
          </div>
        </ResizableModal>
      )}
      <AdminFinancingPartnersModal open={partnersOpen} onClose={() => setPartnersOpen(false)} />
    </div>
  );
}
