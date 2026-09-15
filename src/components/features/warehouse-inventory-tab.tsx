"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Input, Select, Textarea, Card, LoadingSpinner } from "@/components/ui";
import { cn, formatDate } from "@/lib/utils";
import { formatQty, inventoryStatusLabel } from "@/lib/warehouse-options";

type Warehouse = { id: string; name: string };

type InventoryListItem = {
  id: string;
  number: string;
  status: string;
  startedAt: string;
  postedAt: string | null;
  commission: string | null;
  warehouse: { id: string; name: string };
  _count: { lines: number };
};

type Inventory = {
  id: string;
  number: string;
  status: string;
  commission: string | null;
  comment: string | null;
  startedAt: string;
  postedAt: string | null;
  warehouse: { id: string; name: string };
  lines: Array<{
    id: string;
    systemQty: number;
    factQty: number;
    reason: string | null;
    sparePart: { id: string; name: string; article: string | null; unit: string };
  }>;
};

export function WarehouseInventoryTab({
  warehouses,
  onStockChanged,
}: {
  warehouses: Warehouse[];
  onStockChanged?: () => void;
}) {
  const [list, setList] = useState<InventoryListItem[] | null>(null);
  const [current, setCurrent] = useState<Inventory | null>(null);
  const [warehouseId, setWarehouseId] = useState(warehouses[0]?.id || "");
  const [commission, setCommission] = useState("");
  const [comment, setComment] = useState("");
  const [facts, setFacts] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadList = useCallback(async () => {
    const res = await fetch("/api/warehouse/inventories");
    const json = await res.json();
    setList(json.inventories || []);
  }, []);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    if (!warehouseId && warehouses[0]?.id) setWarehouseId(warehouses[0].id);
  }, [warehouseId, warehouses]);

  function applyInventory(inv: Inventory) {
    setCurrent(inv);
    const nextFacts: Record<string, string> = {};
    const nextReasons: Record<string, string> = {};
    for (const line of inv.lines) {
      nextFacts[line.id] = String(line.factQty);
      nextReasons[line.id] = line.reason || "";
    }
    setFacts(nextFacts);
    setReasons(nextReasons);
  }

  async function openOne(id: string) {
    const res = await fetch(`/api/warehouse/inventories/${id}`);
    const json = await res.json();
    if (json.inventory) applyInventory(json.inventory);
  }

  async function start() {
    setSaving(true);
    setError("");
    const res = await fetch("/api/warehouse/inventories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ warehouseId, commission, comment }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось начать сверку");
      return;
    }
    applyInventory(json.inventory);
    await loadList();
  }

  async function saveDraft() {
    if (!current) return;
    setSaving(true);
    setError("");
    const res = await fetch(`/api/warehouse/inventories/${current.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        lines: current.lines.map((line) => ({
          id: line.id,
          factQty: Number(facts[line.id] ?? line.factQty),
          reason: reasons[line.id] || null,
        })),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Не удалось сохранить ведомость");
      return;
    }
    if (json.inventory) applyInventory(json.inventory);
  }

  async function act(action: "post" | "cancel") {
    if (!current) return;
    setSaving(true);
    setError("");
    if (action === "post") {
      const saveRes = await fetch(`/api/warehouse/inventories/${current.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lines: current.lines.map((line) => ({
            id: line.id,
            factQty: Number(facts[line.id] ?? line.factQty),
            reason: reasons[line.id] || null,
          })),
        }),
      });
      const saveJson = await saveRes.json();
      if (!saveRes.ok) {
        setSaving(false);
        setError(saveJson.error || "Не удалось сохранить ведомость");
        return;
      }
    }
    const res = await fetch(`/api/warehouse/inventories/${current.id}`, {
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
    if (json.inventory) applyInventory(json.inventory);
    await loadList();
    if (action === "post") onStockChanged?.();
  }

  const diffs = current
    ? current.lines.filter((l) => Math.abs(Number(facts[l.id] ?? l.factQty) - l.systemQty) > 1e-9).length
    : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        {error && <p className="text-sm text-red-600">{error}</p>}
        {!current && (
          <Card>
            <h2 className="text-base font-semibold">Новая сверка</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Ведомость фиксирует системный остаток. Факт правите только там, где есть расхождение. Проведение создаёт корректировки с причиной — прошлые движения не переписываются.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Select
                label="Склад"
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
              />
              <Input label="Комиссия" value={commission} onChange={(e) => setCommission(e.target.value)} placeholder="ФИО членов комиссии" />
              <div className="sm:col-span-2">
                <Textarea label="Комментарий / общая причина" value={comment} onChange={(e) => setComment(e.target.value)} />
              </div>
            </div>
            <div className="mt-3">
              <Button onClick={start} disabled={saving || !warehouseId}>
                Начать инвентаризацию
              </Button>
            </div>
          </Card>
        )}

        {current && (
          <Card noPadding>
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
              <div>
                <div className="text-xs uppercase text-muted-foreground">{inventoryStatusLabel(current.status)}</div>
                <h2 className="text-base font-semibold">
                  {current.number} · {current.warehouse.name}
                </h2>
                {current.commission && <p className="text-xs text-muted-foreground">Комиссия: {current.commission}</p>}
              </div>
              <div className="flex flex-wrap gap-2">
                {current.status === "draft" && (
                  <>
                    <Button size="sm" variant="secondary" disabled={saving} onClick={saveDraft}>
                      Сохранить
                    </Button>
                    <Button size="sm" disabled={saving} onClick={() => act("post")}>
                      Провести ({diffs} расх.)
                    </Button>
                    <Button size="sm" variant="ghost" disabled={saving} onClick={() => act("cancel")}>
                      Отменить
                    </Button>
                  </>
                )}
                <Button size="sm" variant="ghost" onClick={() => setCurrent(null)}>
                  К списку
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[800px] text-sm">
                <thead>
                  <tr className="text-left text-[11px] uppercase text-muted-foreground">
                    <th className="px-4 py-2">Позиция</th>
                    <th className="px-4 py-2">Система</th>
                    <th className="px-4 py-2">Факт</th>
                    <th className="px-4 py-2">Расхождение</th>
                    <th className="px-4 py-2">Причина</th>
                  </tr>
                </thead>
                <tbody>
                  {current.lines.map((line) => {
                    const fact = Number(facts[line.id] ?? line.factQty);
                    const delta = fact - line.systemQty;
                    const changed = Math.abs(delta) > 1e-9;
                    return (
                      <tr key={line.id} className={cn("border-t border-border/60", changed && "bg-amber-50/60")}>
                        <td className="px-4 py-2">
                          <div className="font-medium">{line.sparePart.name}</div>
                          <div className="text-[11px] text-muted-foreground">{line.sparePart.article || line.sparePart.unit}</div>
                        </td>
                        <td className="px-4 py-2">{formatQty(line.systemQty, line.sparePart.unit)}</td>
                        <td className="px-4 py-2">
                          {current.status === "draft" ? (
                            <input
                              type="number"
                              step="any"
                              className="w-24 rounded-lg border border-border bg-surface px-2 py-1 text-sm"
                              value={facts[line.id] ?? String(line.factQty)}
                              onChange={(e) => setFacts((s) => ({ ...s, [line.id]: e.target.value }))}
                            />
                          ) : (
                            formatQty(line.factQty, line.sparePart.unit)
                          )}
                        </td>
                        <td className={cn("px-4 py-2 font-medium", delta > 0 ? "text-emerald-600" : delta < 0 ? "text-red-600" : "")}>
                          {changed ? `${delta > 0 ? "+" : ""}${delta}` : "—"}
                        </td>
                        <td className="px-4 py-2">
                          {current.status === "draft" ? (
                            <input
                              className="w-full min-w-[160px] rounded-lg border border-border bg-surface px-2 py-1 text-sm"
                              value={reasons[line.id] || ""}
                              placeholder={changed ? "Причина расхождения" : ""}
                              onChange={(e) => setReasons((s) => ({ ...s, [line.id]: e.target.value }))}
                            />
                          ) : (
                            line.reason || "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <aside className="space-y-3 lg:sticky lg:top-4">
        <Card className="!p-4">
          <div className="mb-2 text-sm font-semibold">Ведомости</div>
          {list === null ? (
            <LoadingSpinner />
          ) : list.length === 0 ? (
            <p className="text-sm text-muted-foreground">Инвентаризаций ещё не было.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {list.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openOne(item.id)}
                    className={cn(
                      "w-full rounded-lg px-2 py-1.5 text-left hover:bg-surface-hover",
                      current?.id === item.id && "bg-brand/10"
                    )}
                  >
                    <div className="font-medium">{item.number}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.warehouse.name} · {inventoryStatusLabel(item.status)} · {formatDate(item.startedAt)}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </aside>
    </div>
  );
}
