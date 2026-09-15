"use client";

import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Button, Input, Select, Textarea, Card } from "@/components/ui";
import { FLEET_PROBLEM_CATEGORIES, FLEET_PROBLEM_PRIORITIES } from "@/lib/fleet-problem-options";

export function DriverReportProblem({
  tripId,
  vehicleId,
  driverName,
  odometerKm,
}: {
  tripId: string;
  vehicleId?: string | null;
  driverName?: string | null;
  odometerKm?: number | null;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    category: "other",
    priority: "high",
    title: "",
    description: "",
  });

  async function submit() {
    if (!form.title.trim()) {
      setError("Кратко опишите проблему");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/fleet-problems", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        tripId,
        vehicleId: vehicleId || null,
        source: "driver_mobile",
        discoveredByName: driverName || undefined,
        odometerKm: odometerKm ?? undefined,
        operationBan: form.priority === "critical",
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось отправить");
      return;
    }
    setDone(`Проблема ${json.problem?.number} передана механику`);
    setOpen(false);
  }

  return (
    <Card>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Техническая проблема в рейсе</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Сообщите о неисправности — ТС, рейс и водитель подставятся автоматически.
          </p>
          {done && <p className="mt-2 text-sm text-emerald-700">{done}</p>}
        </div>
        {!open && (
          <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
            <AlertTriangle size={14} /> Сообщить
          </Button>
        )}
      </div>
      {open && (
        <div className="mt-4 space-y-3">
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Select
            label="Категория"
            options={FLEET_PROBLEM_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          />
          <Select
            label="Приоритет"
            options={FLEET_PROBLEM_PRIORITIES.map((p) => ({ value: p.value, label: p.label }))}
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
          />
          <Input label="Что случилось *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <Textarea label="Подробности" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex gap-2">
            <Button onClick={submit} disabled={saving}>
              {saving ? "Отправка…" : "Отправить"}
            </Button>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Отмена
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
