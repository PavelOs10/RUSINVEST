"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatDateTime } from "@/lib/utils";

type WebhookRow = {
  id: string;
  name: string;
  url: string;
  secretPrefix: string;
  events: string[];
  isActive: boolean;
  revokedAt: string | null;
  lastDeliveryAt: string | null;
  lastStatus: string | null;
  createdAt: string;
};

const EVENT_LABELS: Record<string, string> = {
  "order.admitted": "Допуск заявки",
  "order.assigned": "Назначение",
  "trip.status": "Статус рейса",
  "trip.problem": "Проблема",
  "docs.confirmed": "Комплект документов",
  "invoice.formed": "Счёт",
};
const WEBHOOK_EVENTS = Object.keys(EVENT_LABELS);

export function ShipperWebhooksPanel() {
  const toast = useToast();
  const [items, setItems] = useState<WebhookRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("Основной вебхук");
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["order.assigned", "trip.status"]);
  const [secret, setSecret] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/company/webhooks");
    const data = await res.json();
    setItems(Array.isArray(data.items) ? data.items : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createHook() {
    setCreating(true);
    try {
      const res = await fetch("/api/company/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, url, events }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось создать вебхук");
      setSecret(data.secret);
      toast("Вебхук создан. Скопируйте секрет — повторно он не покажется");
      setUrl("");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ошибка", "error");
    } finally {
      setCreating(false);
    }
  }

  async function rotate(id: string) {
    const res = await fetch(`/api/company/webhooks/${id}`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Не удалось ротировать секрет", "error");
      return;
    }
    setSecret(data.secret);
    toast("Секрет ротирован");
    await load();
  }

  async function revoke(id: string) {
    const res = await fetch(`/api/company/webhooks/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast("Не удалось отозвать вебхук", "error");
      return;
    }
    toast("Вебхук отозван");
    await load();
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Вебхуки</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Платформа отправит POST с подписью HMAC-SHA256. URL и секрет в журнал обмена не пишутся. 1С здесь нет.
          </p>
        </div>
      </div>

      {secret && (
        <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <p className="text-sm font-semibold">Секрет — скопируйте сейчас</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 break-all rounded-lg bg-surface px-3 py-2 text-xs">{secret}</code>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                void navigator.clipboard.writeText(secret);
                toast("Скопировано");
              }}
            >
              <Copy size={14} />
            </Button>
          </div>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Input label="Название" value={name} onChange={(e) => setName(e.target.value)} />
        <Input
          label="URL"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://example.com/hooks/rusinvest"
        />
        <div className="sm:col-span-2">
          <p className="mb-2 text-sm font-medium">События</p>
          <div className="flex flex-wrap gap-2">
            {WEBHOOK_EVENTS.map((event) => (
              <label key={event} className="inline-flex items-center gap-2 rounded-full border border-border px-3 py-1 text-xs">
                <input
                  type="checkbox"
                  checked={events.includes(event)}
                  onChange={(e) =>
                    setEvents((prev) =>
                      e.target.checked ? [...prev, event] : prev.filter((item) => item !== event)
                    )
                  }
                />
                {EVENT_LABELS[event] || event}
              </label>
            ))}
          </div>
        </div>
        <div>
          <Button type="button" onClick={() => void createHook()} disabled={creating || !url.trim()}>
            <Plus size={16} />
            {creating ? "Создание…" : "Добавить вебхук"}
          </Button>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto">
        {loading ? (
          <p className="text-sm text-muted-foreground">Загрузка…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Вебхуков пока нет</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th className="py-2">Название</th>
                <th className="py-2">URL</th>
                <th className="py-2">События</th>
                <th className="py-2">Статус</th>
                <th className="py-2 text-right" />
              </tr>
            </thead>
            <tbody>
              {items.map((hook) => (
                <tr key={hook.id} className="border-t border-border">
                  <td className="py-2">
                    <p className="font-medium">{hook.name}</p>
                    <p className="text-xs text-muted-foreground">{hook.secretPrefix}…</p>
                  </td>
                  <td className="py-2 max-w-[220px] truncate">{hook.url}</td>
                  <td className="py-2 text-xs">{hook.events.map((e) => EVENT_LABELS[e] || e).join(", ")}</td>
                  <td className="py-2 text-xs">
                    {hook.revokedAt
                      ? "отозван"
                      : `${hook.lastStatus || "ожидает"} · ${hook.lastDeliveryAt ? formatDateTime(hook.lastDeliveryAt) : "ещё не вызывался"}`}
                  </td>
                  <td className="py-2 text-right">
                    {!hook.revokedAt && (
                      <div className="flex justify-end gap-1">
                        <Button type="button" variant="ghost" size="sm" title="Ротировать" onClick={() => void rotate(hook.id)}>
                          <RefreshCw size={14} />
                        </Button>
                        <Button type="button" variant="ghost" size="sm" title="Отозвать" onClick={() => void revoke(hook.id)}>
                          <Trash2 size={14} className="text-red-500" />
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  );
}
