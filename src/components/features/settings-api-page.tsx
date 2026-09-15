"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { Copy, KeyRound, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { API_SCOPE_OPTIONS, SHIPPER_API_SCOPES } from "@/lib/integrations-catalog";
import { formatDateTime } from "@/lib/utils";
import { ShipperWebhooksPanel } from "@/components/features/shipper-webhooks-panel";

type ApiKeyRow = {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
};

export function SettingsApiPage() {
  const toast = useToast();
  const pathname = usePathname();
  const isShipper = pathname.startsWith("/shipper");
  const scopeOptions = useMemo(
    () =>
      isShipper
        ? API_SCOPE_OPTIONS.filter((s) => SHIPPER_API_SCOPES.includes(s.value as (typeof SHIPPER_API_SCOPES)[number]))
        : [...API_SCOPE_OPTIONS],
    [isShipper]
  );
  const [items, setItems] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("Основной ключ");
  const [scopes, setScopes] = useState<string[]>(["orders.read", "trips.read"]);
  const [secret, setSecret] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/company/api-keys");
    const data = await res.json();
    setItems(Array.isArray(data.items) ? data.items : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function createKey() {
    setCreating(true);
    try {
      const res = await fetch("/api/company/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, scopes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось создать ключ");
      setSecret(data.secret);
      toast("Ключ создан. Скопируйте его — повторно он не покажется");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ошибка", "error");
    } finally {
      setCreating(false);
    }
  }

  async function rotate(id: string) {
    const res = await fetch(`/api/company/api-keys/${id}`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Не удалось ротировать ключ", "error");
      return;
    }
    setSecret(data.secret);
    toast("Ключ ротирован. Старое значение больше не действует");
    await load();
  }

  async function revoke(id: string) {
    const res = await fetch(`/api/company/api-keys/${id}`, { method: "DELETE" });
    if (!res.ok) {
      toast("Не удалось отозвать ключ", "error");
      return;
    }
    toast("Ключ отозван");
    await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{isShipper ? "API и интеграции" : "API"}</h1>
        <p className="text-sm text-muted-foreground">
          Секрет показывается один раз при создании или ротации — повторно его увидеть нельзя, только выпустить новый.
          Разрешения выбираются при создании. Создание заявок заказчика:{" "}
          <code className="text-xs">POST /api/v1/orders</code> с заголовком{" "}
          <code className="text-xs">Authorization: Bearer ri_…</code>, <code className="text-xs">Idempotency-Key</code>{" "}
          и правом <code>orders.write</code>. GET статусы/ETA/документы/счета — по соответствующим scopes.
        </p>
      </div>

      {secret && (
        <Card className="border-emerald-200 bg-emerald-50/60 dark:border-emerald-500/30 dark:bg-emerald-500/10">
          <p className="text-sm font-semibold">Новый ключ — скопируйте сейчас</p>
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
        </Card>
      )}

      <Card>
        <h2 className="mb-3 text-sm font-semibold">Создать ключ</h2>
        <Input label="Название" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="mt-3 mb-2 text-xs text-muted-foreground">Разрешения</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {scopeOptions.map((scope) => (
            <label key={scope.value} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={scopes.includes(scope.value)}
                onChange={(e) =>
                  setScopes((prev) => (e.target.checked ? [...prev, scope.value] : prev.filter((v) => v !== scope.value)))
                }
              />
              {scope.label}
            </label>
          ))}
        </div>
        <Button className="mt-4" type="button" onClick={() => void createKey()} disabled={creating || !scopes.length}>
          <Plus size={16} />
          {creating ? "Создание…" : "Создать ключ"}
        </Button>
      </Card>

      <Card>
        <h2 className="mb-3 text-sm font-semibold">Созданные ключи</h2>
        {loading ? (
          <p className="text-sm text-muted-foreground">Загрузка…</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ключей пока нет</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3">Название</th>
                  <th className="py-2 pr-3">Префикс</th>
                  <th className="py-2 pr-3">Разрешения</th>
                  <th className="py-2 pr-3">Создан</th>
                  <th className="py-2 pr-3">Последнее использование</th>
                  <th className="py-2" />
                </tr>
              </thead>
              <tbody>
                {items.map((key) => (
                  <tr key={key.id} className="border-b border-border/60">
                    <td className="py-2 pr-3 font-medium">
                      {key.name}
                      {key.revokedAt ? <span className="ml-2 text-xs text-red-500">отозван</span> : null}
                    </td>
                    <td className="py-2 pr-3 font-mono text-xs">{key.keyPrefix}…</td>
                    <td className="py-2 pr-3 text-xs text-muted-foreground">{key.scopes.join(", ")}</td>
                    <td className="py-2 pr-3">{formatDateTime(key.createdAt)}</td>
                    <td className="py-2 pr-3">{key.lastUsedAt ? formatDateTime(key.lastUsedAt) : "ещё не использовался"}</td>
                    <td className="py-2 text-right">
                      {!key.revokedAt && (
                        <div className="flex justify-end gap-1">
                          <Button type="button" variant="ghost" size="sm" title="Ротировать" onClick={() => void rotate(key.id)}>
                            <RefreshCw size={14} />
                          </Button>
                          <Button type="button" variant="ghost" size="sm" title="Отозвать" onClick={() => void revoke(key.id)}>
                            <Trash2 size={14} className="text-red-500" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {isShipper && <ShipperWebhooksPanel />}
    </div>
  );
}
