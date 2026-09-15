"use client";

import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ClipboardList, Plus, ExternalLink } from "lucide-react";
import { Button, Input, Select, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import { WORK_ORDER_STATUSES, labelFrom } from "@/lib/fleet-module-options";

type Order = {
  id: string;
  orderNumber: number;
  status: string;
  tasks: string | null;
  cost: number | null;
  responsibleName: string | null;
  createdByName: string | null;
  supplierName: string | null;
  labels: string | null;
  workStartedAt: string | null;
  workEndedAt: string | null;
  createdAt: string;
  vehicle: { id: string; truckNumber: string; displayName?: string | null };
  serviceCompletion?: {
    works: string;
    executorName: string | null;
    odometerKm: number | null;
    engineHours: number | null;
    comment: string | null;
    laborCost: number | null;
    partsCost: number | null;
    parts: Array<{ quantity: number; name: string; unit: string; totalCost: number | null }>;
    files: Array<{ id: string; fileName: string; kind: string }>;
  } | null;
};

const emptyForm = {
  vehicleId: "",
  status: "start",
  tasks: "",
  cost: "",
  responsibleName: "",
  supplierName: "",
  createdByName: "",
  labels: "",
  workStartedAt: "",
  workEndedAt: "",
};

export function WorkOrdersPage() {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<Order[] | null>(null);
  const [vehicles, setVehicles] = useState<{ id: string; truckNumber: string; displayName: string | null }[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [vehicleId, setVehicleId] = useState(searchParams.get("vehicleId") || "");

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (vehicleId) params.set("vehicleId", vehicleId);
    const res = await fetch(`/api/work-orders?${params}`);
    const json = await res.json();
    setItems(res.ok ? json.orders || [] : []);
  }, [from, to, vehicleId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    fetch("/api/fleet")
      .then((r) => r.json())
      .then((j) =>
        setVehicles((j.vehicles || []).filter((v: { vehicleKind?: string }) => v.vehicleKind !== "trailer"))
      )
      .catch(() => undefined);
  }, []);

  async function submit() {
    if (!form.vehicleId) return;
    const res = await fetch("/api/work-orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      setModalOpen(false);
      setForm(emptyForm);
      load();
    }
  }

  async function changeStatus(id: string, status: string) {
    await fetch(`/api/work-orders/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Сервисная книжка</h1>
          <p className="mt-1 text-sm text-muted-foreground">Заказ-наряды на ремонт машины/прицепа</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href="/carrier/service/sto"
            className="inline-flex items-center gap-1 rounded-xl border border-border px-3 py-2 text-sm hover:bg-surface-hover"
          >
            <ExternalLink size={14} /> Записаться на ремонт от Партнёра
          </a>
          <Button
            onClick={() => {
              setForm({ ...emptyForm, workStartedAt: new Date().toISOString().slice(0, 16) });
              setModalOpen(true);
            }}
          >
            <Plus size={16} /> Добавить
          </Button>
        </div>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <Input label="Дата с" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="min-w-[150px]" />
          <Input label="Дата по" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="min-w-[150px]" />
          <Select
            label="Машина"
            options={[
              { value: "", label: "Все ТС" },
              ...vehicles.map((v) => ({
                value: v.id,
                label: v.displayName
                  ? `${v.displayName} (${maskPlateRu(v.truckNumber)})`
                  : maskPlateRu(v.truckNumber),
              })),
            ]}
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
            className="min-w-[180px]"
          />
        </div>
      </Card>

      {items === null ? (
        <LoadingSpinner />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="Заказ-нарядов нет" icon={<ClipboardList className="h-10 w-10 text-brand/50" />} />
        </Card>
      ) : (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1000px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-2">№</th>
                  <th className="px-4 py-2">ТС</th>
                  <th className="px-4 py-2">Таймлайн</th>
                  <th className="px-4 py-2">Сервисные задачи</th>
                  <th className="px-4 py-2">Ответственный</th>
                  <th className="px-4 py-2">Стоимость</th>
                  <th className="px-4 py-2">Создан</th>
                  <th className="px-4 py-2">Статус</th>
                </tr>
              </thead>
              <tbody>
                {items.map((o) => (
                  <tr key={o.id} className="border-b border-border/50">
                    <td className="px-4 py-3 font-medium">#{o.orderNumber}</td>
                    <td className="px-4 py-3">{maskPlateRu(o.vehicle.truckNumber)}</td>
                    <td className="px-4 py-3 text-xs">
                      <div>Созд.: {formatDate(o.createdAt)}</div>
                      <div>Начало: {o.workStartedAt ? formatDateTime(o.workStartedAt) : "—"}</div>
                      <div>Конец: {o.workEndedAt ? formatDateTime(o.workEndedAt) : "—"}</div>
                    </td>
                    <td className="px-4 py-3">
                      {o.tasks || "—"}
                      {o.labels && <div className="text-xs text-muted-foreground">{o.labels}</div>}
                      {o.serviceCompletion && (
                        <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {o.serviceCompletion.executorName && <div>Сервис: {o.serviceCompletion.executorName}</div>}
                          {(o.serviceCompletion.odometerKm != null || o.serviceCompletion.engineHours != null) && (
                            <div>
                              {o.serviceCompletion.odometerKm != null
                                ? `${Math.round(o.serviceCompletion.odometerKm).toLocaleString("ru-RU")} км`
                                : ""}
                              {o.serviceCompletion.engineHours != null
                                ? `${o.serviceCompletion.odometerKm != null ? " · " : ""}${o.serviceCompletion.engineHours.toLocaleString("ru-RU")} м/ч`
                                : ""}
                            </div>
                          )}
                          {(o.serviceCompletion.laborCost || o.serviceCompletion.partsCost) && (
                            <div>
                              {o.serviceCompletion.laborCost != null ? `работы ${formatCurrency(o.serviceCompletion.laborCost)}` : ""}
                              {o.serviceCompletion.laborCost != null && o.serviceCompletion.partsCost != null ? " · " : ""}
                              {o.serviceCompletion.partsCost != null ? `запчасти ${formatCurrency(o.serviceCompletion.partsCost)}` : ""}
                            </div>
                          )}
                          {o.serviceCompletion.parts.length > 0 && (
                            <div>
                              Запчасти:{" "}
                              {o.serviceCompletion.parts
                                .map((p) => `${p.name} × ${p.quantity} ${p.unit}`)
                                .join(", ")}
                            </div>
                          )}
                          {o.serviceCompletion.files.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {o.serviceCompletion.files.map((f) => (
                                <a
                                  key={f.id}
                                  href={`/api/service-reminders/files/${f.id}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-brand hover:underline"
                                >
                                  {f.fileName}
                                </a>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">{o.responsibleName || "—"}</td>
                    <td className="px-4 py-3">{o.cost != null ? formatCurrency(o.cost) : "—"}</td>
                    <td className="px-4 py-3 text-xs">{o.createdByName || "—"}</td>
                    <td className="px-4 py-3">
                      <Select
                        options={WORK_ORDER_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                        value={o.status}
                        onChange={(e) => changeStatus(o.id, e.target.value)}
                        className="min-w-[140px] text-xs"
                      />
                      <div className="mt-1 text-xs text-muted-foreground">
                        {labelFrom(WORK_ORDER_STATUSES, o.status)}
                        {o.status === "done" ? " ✓" : ""}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <ResizableModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Заказ-наряд"
        storageKey="work-order-form"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit}>Создать</Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Статус *"
            options={WORK_ORDER_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
            value={form.status}
            onChange={(e) => setForm({ ...form, status: e.target.value })}
          />
          <Select
            label="ТС *"
            options={[
              { value: "", label: "—" },
              ...vehicles.map((v) => ({
                value: v.id,
                label: v.displayName
                  ? `${v.displayName} (${maskPlateRu(v.truckNumber)})`
                  : maskPlateRu(v.truckNumber),
              })),
            ]}
            value={form.vehicleId}
            onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
          />
          <Input
            label="Начало работ"
            type="datetime-local"
            value={form.workStartedAt}
            onChange={(e) => setForm({ ...form, workStartedAt: e.target.value })}
          />
          <Input
            label="Окончание"
            type="datetime-local"
            value={form.workEndedAt}
            onChange={(e) => setForm({ ...form, workEndedAt: e.target.value })}
          />
          <Input
            label="Кто создал"
            value={form.createdByName}
            onChange={(e) => setForm({ ...form, createdByName: e.target.value })}
          />
          <Input
            label="Ответственный"
            value={form.responsibleName}
            onChange={(e) => setForm({ ...form, responsibleName: e.target.value })}
          />
          <Input
            label="Поставщик / СТО"
            value={form.supplierName}
            onChange={(e) => setForm({ ...form, supplierName: e.target.value })}
          />
          <Input label="Ярлыки" value={form.labels} onChange={(e) => setForm({ ...form, labels: e.target.value })} />
          <div className="sm:col-span-2">
            <Input label="Сервисные задачи" value={form.tasks} onChange={(e) => setForm({ ...form, tasks: e.target.value })} />
          </div>
          <Input
            label="Стоимость, ₽"
            type="number"
            value={form.cost}
            onChange={(e) => setForm({ ...form, cost: e.target.value })}
          />
        </div>
      </ResizableModal>
    </div>
  );
}
