"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, EmptyState, Input, LoadingSpinner, Select } from "@/components/ui";
import { PROSPECT_FUNNEL_STAGES } from "@/lib/prospect-constants";

type Prospect = {
  id: string;
  inn: string;
  companyName: string;
  city?: string | null;
  funnelStage: string;
  externalOrderCount: number;
  sourceCarrierCount: number;
  notes?: string | null;
  linkedCompany?: { id: string; companyName: string; status: string } | null;
  owner?: { fullName: string } | null;
  assessment: { label: string; detail: string };
};

export function AdminProspectsPage() {
  const [rows, setRows] = useState<Prospect[] | null>(null);
  const [inn, setInn] = useState("");
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/prospects");
    const data = await res.json();
    setRows(data.prospects || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function addManual(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    const res = await fetch("/api/admin/prospects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inn, companyName: name }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(data.error || "Не удалось создать");
      return;
    }
    setInn("");
    setName("");
    void load();
  }

  async function setStage(id: string, funnelStage: string) {
    await fetch(`/api/admin/prospects/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ funnelStage }),
    });
    void load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Потенциальные заказчики</h1>
        <p className="text-sm text-muted-foreground">
          Внутренняя агрегация по ИНН. Имена перевозчиков не показываются. Без достаточных данных оценка не выдаётся.
        </p>
      </div>

      <Card>
        <form onSubmit={addManual} className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <Input label="ИНН" value={inn} onChange={(e) => setInn(e.target.value)} required />
          </div>
          <div className="min-w-[220px] flex-1">
            <Input label="Название" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <Button type="submit" disabled={saving}>
            Добавить
          </Button>
        </form>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </Card>

      {rows == null ? (
        <LoadingSpinner />
      ) : rows.length === 0 ? (
        <EmptyState title="Пока нет сигналов" description="Карточки появятся из внешних перевозок перевозчиков платформы или вручную" />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full text-sm">
            <thead className="border-b border-border bg-surface-elevated text-left text-muted-foreground">
              <tr>
                {["Компания", "ИНН", "Сигналы", "Оценка", "Воронка", "Ответственный"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-border/50">
                  <td className="px-4 py-3">
                    <div className="font-medium">{row.companyName}</div>
                    <div className="text-xs text-muted-foreground">{row.city || "—"}</div>
                    {row.linkedCompany && (
                      <div className="text-xs text-emerald-700">На платформе: {row.linkedCompany.companyName}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono">{row.inn}</td>
                  <td className="px-4 py-3">
                    {row.externalOrderCount} перевозок
                    {row.sourceCarrierCount > 0 ? ` · источников: ${row.sourceCarrierCount}` : ""}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{row.assessment.label}</div>
                    <div className="text-xs text-muted-foreground">{row.assessment.detail}</div>
                  </td>
                  <td className="px-4 py-3">
                    <Select
                      options={PROSPECT_FUNNEL_STAGES.map((s) => ({ value: s.value, label: s.label }))}
                      value={row.funnelStage}
                      onChange={(e) => void setStage(row.id, e.target.value)}
                    />
                  </td>
                  <td className="px-4 py-3">{row.owner?.fullName || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
