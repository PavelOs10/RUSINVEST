"use client";

import { useCallback, useEffect, useState } from "react";
import { Shield, Plus } from "lucide-react";
import { Button, Input, Select, Badge, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatDateTime } from "@/lib/utils";
import { SECURITY_CHECK_STATUSES, labelFrom } from "@/lib/fleet-module-options";

type Check = {
  id: string; subjectName: string; subjectInn: string | null; status: string; resultJson: { demo?: boolean; label?: string; score?: number; flags?: string[] } | null; createdAt: string;
  driver: { fullName: string } | null;
};

const emptyForm = { subjectName: "", subjectInn: "", subjectPassport: "", driverId: "", checkedByName: "" };

export function SecurityChecksPage() {
  const [items, setItems] = useState<Check[] | null>(null);
  const [drivers, setDrivers] = useState<{ id: string; fullName: string }[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/security-checks");
    const json = await res.json();
    setItems(res.ok ? json.checks || [] : []);
  }, []);

  useEffect(() => {
    load();
    fetch("/api/fleet").then((r) => r.json()).then((j) => setDrivers(j.drivers || [])).catch(() => undefined);
  }, [load]);

  async function submit() {
    if (!form.subjectName.trim()) return;
    setSaving(true);
    const res = await fetch("/api/security-checks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    setSaving(false);
    if (res.ok) { setModalOpen(false); setForm(emptyForm); load(); }
  }

  function statusBadge(status: string) {
    if (status === "clear") return "paid";
    if (status === "risk") return "pending";
    return "under_review";
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div><h1 className="text-2xl font-bold">Проверка сотрудника СБ</h1><p className="text-muted-foreground mt-1 text-sm">Проверка по базе ОТК. При наличии OTK_API_KEY — живой API, иначе детерминированный stub.</p></div>
        <Button onClick={() => setModalOpen(true)}><Plus size={16} /> Новая проверка</Button>
      </div>
      {items === null ? <LoadingSpinner /> : items.length === 0 ? (
        <Card><EmptyState title="Проверок нет" icon={<Shield className="h-10 w-10 text-brand/50" />} /></Card>
      ) : (
        <Card noPadding><table className="w-full text-sm"><thead><tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
          <th className="px-4 py-2">Дата</th><th className="px-4 py-2">ФИО</th><th className="px-4 py-2">ИНН</th><th className="px-4 py-2">Результат</th><th className="px-4 py-2">ОТК</th>
        </tr></thead><tbody>{items.map((c) => (
          <tr key={c.id} className="border-b border-border/50"><td className="px-4 py-3">{formatDateTime(c.createdAt)}</td><td className="px-4 py-3">{c.subjectName}</td><td className="px-4 py-3">{c.subjectInn || "—"}</td>
            <td className="px-4 py-3"><Badge status={statusBadge(c.status)} label={labelFrom(SECURITY_CHECK_STATUSES, c.status)} /></td>
            <td className="px-4 py-3 text-xs text-muted-foreground">{c.resultJson?.label || "—"}{c.resultJson?.score != null && ` · ${c.resultJson.score} баллов`}</td></tr>
        ))}</tbody></table></Card>
      )}
      <ResizableModal open={modalOpen} onClose={() => setModalOpen(false)} title="Проверка ОТК" storageKey="security-check-form"
        footer={<><Button variant="secondary" onClick={() => setModalOpen(false)}>Отмена</Button><Button onClick={submit} disabled={saving}>{saving ? "Проверка..." : "Проверить"}</Button></>}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select label="Водитель" options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]} value={form.driverId} onChange={(e) => {
            const d = drivers.find((x) => x.id === e.target.value);
            setForm({ ...form, driverId: e.target.value, subjectName: d?.fullName || form.subjectName });
          }} />
          <Input label="ФИО *" value={form.subjectName} onChange={(e) => setForm({ ...form, subjectName: e.target.value })} />
          <Input label="ИНН" value={form.subjectInn} onChange={(e) => setForm({ ...form, subjectInn: e.target.value })} />
          <Input label="Паспорт" value={form.subjectPassport} onChange={(e) => setForm({ ...form, subjectPassport: e.target.value })} />
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Результат строится по ОТК API (если задан ключ) либо по стабильному stub до подключения интеграции.</p>
      </ResizableModal>
    </div>
  );
}
