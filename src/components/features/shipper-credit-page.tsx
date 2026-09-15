"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge, Button, Card, Input, Select, StatCard, Textarea } from "@/components/ui";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";

const TYPE_LABELS: Record<string, string> = {
  permanent: "Постоянное увеличение лимита",
  temporary: "Временное увеличение лимита",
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
  company: { id: string; companyName: string };
  postpay: boolean;
  terms: {
    effectiveLimit: number;
    usedAmount: number;
    freeAmount: number | null;
    defermentDays: number;
    temporaryIncreaseAmount: number;
    temporaryIncreaseUntil: string | null;
  } | null;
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
    createdAt: string;
  }>;
};

export function ShipperCreditPage() {
  const searchParams = useSearchParams();
  const prefillOrderId = searchParams.get("orderId") || "";
  const [data, setData] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState<"permanent" | "temporary" | "deferment" | "one_off">(
    prefillOrderId ? "one_off" : "permanent"
  );
  const [increaseAmount, setIncreaseAmount] = useState("");
  const [defermentDays, setDefermentDays] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [selectedOrders, setSelectedOrders] = useState<string[]>(prefillOrderId ? [prefillOrderId] : []);
  const [note, setNote] = useState("");
  const [letter, setLetter] = useState<DropFile[]>([]);

  async function load() {
    const res = await fetch("/api/shipper-credit");
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Не удалось загрузить финансовый контур");
      return;
    }
    setData(json);
    setError("");
  }

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (!prefillOrderId) return;
    setType("one_off");
    setSelectedOrders((prev) => (prev.includes(prefillOrderId) ? prev : [...prev, prefillOrderId]));
  }, [prefillOrderId]);

  const awaitingIds = useMemo(() => new Set((data?.awaitingOrders || []).map((o) => o.id)), [data]);

  async function submit() {
    setSaving(true);
    setError("");
    const form = new FormData();
    form.set("type", type);
    if (type !== "deferment") form.set("increaseAmount", increaseAmount.replace(",", "."));
    if (type === "deferment") form.set("requestedDefermentDays", defermentDays);
    if (type === "temporary" || type === "one_off") form.set("validUntil", validUntil);
    if (type === "one_off") form.set("orderIds", JSON.stringify(selectedOrders));
    if (note.trim()) form.set("requesterNote", note.trim());
    const file = letter[0]?.file;
    if (file) form.set("letter", file);

    const res = await fetch("/api/shipper-credit/requests", { method: "POST", body: form });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || "Не удалось отправить запрос");
    } else {
      setIncreaseAmount("");
      setDefermentDays("");
      setNote("");
      setLetter([]);
      await load();
    }
    setSaving(false);
  }

  async function cancel(id: string) {
    setSaving(true);
    const res = await fetch(`/api/shipper-credit/requests/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel" }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) setError(json.error || "Не удалось отозвать запрос");
    else await load();
    setSaving(false);
  }

  if (!data) {
    return <p className="text-muted-foreground">{error || "Загрузка..."}</p>;
  }

  const terms = data.terms;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">РУСИНВЕСТ Финансы</h1>
        <p className="text-muted-foreground">
          Лимит постоплаты, резервы по заявкам и ближайшие платежи. Счета и акты — в разделе «Взаиморасчёты».
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Общий лимит" value={data.postpay ? formatCurrency(terms?.effectiveLimit || 0) : "не подключён"} />
        <StatCard title="Использовано / резерв" value={data.postpay ? formatCurrency(terms?.usedAmount || 0) : "—"} />
        <StatCard title="Свободный лимит" value={data.postpay ? formatCurrency(terms?.freeAmount || 0) : "—"} />
        <StatCard title="Отсрочка" value={data.postpay ? `${terms?.defermentDays || 0} дн.` : "—"} />
      </div>

      {terms?.temporaryIncreaseAmount ? (
        <p className="text-sm text-muted-foreground">
          Временное увеличение {formatCurrency(terms.temporaryIncreaseAmount)} действует до {formatDate(terms.temporaryIncreaseUntil)}.
        </p>
      ) : null}

      {data.obligations.overdueAmount > 0 && (
        <Card title="Просрочка">
          <p className="text-lg font-semibold text-red-600">{formatCurrency(data.obligations.overdueAmount)}</p>
        </Card>
      )}

      {data.awaitingOrders.length > 0 && (
        <Card title="Ожидает финансового решения">
          <p className="mb-3 text-sm text-muted-foreground">
            Эти заявки не видны перевозчикам. После одобрения лимита та же заявка будет допущена автоматически.
          </p>
          <ul className="space-y-2 text-sm">
            {data.awaitingOrders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/shipper/orders/${order.id}`} className="text-brand hover:underline">
                  {order.orderNumber}
                </Link>
                <span>{formatCurrency(order.ratePrice)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Ближайшие платежи">
        {data.obligations.nearestPayments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Нет открытых обязательств</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {data.obligations.nearestPayments.map((p) => (
              <li key={p.orderId} className="flex items-center justify-between gap-3">
                <Link href={`/shipper/orders/${p.orderId}`} className="text-brand hover:underline">
                  {p.orderNumber}
                </Link>
                <span>
                  {formatCurrency(p.debt)} · {formatDate(p.dueDate)}
                  {p.overdue ? <span className="ml-2 text-red-600">просрочено</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Отправить на согласование лимита">
        <p className="mb-4 text-sm text-muted-foreground">
          Гарантийное письмо — материал для рассмотрения, само по себе допуск к площадке не создаёт.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Тип запроса"
            value={type}
            onChange={(e) => setType(e.target.value as typeof type)}
            options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))}
          />
          {type !== "deferment" && (
            <Input label="Сумма, ₽" value={increaseAmount} onChange={(e) => setIncreaseAmount(e.target.value)} />
          )}
          {type === "deferment" && (
            <Input label="Запрашиваемая отсрочка, дн." value={defermentDays} onChange={(e) => setDefermentDays(e.target.value)} />
          )}
          {(type === "temporary" || type === "one_off") && (
            <Input label="Срок действия" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          )}
        </div>
        {type === "one_off" && (
          <div className="mt-3 space-y-2">
            <p className="text-sm font-medium">Заявки разового превышения</p>
            {data.awaitingOrders.map((order) => (
              <label key={order.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedOrders.includes(order.id)}
                  onChange={(e) =>
                    setSelectedOrders((prev) =>
                      e.target.checked ? [...prev, order.id] : prev.filter((id) => id !== order.id)
                    )
                  }
                />
                {order.orderNumber} · {formatCurrency(order.ratePrice)}
              </label>
            ))}
            {prefillOrderId && !awaitingIds.has(prefillOrderId) && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={selectedOrders.includes(prefillOrderId)} readOnly />
                Текущая заявка
              </label>
            )}
          </div>
        )}
        <div className="mt-3">
          <Textarea label="Комментарий" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="mt-3">
          <FileDropzone
            files={letter}
            onChange={setLetter}
            multiple={false}
            accept="application/pdf,image/jpeg,image/png,.doc,.docx"
            label="Гарантийное письмо (PDF, изображение или Word)"
          />
        </div>
        <div className="mt-4">
          <Button onClick={submit} disabled={saving}>
            {saving ? "Отправка…" : "Отправить на согласование лимита"}
          </Button>
        </div>
      </Card>

      <Card title="История запросов">
        <div className="space-y-3">
          {data.requests.map((req) => (
            <div key={req.id} className="rounded-xl border border-border p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge status={req.status} label={REQUEST_STATUS[req.status] || req.status} />
                <span className="font-medium">{TYPE_LABELS[req.type] || req.type}</span>
                {req.increaseAmount != null && <span>{formatCurrency(req.increaseAmount)}</span>}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{formatDateTime(req.createdAt)}</p>
              {req.hasLetter && (
                <a href={`/api/shipper-credit/requests/${req.id}/letter`} className="mt-2 inline-block text-brand hover:underline">
                  Гарантийное письмо{req.letterFileName ? `: ${req.letterFileName}` : ""}
                </a>
              )}
              {req.decisionReason && <p className="mt-2 text-muted-foreground">{req.decisionReason}</p>}
              {req.status === "pending" && (
                <Button className="mt-3" size="sm" variant="secondary" disabled={saving} onClick={() => cancel(req.id)}>
                  Отозвать
                </Button>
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
