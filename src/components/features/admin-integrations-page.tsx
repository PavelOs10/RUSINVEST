"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState, LoadingSpinner } from "@/components/ui";

type Integration = {
  id: string;
  title: string;
  configured: boolean;
  lastSyncAt: string | null;
  lastStatus: string | null;
  note: string;
};

type LogRow = {
  id: string;
  provider: string;
  status: string;
  errorClass?: string | null;
  summary: string;
  createdAt: string;
  retryCount: number;
  company?: { companyName: string } | null;
};

export function AdminIntegrationsPage() {
  const [integrations, setIntegrations] = useState<Integration[] | null>(null);
  const [logs, setLogs] = useState<LogRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/admin/integrations"), fetch("/api/admin/exchange-log")]);
    const ia = await a.json();
    const ib = await b.json();
    setIntegrations(ia.integrations || []);
    setLogs(ib.logs || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function retry(id: string) {
    setBusyId(id);
    const res = await fetch(`/api/admin/exchange-log/${id}/retry`, { method: "POST" });
    const data = await res.json();
    setBusyId(null);
    if (!res.ok) {
      alert(data.error || "Повтор не выполнен");
      return;
    }
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Интеграции и журнал обмена</h1>
        <p className="text-sm text-muted-foreground">
          Только реально существующие подключения. 1С в каталог не входит — обмен не реализован. Вебхуки заказчика настраиваются в кабинете заказчика. Секреты в журнал не пишутся.
        </p>
      </div>

      {integrations == null ? (
        <LoadingSpinner />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {integrations.map((item) => (
            <Card key={item.id}>
              <h3 className="font-semibold">{item.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{item.note}</p>
              <p className="mt-3 text-xs">
                {item.configured ? "Ключ задан" : "Не настроено"}
                {item.lastStatus ? ` · последний обмен: ${item.lastStatus}` : ""}
              </p>
            </Card>
          ))}
        </div>
      )}

      <div>
        <h2 className="mb-3 text-lg font-semibold">Журнал обмена</h2>
        {logs.length === 0 ? (
          <EmptyState title="Пока нет записей" description="Вызовы Контур.Фокус и DaData появятся здесь без ключей и URL" />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
                <tr>
                  {["Время", "Провайдер", "Статус", "Сводка", ""].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {logs.map((row) => (
                  <tr key={row.id} className="border-b border-border/50">
                    <td className="px-4 py-3 whitespace-nowrap">{new Date(row.createdAt).toLocaleString("ru-RU")}</td>
                    <td className="px-4 py-3">{row.provider}</td>
                    <td className="px-4 py-3">{row.status}{row.errorClass ? ` / ${row.errorClass}` : ""}</td>
                    <td className="px-4 py-3">{row.summary}</td>
                    <td className="px-4 py-3">
                      {row.status === "error" && (
                        <Button size="sm" variant="secondary" disabled={busyId === row.id} onClick={() => void retry(row.id)}>
                          Повтор
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
