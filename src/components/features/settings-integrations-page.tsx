"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plug, Settings2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { integrationStatusLabel } from "@/lib/integrations-catalog";

type Item = {
  provider: string;
  name: string;
  type: string;
  description: string;
  targetHref: string;
  targetLabel: string;
  status: string;
  connectedAt: string | null;
  lastSyncAt: string | null;
};

export function SettingsIntegrationsPage() {
  const toast = useToast();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/company/integrations");
    const data = await res.json();
    setItems(Array.isArray(data.items) ? data.items : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(provider: string, connect: boolean) {
    setBusy(provider);
    try {
      const res = await fetch("/api/company/integrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider, action: connect ? "connect" : "disconnect" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось изменить подключение");
      toast(connect ? "Сервис подключён. Данные появятся в профильном модуле" : "Сервис отключён");
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Ошибка", "error");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Интеграции</h1>
        <p className="text-sm text-muted-foreground">
          Телематика, топливо и дорожные сервисы. После подключения данные попадают в ТС, контроль топлива и экономику рейса.
        </p>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Загрузка…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {items.map((item) => {
            const connected = item.status === "connected";
            return (
              <Card key={item.provider} className="p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.type}</p>
                    <h2 className="mt-1 text-lg font-semibold">{item.name}</h2>
                  </div>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-xs ${
                      connected
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-border text-muted-foreground"
                    }`}
                  >
                    {integrationStatusLabel(item.status)}
                  </span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={connected ? "secondary" : "primary"}
                    disabled={busy === item.provider}
                    onClick={() => void toggle(item.provider, !connected)}
                  >
                    <Plug size={14} />
                    {connected ? "Отключить" : "Подключить"}
                  </Button>
                  <Link href={item.targetHref} className="inline-flex">
                    <Button type="button" size="sm" variant="ghost">
                      <Settings2 size={14} />
                      {item.targetLabel}
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
