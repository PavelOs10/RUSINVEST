"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, Input, Select, StatCard, Textarea } from "@/components/ui";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  permanent: "Постоянное увеличение",
  temporary: "Временное увеличение",
  deferment: "Изменение отсрочки",
  one_off: "Разовое превышение",
};

const REQUEST_STATUS: Record<string, string> = {
  pending: "На рассмотрении",
  approved: "Одобрено",
  rejected: "Отклонено",
  cancelled: "Отозвано",
};

type Snapshot = {
  company: { id: string; companyName: string; inn: string | null };
  postpay: boolean;
  terms: {
    limitAmount: number;
    effectiveLimit: number;
    defermentDays: number;
    usedAmount: number;
    freeAmount: number | null;
    temporaryIncreaseAmount: number;
    temporaryIncreaseUntil: string | null;
    status: string;
    note: string | null;
    validFrom: string | null;
    validTo: string | null;
  } | null;
  policy?: { dispatcherMaxApproveAmount: number | null };
  obligations: {
    overdueAmount: number;
    outstanding: number;
    nearestPayments: Array<{
      orderId: string;
      orderNumber: string;
      dueDate: string | null;
      debt: number;
      overdue: boolean;
    }>;
  };
  awaitingOrders: Array<{ id: string; orderNumber: string; ratePrice: number }>;
  reservations: Array<{ id: string; orderId: string; orderNumber: string; amount: number }>;
  requests: Array<{
    id: string;
    type: string;
    status: string;
    increaseAmount: number | null;
    requestedDefermentDays: number | null;
    validUntil: string | null;
    orderIds: string[];
    requesterNote: string | null;
    decisionReason: string | null;
    hasLetter: boolean;
    letterFileName: string | null;
    requestedBy: { fullName: string };
    decidedBy: { fullName: string } | null;
    decidedAt: string | null;
    createdAt: string;
  }>;
};

function toDateInput(value: string | null | undefined) {
  if (!value) return "";
  return value.slice(0, 10);
}

export function AdminShipperTermsDetail({ companyId, role }: { companyId: string; role: string }) {
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [limitAmount, setLimitAmount] = useState("");
  const [defermentDays, setDefermentDays] = useState("0");
  const [status, setStatus] = useState("active");
  const [note, setNote] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [decisionReason, setDecisionReason] = useState<Record<string, string>>({});
  const canSetTerms = role === "admin";

  async function load() {
    const res = await fetch(`/api/shipper-credit?companyId=${encodeURIComponent(companyId)}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Не удалось загрузить карточку");
      return;
    }
    setData(json);
    setLimitAmount(json.terms ? String(json.terms.limitAmount) : "");
    setDefermentDays(json.terms ? String(json.terms.defermentDays) : "0");
    setStatus(json.terms?.status || "active");
    setNote(json.terms?.note || "");
    setValidFrom(toDateInput(json.terms?.validFrom));
    setValidTo(toDateInput(json.terms?.validTo));
    setError("");
  }

  useEffect(() => {
    load();
  }, [companyId]);

  async function saveTerms() {
    setSaving(true);
    setError("");
    const res = await fetch(`/api/shipper-credit/${companyId}/terms`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        limitAmount: Number(limitAmount.replace(",", ".")),
        defermentDays: Number(defermentDays),
        status,
        note,
        validFrom: validFrom || null,
        validTo: validTo || null,
      }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setError(json.error || "Не удалось сохранить условия");
    else await load();
    setSaving(false);
  }

  async function decide(id: string, approve: boolean) {
    setSaving(true);
    setError("");
    const res = await fetch(`/api/shipper-credit/requests/${id}/decide`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ approve, decisionReason: decisionReason[id] || "" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setError(json.error || "Не удалось принять решение");
    else await load();
    setSaving(false);
  }

  if (!data) {
    return <p className="text-muted-foreground">{error || "Загрузка..."}</p>;
  }

  const terms = data.terms;
  const threshold = data.policy?.dispatcherMaxApproveAmount;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/shipper-terms" className="text-sm text-brand hover:underline">
          ← Все заказчики
        </Link>
        <h1 className="mt-2 text-2xl font-bold">{data.company.companyName}</h1>
        <p className="text-muted-foreground">{data.company.inn || "ИНН не указан"}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Лимит" value={data.postpay ? formatCurrency(terms?.effectiveLimit || 0) : "не постоплата"} />
        <StatCard title="Зарезервировано" value={data.postpay ? formatCurrency(terms?.usedAmount || 0) : "—"} />
        <StatCard title="Свободно" value={data.postpay ? formatCurrency(terms?.freeAmount || 0) : "—"} />
        <StatCard
          title="Просрочка"
          value={formatCurrency(data.obligations.overdueAmount)}
          trend={data.obligations.overdueAmount > 0 ? "down" : "neutral"}
        />
      </div>

      {threshold == null && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Порог полномочий диспетчера не задан — одобрять запросы может только администратор.
        </p>
      )}

      <Card title="Базовые условия">
        <p className="mb-4 text-sm text-muted-foreground">
          Гарантийное письмо само по себе допуск не создаёт. Включение постоплаты не резервирует уже допущенные заявки задним числом.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Input label="Лимит, ₽" value={limitAmount} onChange={(e) => setLimitAmount(e.target.value)} disabled={!canSetTerms} />
          <Input label="Отсрочка, календарных дней" value={defermentDays} onChange={(e) => setDefermentDays(e.target.value)} disabled={!canSetTerms} />
          <Select
            label="Статус"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            disabled={!canSetTerms}
            options={[
              { value: "active", label: "Активны" },
              { value: "inactive", label: "Неактивны" },
            ]}
          />
          <Input label="Комментарий" value={note} onChange={(e) => setNote(e.target.value)} disabled={!canSetTerms} />
          <Input label="Действует с" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} disabled={!canSetTerms} />
          <Input label="Действует по" type="date" value={validTo} onChange={(e) => setValidTo(e.target.value)} disabled={!canSetTerms} />
        </div>
        {terms?.temporaryIncreaseAmount ? (
          <p className="mt-3 text-sm">
            Временное увеличение: {formatCurrency(terms.temporaryIncreaseAmount)} до {formatDate(terms.temporaryIncreaseUntil)}
          </p>
        ) : null}
        {canSetTerms && (
          <div className="mt-4">
            <Button onClick={saveTerms} disabled={saving}>
              {saving ? "Сохранение…" : "Сохранить условия"}
            </Button>
          </div>
        )}
      </Card>

      {data.awaitingOrders.length > 0 && (
        <Card title="Заявки, ожидающие финансового решения">
          <ul className="space-y-2 text-sm">
            {data.awaitingOrders.map((order) => (
              <li key={order.id} className="flex items-center justify-between gap-3">
                <Link href={`/dispatcher/orders/${order.id}`} className="text-brand hover:underline">
                  {order.orderNumber}
                </Link>
                <span>{formatCurrency(order.ratePrice)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.reservations.length > 0 && (
        <Card title="Активные резервы">
          <ul className="space-y-2 text-sm">
            {data.reservations.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span>{r.orderNumber}</span>
                <span>{formatCurrency(r.amount)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {data.obligations.nearestPayments.length > 0 && (
        <Card title="Ближайшие платежи">
          <ul className="space-y-2 text-sm">
            {data.obligations.nearestPayments.map((p) => (
              <li key={p.orderId} className="flex items-center justify-between gap-3">
                <span>
                  {p.orderNumber}
                  {p.overdue ? <Badge status="overdue" label="просрочка" /> : null}
                </span>
                <span>
                  {formatCurrency(p.debt)} · {formatDate(p.dueDate)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Запросы изменения условий">
        <div className="space-y-4">
          {data.requests.map((req) => (
            <div key={req.id} className="rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge status={req.status} label={REQUEST_STATUS[req.status] || req.status} />
                <span className="font-medium">{TYPE_LABELS[req.type] || req.type}</span>
                {req.increaseAmount != null && <span>{formatCurrency(req.increaseAmount)}</span>}
                {req.requestedDefermentDays != null && <span>{req.requestedDefermentDays} дн.</span>}
                {req.validUntil && <span>до {formatDate(req.validUntil)}</span>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {req.requestedBy.fullName} · {formatDateTime(req.createdAt)}
                {req.orderIds.length ? ` · заявки: ${req.orderIds.length}` : ""}
              </p>
              {req.requesterNote && <p className="mt-2 text-sm">{req.requesterNote}</p>}
              {req.hasLetter && (
                <a
                  href={`/api/shipper-credit/requests/${req.id}/letter`}
                  className="mt-2 inline-block text-sm text-brand hover:underline"
                >
                  Скачать гарантийное письмо{req.letterFileName ? ` (${req.letterFileName})` : ""}
                </a>
              )}
              {req.status === "pending" && (
                <div className="mt-3 space-y-2">
                  <Textarea
                    label="Комментарий к решению"
                    value={decisionReason[req.id] || ""}
                    onChange={(e) => setDecisionReason((prev) => ({ ...prev, [req.id]: e.target.value }))}
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => decide(req.id, true)} disabled={saving}>
                      Одобрить
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => decide(req.id, false)} disabled={saving}>
                      Отклонить
                    </Button>
                  </div>
                </div>
              )}
              {req.decisionReason && req.status !== "pending" && (
                <p className="mt-2 text-sm text-muted-foreground">{req.decisionReason}</p>
              )}
            </div>
          ))}
          {data.requests.length === 0 && <p className="text-sm text-muted-foreground">Запросов пока нет</p>}
        </div>
      </Card>

      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
