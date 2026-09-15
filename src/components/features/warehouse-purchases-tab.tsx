"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Input, Select, Textarea, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";
import { formatQty, formatRub, purchaseStatusLabel } from "@/lib/warehouse-options";

type Warehouse = { id: string; name: string };
type FinanceDoc = {
  id: string;
  operationNumber: string;
  type: string;
  title: string;
  amount: number;
  occurredAt: string;
  counterparty: string | null;
};

type NeedRow = {
  sparePartId: string;
  name: string;
  article: string | null;
  unit: string;
  supplier: string | null;
  minQuantity: number;
  available: number;
  orderQty: number;
  unitCost: number | null;
  warehouseName: string | null;
};

type Purchase = {
  id: string;
  number: string;
  status: string;
  supplier: string | null;
  comment: string | null;
  orderedAt: string;
  receivedAt: string | null;
  warehouse: { id: string; name: string };
  items: Array<{
    id: string;
    quantityOrdered: number;
    quantityReceived: number;
    unitPrice: number | null;
    sparePart: { id: string; name: string; article: string | null; unit: string };
  }>;
};

export function WarehousePurchasesTab({
  warehouses,
  financeDocs,
  onStockChanged,
}: {
  warehouses: Warehouse[];
  financeDocs: FinanceDoc[];
  onStockChanged?: () => void;
}) {
  const [needs, setNeeds] = useState<NeedRow[] | null>(null);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [qtyDraft, setQtyDraft] = useState<Record<string, string>>({});
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || "");
  const [supplier, setSupplier] = useState("");
  const [comment, setComment] = useState("");
  const [financeId, setFinanceId] = useState("");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [newWh, setNewWh] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/warehouse/purchases");
    const json = await res.json();
    setNeeds(json.needs || []);
    setPurchases(json.purchases || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!warehouseId && warehouses[0]?.id) setWarehouseId(warehouses[0].id);
  }, [warehouseId, warehouses]);

  const selectedNeeds = useMemo(() => (needs || []).filter((n) => selectedIds[n.sparePartId]), [needs, selectedIds]);
  const active = purchases.find((p) => p.id === activeId) || null;

  async function createFromNeeds() {
    if (!selectedNeeds.length) {
      setError("Отметьте позиции к заказу");
      return;
    }
    setSaving(true);
    setError("");
    const res = await fetch("/api/warehouse/purchases", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        warehouseId,
        supplier,
        comment,
        bankTransactionId: financeId || null,
        items: selectedNeeds.map((n) => ({
          sparePartId: n.sparePartId,
          quantity: Number(qtyDraft[n.sparePartId] || n.orderQty),
          unitPrice: n.unitCost,
        })),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось создать закупку");
      return;
    }
    setSelectedIds({});
    setSupplier("");
    setComment("");
    setFinanceId("");
    setActiveId(json.purchase?.id || null);
    await load();
  }

  async function act(id: string, action: "receive" | "cancel") {
    setSaving(true);
    setError("");
    const res = await fetch(`/api/warehouse/purchases/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Операция не выполнена");
      return;
    }
    await load();
    if (action === "receive") onStockChanged?.();
  }

  async function addWarehouse() {
    const name = newWh.trim();
    if (!name) return;
    await fetch("/api/warehouse/locations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setNewWh("");
    onStockChanged?.();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <Card>
          <div className="mb-3">
            <h2 className="text-base font-semibold">Позиции к заказу</h2>
            <p className="text-sm text-muted-foreground">
              Список строится автоматически: доступно ниже минимального остатка. Отметьте строки и сформируйте закупку — приход пройдёт одной связанной операцией.
            </p>
          </div>
          {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
          {needs === null ? (
            <LoadingSpinner />
          ) : needs.length === 0 ? (
            <EmptyState title="Нет дефицита" description="Все позиции выше минимального остатка" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase text-muted-foreground">
                    <th className="py-2 w-8" />
                    <th className="py-2">Позиция</th>
                    <th className="py-2">В наличии</th>
                    <th className="py-2">Минимум</th>
                    <th className="py-2">Заказать</th>
                    <th className="py-2">Цена</th>
                  </tr>
                </thead>
                <tbody>
                  {needs.map((n) => (
                    <tr key={n.sparePartId} className="border-t border-border/60">
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={!!selectedIds[n.sparePartId]}
                          onChange={(e) => setSelectedIds((s) => ({ ...s, [n.sparePartId]: e.target.checked }))}
                        />
                      </td>
                      <td className="py-2">
                        <div className="font-medium">{n.name}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {n.article || "—"}
                          {n.supplier ? ` · ${n.supplier}` : ""}
                        </div>
                      </td>
                      <td className="py-2">{formatQty(n.available, n.unit)}</td>
                      <td className="py-2">{formatQty(n.minQuantity, n.unit)}</td>
                      <td className="py-2">
                        <input
                          type="number"
                          className="w-20 rounded-lg border border-border bg-surface px-2 py-1 text-sm"
                          value={qtyDraft[n.sparePartId] ?? String(n.orderQty)}
                          onChange={(e) => setQtyDraft((s) => ({ ...s, [n.sparePartId]: e.target.value }))}
                        />
                      </td>
                      <td className="py-2 whitespace-nowrap">{formatRub(n.unitCost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Select
              label="Склад поступления"
              options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
              value={warehouseId}
              onChange={(e) => setWarehouseId(e.target.value)}
            />
            <Input label="Поставщик" value={supplier} onChange={(e) => setSupplier(e.target.value)} />
            <Select
              label="Финансовый документ"
              options={[
                { value: "", label: "Не связывать — склад не создаёт дубль" },
                ...financeDocs.map((d) => ({
                  value: d.id,
                  label: `${d.operationNumber} · ${d.title} · ${formatRub(d.amount)}`,
                })),
              ]}
              value={financeId}
              onChange={(e) => setFinanceId(e.target.value)}
            />
            <Input label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
          </div>
          <div className="mt-3">
            <Button onClick={createFromNeeds} disabled={saving || selectedNeeds.length === 0}>
              Сформировать закупку ({selectedNeeds.length})
            </Button>
          </div>
        </Card>

        <Card noPadding>
          <div className="border-b border-border px-4 py-3">
            <h2 className="text-base font-semibold">Закупки</h2>
          </div>
          {purchases.length === 0 ? (
            <div className="p-4 text-sm text-muted-foreground">Документов закупки пока нет.</div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase text-muted-foreground">
                  <th className="px-4 py-2">Номер</th>
                  <th className="px-4 py-2">Дата</th>
                  <th className="px-4 py-2">Склад</th>
                  <th className="px-4 py-2">Статус</th>
                  <th className="px-4 py-2">Позиций</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => setActiveId(p.id)}
                    className={cn(
                      "cursor-pointer border-t border-border/60",
                      activeId === p.id ? "bg-brand/10" : "hover:bg-surface-hover"
                    )}
                  >
                    <td className="px-4 py-2 font-medium">{p.number}</td>
                    <td className="px-4 py-2">{formatDate(p.orderedAt)}</td>
                    <td className="px-4 py-2">{p.warehouse.name}</td>
                    <td className="px-4 py-2">{purchaseStatusLabel(p.status)}</td>
                    <td className="px-4 py-2">{p.items.length}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      </div>

      <aside className="space-y-3 lg:sticky lg:top-4">
        {!active ? (
          <Card className="text-sm text-muted-foreground">Выберите закупку, чтобы оприходовать или отменить.</Card>
        ) : (
          <Card className="!p-4">
            <div className="text-xs uppercase tracking-wide text-muted-foreground">{purchaseStatusLabel(active.status)}</div>
            <h3 className="text-base font-semibold">{active.number}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {active.warehouse.name}
              {active.supplier ? ` · ${active.supplier}` : ""}
            </p>
            <ul className="mt-3 space-y-2 text-sm">
              {active.items.map((item) => (
                <li key={item.id} className="flex justify-between gap-2">
                  <span>
                    {item.sparePart.name}
                    <span className="block text-[11px] text-muted-foreground">{item.sparePart.article || item.sparePart.unit}</span>
                  </span>
                  <span className="whitespace-nowrap">
                    {item.quantityOrdered} {item.sparePart.unit}
                    {item.unitPrice != null ? ` · ${formatRub(item.unitPrice)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            {active.status === "ordered" && (
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" disabled={saving} onClick={() => act(active.id, "receive")}>
                  Оприходовать
                </Button>
                <Button size="sm" variant="secondary" disabled={saving} onClick={() => act(active.id, "cancel")}>
                  Отменить
                </Button>
              </div>
            )}
            {active.status === "received" && (
              <p className="mt-3 text-xs text-muted-foreground">
                Приход проведён {active.receivedAt ? formatDate(active.receivedAt) : ""} и записан в движения. Финансовая операция не дублировалась.
              </p>
            )}
          </Card>
        )}
        <Card className="!p-4">
          <div className="mb-2 text-sm font-semibold">Склады компании</div>
          <ul className="mb-3 space-y-1 text-sm">
            {warehouses.map((w) => (
              <li key={w.id}>{w.name}</li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input value={newWh} onChange={(e) => setNewWh(e.target.value)} placeholder="Новый склад" />
            <Button type="button" variant="secondary" onClick={addWarehouse}>
              Добавить
            </Button>
          </div>
        </Card>
      </aside>
    </div>
  );
}
