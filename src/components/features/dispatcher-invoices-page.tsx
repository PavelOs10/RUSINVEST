"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge, Button, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatCurrency, formatDate } from "@/lib/utils";
import { REJECTION_CODES } from "@/lib/carrier-invoice-options";
import { Download, Eye } from "lucide-react";

type Row = {
  tripId: string;
  orderNumber: string;
  container: string;
  route: string;
  amount: number;
  kitId: string | null;
  kitStatus: string | null;
  invoice: { id: string; number: string } | null;
  upd: { id: string; number: string } | null;
  status: string;
  statusLabel: string;
  sentAt: string | null;
};

function pdfUrl(id: string, inline = false) {
  return `/api/finance/invoices/${id}/pdf${inline ? "?inline=1" : ""}`;
}

export function DispatcherInvoicesPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [tab, setTab] = useState("sent");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [returnFor, setReturnFor] = useState<Row | null>(null);
  const [reason, setReason] = useState("");
  const [code, setCode] = useState("rate");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/carrier-invoices?tab=${tab}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось загрузить");
        setRows([]);
        return;
      }
      setError(null);
      setRows(json.rows || []);
    } catch {
      setError("Ошибка сети");
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(action: string, kitId: string, extra?: Record<string, string>) {
    setSaving(true);
    try {
      const res = await fetch("/api/carrier-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, kitId, ...extra }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Действие не выполнено");
        return;
      }
      setReturnFor(null);
      await load();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold">Счета и УПД</h1>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Проверка финансовых документов перевозчиков. После принятия данные уходят во взаиморасчёты.
        </p>
      </div>
      <div className="flex gap-2">
        {[
          { id: "sent", label: "На проверке" },
          { id: "fix", label: "Возвращены" },
          { id: "accepted", label: "Принятые" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
              tab === t.id ? "border-brand bg-brand text-white" : "border-border text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <div className="rounded-xl border border-orange-200 bg-orange-50 px-4 py-2 text-sm text-orange-800">{error}</div>}
      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[960px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-3 py-3 font-medium">Рейс</th>
              <th className="px-3 py-3 font-medium">Контейнер</th>
              <th className="px-3 py-3 font-medium">Маршрут</th>
              <th className="px-3 py-3 font-medium">Сумма</th>
              <th className="px-3 py-3 font-medium">Счёт</th>
              <th className="px-3 py-3 font-medium">УПД</th>
              <th className="px-3 py-3 font-medium">Статус</th>
              <th className="px-3 py-3 font-medium">Действия</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-muted-foreground">
                  Загрузка…
                </td>
              </tr>
            )}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={8} className="py-10 text-center text-muted-foreground">
                  Нет комплектов
                </td>
              </tr>
            )}
            {rows.map((row) => (
              <tr key={row.tripId} className="border-b border-border/60">
                <td className="px-3 py-3 font-medium text-brand">{row.orderNumber}</td>
                <td className="px-3 py-3">{row.container || "—"}</td>
                <td className="max-w-[14rem] truncate px-3 py-3">{row.route}</td>
                <td className="px-3 py-3 tabular-nums">{formatCurrency(row.amount)}</td>
                <td className="px-3 py-3">
                  {row.invoice ? (
                    <a className="text-brand hover:underline" href={pdfUrl(row.invoice.id, true)} target="_blank" rel="noreferrer">
                      {row.invoice.number}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-3">
                  {row.upd ? (
                    <a className="text-brand hover:underline" href={pdfUrl(row.upd.id, true)} target="_blank" rel="noreferrer">
                      {row.upd.number}
                    </a>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-3">
                  <Badge status={row.status === "accepted" ? "finance_accepted" : row.status} label={row.statusLabel} />
                </td>
                <td className="px-3 py-3">
                  <div className="flex flex-wrap items-center gap-1">
                    {(row.invoice || row.upd) && (
                      <>
                        <a
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-brand/40 hover:text-brand"
                          href={pdfUrl((row.invoice || row.upd)!.id, true)}
                          target="_blank"
                          rel="noreferrer"
                          title="Просмотреть"
                        >
                          <Eye size={15} />
                        </a>
                        <a
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground hover:border-brand/40 hover:text-brand"
                          href={pdfUrl((row.invoice || row.upd)!.id)}
                          download
                          title="Скачать PDF"
                        >
                          <Download size={15} />
                        </a>
                      </>
                    )}
                    {row.kitId && tab === "sent" && (
                      <>
                        <Button size="sm" onClick={() => act("accept", row.kitId!)} disabled={saving}>
                          Принять
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => setReturnFor(row)} disabled={saving}>
                          Вернуть
                        </Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <DialogModal
        open={Boolean(returnFor)}
        onClose={() => setReturnFor(null)}
        title="Вернуть на исправление"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReturnFor(null)}>
              Отмена
            </Button>
            <Button
              disabled={saving || !reason.trim()}
              onClick={() => returnFor?.kitId && act("return", returnFor.kitId, { reason, code })}
            >
              Вернуть
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Select
            label="Причина"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            options={Object.entries(REJECTION_CODES).map(([value, label]) => ({ value, label }))}
          />
          <textarea
            className="min-h-[90px] w-full rounded-xl border border-border px-3 py-2 text-sm"
            placeholder="Конкретный комментарий для перевозчика"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {returnFor?.sentAt && <p className="text-xs text-muted-foreground">Отправлен {formatDate(returnFor.sentAt)}</p>}
        </div>
      </DialogModal>
    </div>
  );
}
