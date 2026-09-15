"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Package, Plus, RotateCcw } from "lucide-react";
import { Button, Input, Select, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatCurrency } from "@/lib/utils";

type Part = {
  id: string;
  name: string;
  article: string | null;
  manufacturer: string | null;
  category: string | null;
  quantity: number;
  reservedQuantity?: number;
  available?: number;
  price: number | null;
  warehouse: string | null;
  unit: string;
  stockControl: string | null;
  plannedMileageKm: number | null;
  barcode: string | null;
  description: string | null;
  isActive: boolean;
};

const emptyForm = {
  name: "",
  article: "",
  barcode: "",
  manufacturer: "",
  category: "",
  unit: "шт.",
  quantity: "0",
  price: "",
  warehouse: "",
  stockControl: "",
  plannedMileageKm: "",
  description: "",
};

export function SparePartsPage() {
  const [items, setItems] = useState<Part[] | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [nameQ, setNameQ] = useState("");
  const [warehouse, setWarehouse] = useState("");
  const [stock, setStock] = useState("");
  const [activeOnly, setActiveOnly] = useState("1");
  const [applied, setApplied] = useState({ nameQ: "", warehouse: "", stock: "", activeOnly: "1" });

  const load = useCallback(async () => {
    const params = new URLSearchParams();
    if (applied.nameQ) params.set("q", applied.nameQ);
    if (applied.warehouse) params.set("warehouse", applied.warehouse);
    if (applied.stock) params.set("stock", applied.stock);
    if (applied.activeOnly) params.set("active", applied.activeOnly);
    const res = await fetch(`/api/spare-parts?${params}`);
    const json = await res.json();
    setItems(res.ok ? json.parts || [] : []);
    setSelected({});
  }, [applied]);

  useEffect(() => {
    load();
  }, [load]);

  const warehouses = useMemo(() => {
    const set = new Set<string>();
    (items || []).forEach((p) => {
      if (p.warehouse) set.add(p.warehouse);
    });
    return Array.from(set);
  }, [items]);

  async function submit() {
    if (!form.name.trim() || !form.manufacturer.trim() || !form.category.trim()) return;
    setSaving(true);
    const res = await fetch("/api/spare-parts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setSaving(false);
    if (res.ok) {
      setModalOpen(false);
      setForm(emptyForm);
      load();
    }
  }

  const allChecked = (items || []).length > 0 && (items || []).every((p) => selected[p.id]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Запчасти</h1>
          <p className="mt-1 text-sm text-muted-foreground">Складской учёт запасных частей</p>
        </div>
        <Button
          onClick={() => {
            setForm(emptyForm);
            setModalOpen(true);
          }}
        >
          <Plus size={16} /> Добавить
        </Button>
      </div>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <Input label="Наименование" value={nameQ} onChange={(e) => setNameQ(e.target.value)} className="min-w-[160px]" />
          <Input label="Склад" value={warehouse} onChange={(e) => setWarehouse(e.target.value)} list="wh-list" className="min-w-[140px]" />
          <datalist id="wh-list">
            {warehouses.map((w) => (
              <option key={w} value={w} />
            ))}
          </datalist>
          <Select
            label="Наличие"
            options={[
              { value: "", label: "Все" },
              { value: "in_stock", label: "В наличии" },
              { value: "out", label: "Нет в наличии" },
            ]}
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            className="min-w-[150px]"
          />
          <Select
            label="Активные"
            options={[
              { value: "1", label: "Только активные" },
              { value: "0", label: "Все" },
            ]}
            value={activeOnly}
            onChange={(e) => setActiveOnly(e.target.value)}
            className="min-w-[160px]"
          />
          <Button type="button" onClick={() => setApplied({ nameQ, warehouse, stock, activeOnly })}>
            Показать
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setNameQ("");
              setWarehouse("");
              setStock("");
              setActiveOnly("1");
              setApplied({ nameQ: "", warehouse: "", stock: "", activeOnly: "1" });
            }}
          >
            <RotateCcw size={14} /> Сброс
          </Button>
        </div>
      </Card>

      {items === null ? (
        <LoadingSpinner />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState title="Склад пуст" description="Добавьте первую запчасть" icon={<Package className="h-10 w-10 text-brand/50" />} />
        </Card>
      ) : (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                  <th className="px-4 py-2">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) => {
                        const next: Record<string, boolean> = {};
                        if (e.target.checked) items.forEach((p) => (next[p.id] = true));
                        setSelected(next);
                      }}
                    />
                  </th>
                  <th className="px-4 py-2">Название</th>
                  <th className="px-4 py-2">Категория</th>
                  <th className="px-4 py-2">Производитель</th>
                  <th className="px-4 py-2">Стоимость</th>
                  <th className="px-4 py-2">Количество</th>
                  <th className="px-4 py-2">Резерв</th>
                  <th className="px-4 py-2">Доступно</th>
                  <th className="px-4 py-2">Склад</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.id} className="border-b border-border/50">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={!!selected[p.id]}
                        onChange={(e) => setSelected((s) => ({ ...s, [p.id]: e.target.checked }))}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2 font-medium">
                        <Package size={14} className="text-brand/60" />
                        {p.name}
                      </div>
                      {p.article && <div className="text-xs text-muted-foreground">арт. {p.article}</div>}
                    </td>
                    <td className="px-4 py-3">{p.category || "—"}</td>
                    <td className="px-4 py-3">{p.manufacturer || "—"}</td>
                    <td className="px-4 py-3">{p.price != null ? formatCurrency(p.price) : "—"}</td>
                    <td className="px-4 py-3">
                      {p.quantity} {p.unit}
                    </td>
                    <td className="px-4 py-3">{p.reservedQuantity || 0}</td>
                    <td className="px-4 py-3 font-medium">
                      {p.available != null ? p.available : Math.max(0, p.quantity - (p.reservedQuantity || 0))} {p.unit}
                    </td>
                    <td className="px-4 py-3">{p.warehouse || "—"}</td>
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
        title="Основные сведения"
        storageKey="spare-part-form"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Наименование *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <Input label="Цена / ед." type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} />
          <Input
            label="Контроль остатка"
            value={form.stockControl}
            onChange={(e) => setForm({ ...form, stockControl: e.target.value })}
            placeholder="напр. мин. 2"
          />
          <Input
            label="Плановая ходимость, км"
            type="number"
            value={form.plannedMileageKm}
            onChange={(e) => setForm({ ...form, plannedMileageKm: e.target.value })}
          />
          <Input label="Артикул" value={form.article} onChange={(e) => setForm({ ...form, article: e.target.value })} />
          <Input label="Штрих-код" value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          <Input
            label="Производитель *"
            value={form.manufacturer}
            onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
          />
          <Input label="Категория *" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Input label="Ед. изм. *" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
          <Input
            label="Количество"
            type="number"
            value={form.quantity}
            onChange={(e) => setForm({ ...form, quantity: e.target.value })}
          />
          <Input label="Склад" value={form.warehouse} onChange={(e) => setForm({ ...form, warehouse: e.target.value })} />
          <div className="sm:col-span-2">
            <Input
              label="Описание"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
        </div>
      </ResizableModal>
    </div>
  );
}
