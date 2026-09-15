"use client";

import { useCallback, useEffect, useState } from "react";
import { Input, LoadingSpinner } from "@/components/ui";

type LogRow = {
  id: string;
  action: string;
  entityType: string;
  summary: string;
  createdAt: string;
  user?: { fullName: string; email: string } | null;
  company?: { companyName: string } | null;
};

export function AdminAuditPage() {
  const [q, setQ] = useState("");
  const [logs, setLogs] = useState<LogRow[] | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/audit${q ? `?q=${encodeURIComponent(q)}` : ""}`);
    const data = await res.json();
    setLogs(data.logs || []);
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Журнал действий</h1>
        <p className="text-sm text-muted-foreground">
          Неизменяемый аудит. Обычный пользователь не может править или удалять записи. Секреты сюда не попадают.
        </p>
      </div>
      <div className="max-w-sm">
        <Input label="Поиск" value={q} onChange={(e) => setQ(e.target.value)} placeholder="действие, объект, текст" />
      </div>
      {logs == null ? (
        <LoadingSpinner />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
              <tr>
                {["Время", "Кто", "Компания", "Действие", "Сводка"].map((h) => (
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
                  <td className="px-4 py-3">{row.user?.fullName || "—"}</td>
                  <td className="px-4 py-3">{row.company?.companyName || "—"}</td>
                  <td className="px-4 py-3 font-mono text-xs">{row.action}</td>
                  <td className="px-4 py-3">{row.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
