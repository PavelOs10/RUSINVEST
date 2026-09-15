"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Bookmark,
  BookOpen,
  Box,
  CircleDot,
  Package,
  Plus,
  Search,
  SlidersHorizontal,
  Undo2,
  Wrench,
  XCircle,
} from "lucide-react";
import { Button, Input, Select, Textarea, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { WarehousePurchasesTab } from "@/components/features/warehouse-purchases-tab";
import { WarehouseInventoryTab } from "@/components/features/warehouse-inventory-tab";
import { cn, formatDate } from "@/lib/utils";
import {
  WAREHOUSE_CATEGORIES,
  STOCK_MOVEMENT_TYPES,
  STOCK_AVAILABILITY_FILTERS,
  formatQty,
  formatRub,
  formatCompactRub,
  movementTypeLabel,
  warehouseCategoryLabel,
  purchaseNeed,
} from "@/lib/warehouse-options";

type Tab = "stock" | "movements" | "purchases" | "inventory";
type OpType = "receipt" | "write_off" | "transfer" | "reserve" | "return" | "adjustment";

type Warehouse = { id: string; name: string; address?: string | null };
type VehicleOpt = { id: string; truckNumber: string; displayName: string | null; makeModel?: string | null; vehicleKind?: string };
type ProblemOpt = {
  id: string;
  number: string;
  title: string;
  vehicleId: string | null;
  vehicle: { truckNumber: string; displayName: string | null } | null;
};

type PartLite = {
  id: string;
  name: string;
  article: string | null;
  oem: string | null;
  category: string | null;
  manufacturer: string | null;
  unit: string;
  minQuantity: number;
  supplier: string | null;
  storageCell: string | null;
  comment: string | null;
  imagePath: string | null;
  isActive?: boolean;
  purchasePrice: number | null;
  averageCost: number | null;
  price: number | null;
  unitCost: number | null;
  receivedAt: string | null;
  quantity: number;
  reservedQuantity: number;
  available: number;
};

type StockRow = {
  id: string;
  sparePartId: string;
  warehouseId: string;
  warehouseName: string;
  storageCell: string | null;
  quantity: number;
  reservedQuantity: number;
  available: number;
  availability: "ok" | "low" | "out";
  needsPurchase: boolean;
  orderQty: number;
  totalQuantity: number;
  totalReserved: number;
  totalAvailable: number;
  part: PartLite;
};

type Movement = {
  id: string;
  type: string;
  occurredAt: string;
  quantity: number;
  quantityDelta: number;
  reservedDelta: number;
  actorName: string;
  basis: string | null;
  comment: string | null;
  reason: string | null;
  unitPrice: number | null;
  totalCost: number | null;
  documentName: string | null;
  sparePart?: { id: string; name: string; article: string | null; unit: string };
  fromWarehouse: { id: string; name: string } | null;
  toWarehouse: { id: string; name: string } | null;
  vehicle: { id: string; truckNumber: string; displayName: string | null } | null;
  problem: { id: string; number: string; title: string } | null;
  quantityAfter?: number | null;
  reservedAfter?: number | null;
};

type FinanceDoc = {
  id: string;
  operationNumber: string;
  type: string;
  title: string;
  amount: number;
  occurredAt: string;
  counterparty: string | null;
};

type PartCard = PartLite & {
  balances: Array<{
    warehouseId: string;
    quantity: number;
    reservedQuantity: number;
    available: number;
    storageCell: string | null;
    warehouse: Warehouse;
  }>;
  movements: Movement[];
  focusWarehouseId: string | null;
  hasMovements?: boolean;
  canDelete?: boolean;
  isActive?: boolean;
};

const emptyAdd = {
  name: "",
  article: "",
  oem: "",
  category: "brakes",
  manufacturer: "",
  warehouseId: "",
  storageCell: "",
  initialQty: "",
  purchasePrice: "",
  supplier: "",
  receivedAt: "",
  minQuantity: "5",
  comment: "",
  unit: "шт.",
};

const OPS: { type: OpType; label: string; icon: typeof ArrowDownToLine }[] = [
  { type: "receipt", label: "Приход", icon: ArrowDownToLine },
  { type: "write_off", label: "Списание", icon: ArrowUpFromLine },
  { type: "transfer", label: "Перемещение", icon: ArrowLeftRight },
  { type: "reserve", label: "Резерв", icon: Bookmark },
  { type: "return", label: "Возврат", icon: Undo2 },
  { type: "adjustment", label: "Корректировка", icon: SlidersHorizontal },
];

function vehicleLabel(v: { truckNumber: string; displayName: string | null; makeModel?: string | null }) {
  return v.displayName || v.makeModel || v.truckNumber;
}

export function WarehousePage() {
  const [tab, setTab] = useState<Tab>("stock");
  const [rows, setRows] = useState<StockRow[] | null>(null);
  const [kpi, setKpi] = useState({ positions: 0, stockValue: 0, low: 0, missing: 0 });
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [manufacturers, setManufacturers] = useState<string[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOpt[]>([]);
  const [problems, setProblems] = useState<ProblemOpt[]>([]);
  const [financeDocs, setFinanceDocs] = useState<FinanceDoc[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("");
  const [manufacturer, setManufacturer] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [stock, setStock] = useState("");
  const [needsPurchase, setNeedsPurchase] = useState(false);
  const [archived, setArchived] = useState(false);
  const [selected, setSelected] = useState<StockRow | null>(null);
  const [card, setCard] = useState<PartCard | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState(emptyAdd);
  const [addPhotos, setAddPhotos] = useState<DropFile[]>([]);
  const [op, setOp] = useState<OpType | null>(null);
  const [opForm, setOpForm] = useState({
    quantity: "1",
    fromWarehouseId: "",
    toWarehouseId: "",
    unitPrice: "",
    basis: "",
    comment: "",
    reason: "",
    vehicleId: "",
    problemId: "",
    occurredAt: "",
    storageCell: "",
    responsible: "",
    bankTransactionId: "",
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [movements, setMovements] = useState<Movement[] | null>(null);
  const [movTotal, setMovTotal] = useState(0);
  const [movPage, setMovPage] = useState(1);
  const [movType, setMovType] = useState("");
  const [movWarehouse, setMovWarehouse] = useState("");
  const [movFrom, setMovFrom] = useState("");
  const [movTo, setMovTo] = useState("");
  const [movActor, setMovActor] = useState("");
  const [movPartId, setMovPartId] = useState("");
  const [movVehicleId, setMovVehicleId] = useState("");
  const [catalogParts, setCatalogParts] = useState<Array<{ id: string; name: string; article: string | null }>>([]);
  const [opFile, setOpFile] = useState<File | null>(null);
  const [editPhotos, setEditPhotos] = useState<DropFile[]>([]);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: "", article: "", oem: "", minQuantity: "", supplier: "", storageCell: "", comment: "", manufacturer: "", category: "" });

  const loadStock = useCallback(async () => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (category) params.set("category", category);
    if (manufacturer) params.set("manufacturer", manufacturer);
    if (warehouseId) params.set("warehouseId", warehouseId);
    if (stock) params.set("stock", stock);
    if (needsPurchase) params.set("needsPurchase", "1");
    if (archived) params.set("archived", "1");
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    const res = await fetch(`/api/warehouse?${params}`);
    const json = await res.json();
    if (!res.ok) {
      setRows([]);
      return;
    }
    setRows(json.rows || []);
    setKpi(json.kpi || { positions: 0, stockValue: 0, low: 0, missing: 0 });
    setWarehouses(json.warehouses || []);
    setManufacturers(json.manufacturers || []);
    setTotal(json.total || 0);
  }, [q, category, manufacturer, warehouseId, stock, needsPurchase, archived, page, pageSize]);

  const loadMeta = useCallback(async () => {
    const res = await fetch("/api/warehouse/meta");
    const json = await res.json();
    if (res.ok) {
      setVehicles(json.vehicles || []);
      setProblems(json.problems || []);
      setCatalogParts(json.parts || []);
      setFinanceDocs(json.financeDocs || []);
      if (json.warehouses?.length) setWarehouses(json.warehouses);
    }
  }, []);

  const loadMovements = useCallback(async () => {
    const params = new URLSearchParams();
    if (movType) params.set("type", movType);
    if (movWarehouse) params.set("warehouseId", movWarehouse);
    if (movPartId) params.set("sparePartId", movPartId);
    if (movVehicleId) params.set("vehicleId", movVehicleId);
    if (movFrom) params.set("from", movFrom);
    if (movTo) params.set("to", movTo);
    if (movActor) params.set("actor", movActor);
    params.set("page", String(movPage));
    params.set("pageSize", "25");
    const res = await fetch(`/api/warehouse/movements?${params}`);
    const json = await res.json();
    if (!res.ok) {
      setMovements([]);
      return;
    }
    setMovements(json.items || []);
    setMovTotal(json.total || 0);
  }, [movType, movWarehouse, movPartId, movVehicleId, movFrom, movTo, movActor, movPage]);

  useEffect(() => {
    loadStock();
  }, [loadStock]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    if (tab === "movements") loadMovements();
  }, [tab, loadMovements]);

  useEffect(() => {
    if (!selected) {
      setCard(null);
      return;
    }
    fetch(`/api/warehouse/parts/${selected.sparePartId}?warehouseId=${selected.warehouseId}`)
      .then((r) => r.json())
      .then((j) => {
        if (j.part) setCard(j.part);
      })
      .catch(() => undefined);
  }, [selected]);

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const fromIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const toIdx = Math.min(total, page * pageSize);

  function openAdd() {
    setAddForm({ ...emptyAdd, warehouseId: warehouses[0]?.id || "" });
    setAddPhotos([]);
    setError("");
    setAddOpen(true);
  }

  function openOp(type: OpType, row?: StockRow | null) {
    const source = row || selected;
    setError("");
    setOp(type);
    setOpFile(null);
    setOpForm({
      quantity: type === "adjustment" ? "0" : "1",
      fromWarehouseId: source?.warehouseId || warehouses[0]?.id || "",
      toWarehouseId: warehouses.find((w) => w.id !== source?.warehouseId)?.id || warehouses[0]?.id || "",
      unitPrice: source?.part.purchasePrice != null ? String(source.part.purchasePrice) : "",
      basis: "",
      comment: "",
      reason: "",
      vehicleId: "",
      problemId: "",
      occurredAt: "",
      storageCell: source?.storageCell || "",
      responsible: "",
      bankTransactionId: "",
    });
  }

  function openEdit() {
    if (!card) return;
    setEditForm({
      name: card.name,
      article: card.article || "",
      oem: card.oem || "",
      minQuantity: String(card.minQuantity || 0),
      supplier: card.supplier || "",
      storageCell: card.storageCell || "",
      comment: card.comment || "",
      manufacturer: card.manufacturer || "",
      category: card.category || "other",
    });
    setEditPhotos(
      card.imagePath
        ? [{ id: "current", name: "Фото", url: `/api/warehouse/parts/${card.id}/photo`, isCover: true }]
        : []
    );
    setEditOpen(true);
  }

  async function submitAdd() {
    setSaving(true);
    setError("");
    const res = await fetch("/api/warehouse/parts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(addForm),
    });
    const json = await res.json();
    if (!res.ok) {
      setSaving(false);
      setError(json.error || "Не удалось сохранить");
      return;
    }
    const id = json.part?.id;
    const cover = addPhotos.find((f) => f.isCover)?.file || addPhotos[0]?.file;
    if (id && cover) {
      const fd = new FormData();
      fd.append("file", cover);
      await fetch(`/api/warehouse/parts/${id}/photo`, { method: "POST", body: fd });
    }
    setSaving(false);
    setAddOpen(false);
    loadStock();
  }

  async function submitOp() {
    if (!selected || !op) return;
    setSaving(true);
    setError("");
    const payload: Record<string, string | number> = {
      type: op,
      sparePartId: selected.sparePartId,
      quantity: Number(opForm.quantity),
    };
    if (op === "receipt" || op === "return") {
      payload.toWarehouseId = opForm.fromWarehouseId;
    } else if (op === "transfer") {
      payload.fromWarehouseId = opForm.fromWarehouseId;
      payload.toWarehouseId = opForm.toWarehouseId;
    } else {
      payload.fromWarehouseId = opForm.fromWarehouseId;
    }
    if (opForm.unitPrice !== "") payload.unitPrice = Number(opForm.unitPrice);
    if (opForm.basis) payload.basis = opForm.basis;
    if (opForm.comment) payload.comment = opForm.comment;
    if (opForm.reason) payload.reason = opForm.reason;
    if (opForm.vehicleId) payload.vehicleId = opForm.vehicleId;
    if (opForm.problemId) payload.problemId = opForm.problemId;
    if (opForm.occurredAt) payload.occurredAt = opForm.occurredAt;
    if (opForm.storageCell) payload.storageCell = opForm.storageCell;
    if (op === "transfer" && opForm.responsible.trim()) payload.actorName = opForm.responsible.trim();
    if (opForm.bankTransactionId) payload.bankTransactionId = opForm.bankTransactionId;

    let res: Response;
    if (opFile) {
      const fd = new FormData();
      Object.entries(payload).forEach(([k, v]) => fd.append(k, String(v)));
      fd.append("file", opFile);
      res = await fetch("/api/warehouse/operations", { method: "POST", body: fd });
    } else {
      res = await fetch("/api/warehouse/operations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Операция не выполнена");
      return;
    }
    setOp(null);
    setOpFile(null);
    await loadStock();
    if (selected) {
      const j = await fetch(`/api/warehouse/parts/${selected.sparePartId}?warehouseId=${selected.warehouseId}`).then((r) => r.json());
      if (j.part) setCard(j.part);
    }
  }

  async function submitEdit() {
    if (!card) return;
    setSaving(true);
    const res = await fetch(`/api/warehouse/parts/${card.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editForm),
    });
    const json = await res.json();
    if (!res.ok) {
      setSaving(false);
      setError(json.error || "Не удалось сохранить");
      return;
    }
    const cover = editPhotos.find((f) => f.isCover)?.file || editPhotos.find((f) => f.file)?.file;
    if (cover) {
      const fd = new FormData();
      fd.append("file", cover);
      await fetch(`/api/warehouse/parts/${card.id}/photo`, { method: "POST", body: fd });
    }
    setSaving(false);
    setEditOpen(false);
    loadStock();
    if (selected) {
      const j = await fetch(`/api/warehouse/parts/${card.id}?warehouseId=${selected.warehouseId}`).then((r) => r.json());
      if (j.part) setCard(j.part);
    }
  }

  async function archiveCard() {
    if (!card) return;
    if (card.isActive === false) {
      if (!confirm("Восстановить позицию в остатки?")) return;
      await fetch(`/api/warehouse/parts/${card.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: true }),
      });
    } else if (card.canDelete) {
      if (!confirm("Движений и связанных документов нет — позиция будет удалена безвозвратно. Продолжить?")) return;
      await fetch(`/api/warehouse/parts/${card.id}`, { method: "DELETE" });
    } else {
      if (!confirm("Архивировать позицию? Карточка скроется из остатков, история движений сохранится.")) return;
      await fetch(`/api/warehouse/parts/${card.id}`, { method: "DELETE" });
    }
    setSelected(null);
    setCard(null);
    loadStock();
  }

  function resetFilters() {
    setQ("");
    setCategory("");
    setManufacturer("");
    setWarehouseId("");
    setStock("");
    setNeedsPurchase(false);
    setArchived(false);
    setPage(1);
  }

  const filtersActive = Boolean(q || category || manufacturer || warehouseId || stock || needsPurchase || archived);

  const needHint = selected
    ? purchaseNeed(selected.totalAvailable, selected.part.minQuantity || 0)
    : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Склад</h1>
          <p className="mt-1 text-sm text-muted-foreground">Запчасти и расходные материалы автопарка</p>
        </div>
        <Button onClick={openAdd} className="rounded-xl px-4">
          <Plus size={16} /> Добавить
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon={<Box size={16} />} value={kpi.positions.toLocaleString("ru-RU")} label="позиций" />
        <Kpi icon={<span className="text-sm font-bold">₽</span>} value={formatCompactRub(kpi.stockValue)} label="стоимость остатков" />
        <Kpi icon={<AlertTriangle size={16} className="text-amber-500" />} value={String(kpi.low)} label="заканчиваются" tone="warn" />
        <Kpi icon={<XCircle size={16} className="text-red-500" />} value={String(kpi.missing)} label="отсутствуют" tone="danger" />
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-border">
        {(
          [
            ["stock", "Остатки"],
            ["movements", "Движения"],
            ["purchases", "Закупки"],
            ["inventory", "Инвентаризация"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={cn(
              "border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              tab === id ? "border-brand text-brand" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "stock" && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-3">
            <Card className="!p-3">
              <div className="flex flex-wrap items-end gap-2">
                <div className="relative min-w-[220px] flex-1">
                  <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    placeholder="Поиск по названию / артикулу / OEM"
                    value={q}
                    onChange={(e) => {
                      setPage(1);
                      setQ(e.target.value);
                    }}
                    className="pl-9"
                  />
                </div>
                <Select
                  options={[{ value: "", label: "Категория" }, ...WAREHOUSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]}
                  value={category}
                  onChange={(e) => {
                    setPage(1);
                    setCategory(e.target.value);
                  }}
                  className="w-[160px]"
                />
                <Select
                  options={[{ value: "", label: "Производитель" }, ...manufacturers.map((m) => ({ value: m, label: m }))]}
                  value={manufacturer}
                  onChange={(e) => {
                    setPage(1);
                    setManufacturer(e.target.value);
                  }}
                  className="w-[160px]"
                />
                <Select
                  options={[{ value: "", label: "Склад" }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
                  value={warehouseId}
                  onChange={(e) => {
                    setPage(1);
                    setWarehouseId(e.target.value);
                  }}
                  className="w-[160px]"
                />
                <Select
                  options={[...STOCK_AVAILABILITY_FILTERS]}
                  value={stock}
                  onChange={(e) => {
                    setPage(1);
                    setStock(e.target.value);
                  }}
                  className="w-[150px]"
                />
                <Button
                  type="button"
                  variant={needsPurchase ? "primary" : "outline"}
                  size="sm"
                  className={cn(!needsPurchase && "border-brand text-brand")}
                  onClick={() => {
                    setPage(1);
                    setNeedsPurchase((v) => !v);
                  }}
                >
                  Требует закупки
                </Button>
                <Button
                  type="button"
                  variant={archived ? "primary" : "outline"}
                  size="sm"
                  onClick={() => {
                    setPage(1);
                    setArchived((v) => !v);
                  }}
                >
                  Архив
                </Button>
                {filtersActive && (
                  <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                    Сбросить фильтры
                  </Button>
                )}
              </div>
            </Card>

            {rows === null ? (
              <LoadingSpinner />
            ) : rows.length === 0 ? (
              <Card>
                <EmptyState
                  title="Нет позиций"
                  description="Добавьте первую позицию или сбросьте фильтры"
                  icon={<Package className="h-10 w-10 text-brand/50" />}
                />
                {filtersActive && (
                  <div className="mt-3 text-center">
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      Сбросить фильтры
                    </Button>
                  </div>
                )}
              </Card>
            ) : (
              <Card noPadding>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1100px] text-sm" data-table-id="warehouse-stock">
                    <thead>
                      <tr className="border-b border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                        <th className="px-3 py-2">Наименование</th>
                        <th className="px-3 py-2">Артикул / OEM</th>
                        <th className="px-3 py-2">Категория</th>
                        <th className="px-3 py-2">Производитель</th>
                        <th className="px-3 py-2">Склад</th>
                        <th className="px-3 py-2">В наличии</th>
                        <th className="px-3 py-2">Зарезервировано</th>
                        <th className="px-3 py-2">Доступно</th>
                        <th className="px-3 py-2">Цена</th>
                        <th className="px-3 py-2">Действия</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => {
                        const active = selected?.id === r.id;
                        return (
                          <tr
                            key={r.id}
                            onClick={() => setSelected(r)}
                            className={cn(
                              "cursor-pointer border-b border-border/50 transition-colors",
                              active ? "bg-brand/10 no-zebra" : "hover:bg-surface-hover"
                            )}
                          >
                            <td className="px-3 py-2.5">
                              <div className="font-medium">{r.part.name}</div>
                              {r.needsPurchase && (
                                <div className="mt-0.5 text-[11px] font-medium text-amber-700">Требует закупки · заказать {r.orderQty} {r.part.unit}</div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs">{r.part.article || r.part.oem || "—"}</td>
                            <td className="px-3 py-2.5">{warehouseCategoryLabel(r.part.category)}</td>
                            <td className="px-3 py-2.5">{r.part.manufacturer || "—"}</td>
                            <td className="px-3 py-2.5">{r.warehouseName}</td>
                            <td className="px-3 py-2.5">{formatQty(r.quantity, r.part.unit)}</td>
                            <td className="px-3 py-2.5">{formatQty(r.reservedQuantity, r.part.unit)}</td>
                            <td className="px-3 py-2.5">
                              <AvailabilityCell row={r} />
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">{r.part.unitCost != null ? `${formatRub(r.part.unitCost)}/${r.part.unit.replace(".", "")}` : "—"}</td>
                            <td className="px-3 py-2.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelected(r);
                                }}
                              >
                                Открыть
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
                  <div>
                    Показано {fromIdx}–{toIdx} из {total.toLocaleString("ru-RU")}
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-border px-2 py-1 disabled:opacity-40">
                      ‹
                    </button>
                    <span>
                      {page} / {pages}
                    </span>
                    <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-border px-2 py-1 disabled:opacity-40">
                      ›
                    </button>
                    <Select
                      options={[
                        { value: "25", label: "25" },
                        { value: "50", label: "50" },
                        { value: "100", label: "100" },
                      ]}
                      value={String(pageSize)}
                      onChange={(e) => {
                        setPage(1);
                        setPageSize(Number(e.target.value));
                      }}
                      className="w-[72px]"
                    />
                    <span>Строк на странице</span>
                  </div>
                </div>
              </Card>
            )}
          </div>

          <aside className="space-y-3 lg:sticky lg:top-4">
            {!selected || !card ? (
              <Card className="text-sm text-muted-foreground">Выберите позицию в таблице, чтобы открыть карточку, историю и операции.</Card>
            ) : (
              <>
                <Card className="!p-4">
                  <div className="mb-3 flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs uppercase tracking-wide text-muted-foreground">Карточка позиции</div>
                      <h2 className="text-base font-semibold leading-snug">{card.name}</h2>
                    </div>
                    <Button size="sm" variant="ghost" onClick={openEdit}>
                      Редактировать
                    </Button>
                  </div>
                  {card.imagePath && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/api/warehouse/parts/${card.id}/photo`} alt="" className="mb-3 h-28 w-full rounded-xl object-cover" />
                  )}
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
                    <Fact label="Артикул" value={card.article || "—"} />
                    <Fact label="OEM" value={card.oem || "—"} />
                    <Fact label="Производитель" value={card.manufacturer || "—"} />
                    <Fact label="Категория" value={warehouseCategoryLabel(card.category)} />
                    <Fact label="В наличии" value={formatQty(selected.quantity, card.unit)} />
                    <Fact label="Резерв" value={formatQty(selected.reservedQuantity, card.unit)} />
                    <Fact label="Доступно" value={formatQty(selected.available, card.unit)} />
                    <Fact label="Закупочная" value={formatRub(card.purchasePrice)} />
                    <Fact label="Средняя стоимость" value={formatRub(card.averageCost)} />
                    <Fact label="Склад" value={selected.warehouseName} />
                    <Fact label="Ячейка" value={selected.storageCell || "—"} />
                    <Fact label="Мин. остаток" value={formatQty(card.minQuantity, card.unit)} />
                    <Fact label="Поставщик" value={card.supplier || "—"} />
                    <Fact label="Последняя поставка" value={formatDate(card.receivedAt)} />
                  </dl>
                  {needHint?.needsPurchase && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      В наличии {needHint.available}; минимальный остаток {needHint.minQuantity}; нужно заказать {needHint.orderQty}.
                    </div>
                  )}
                  {card.comment && <p className="mt-3 text-xs text-muted-foreground">{card.comment}</p>}
                  {card.isActive === false && (
                    <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">Позиция в архиве</div>
                  )}
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" onClick={openEdit}>
                      Редактировать
                    </Button>
                    <Button size="sm" variant="outline" onClick={archiveCard}>
                      {card.isActive === false ? "Восстановить" : card.canDelete ? "Удалить" : "Архивировать"}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setMovPartId(card.id); setTab("movements"); }}>
                      История движений
                    </Button>
                  </div>
                  {card.balances.length > 1 && (
                    <div className="mt-3 text-xs text-muted-foreground">
                      По складам:{" "}
                      {card.balances.map((b) => `${b.warehouse.name} ${b.quantity}`).join(" · ")} {card.unit}. Всего {card.quantity} {card.unit}.
                    </div>
                  )}
                </Card>

                <Card className="!p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-sm font-semibold">История движений</div>
                    <button type="button" className="text-xs text-brand hover:underline" onClick={() => setTab("movements")}>
                      Все движения ›
                    </button>
                  </div>
                  <ul className="space-y-2">
                    {(card.movements || []).slice(0, 12).map((m) => (
                      <li key={m.id} className="flex gap-2 text-sm">
                        <span className={cn("w-12 shrink-0 font-semibold", m.quantityDelta > 0 ? "text-emerald-600" : m.quantityDelta < 0 ? "text-red-600" : "text-amber-700")}>
                          {m.quantityDelta > 0 ? `+${m.quantity}` : m.quantityDelta < 0 ? `−${m.quantity}` : `${m.quantity}`}
                        </span>
                        <div className="min-w-0">
                          <div>{movementTypeLabel(m.type)}</div>
                          <div className="text-[11px] text-muted-foreground">
                            {formatDate(m.occurredAt)} · {m.actorName}
                            {m.unitPrice != null ? ` · ${formatRub(m.unitPrice)}` : ""}
                            {" · "}
                            {warehouseMoveLabel(m)}
                          </div>
                          {(m.documentName || m.problem) && (
                            <div className="text-[11px]">
                              {m.documentName && (
                                <a href={`/api/warehouse/movements/${m.id}/document`} className="text-brand hover:underline" target="_blank" rel="noreferrer">
                                  {m.documentName}
                                </a>
                              )}
                              {m.problem && (
                                <span className="text-muted-foreground">
                                  {m.documentName ? " · " : ""}
                                  {m.problem.number}: {m.problem.title}
                                </span>
                              )}
                            </div>
                          )}
                          {m.quantityAfter != null && (
                            <div className="text-[11px] text-muted-foreground">Остаток после: {m.quantityAfter}</div>
                          )}
                        </div>
                      </li>
                    ))}
                    {(!card.movements || card.movements.length === 0) && <li className="text-xs text-muted-foreground">Движений пока нет</li>}
                  </ul>
                </Card>

                <Card className="!p-4">
                  <div className="mb-2 text-sm font-semibold">Операции</div>
                  <div className="grid grid-cols-2 gap-2">
                    {OPS.map((item) => (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => openOp(item.type, selected)}
                        className="flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-left text-sm hover:border-brand/40 hover:bg-brand/5"
                      >
                        <item.icon size={15} className="text-brand" />
                        {item.label}
                      </button>
                    ))}
                  </div>
                </Card>

                <Card className="!p-4">
                  <div className="mb-2 text-sm font-semibold">Связь с ремонтом</div>
                  <div className="flex items-center justify-between gap-1 text-[11px] text-muted-foreground">
                    <FlowStep icon={<AlertTriangle size={14} />} label="Проблема" href="/carrier/fleet/maintenance" />
                    <span className="text-border">—</span>
                    <FlowStep icon={<Bookmark size={14} />} label="Зарезервировать" onClick={() => openOp("reserve", selected)} />
                    <span className="text-border">—</span>
                    <FlowStep icon={<Wrench size={14} />} label="Списать в ремонт" onClick={() => openOp("write_off", selected)} />
                    <span className="text-border">—</span>
                    <FlowStep icon={<BookOpen size={14} />} label="Сервисная книжка" href="/carrier/fleet/service-book" />
                  </div>
                </Card>
              </>
            )}
          </aside>
        </div>
      )}

      {tab === "movements" && (
        <Card noPadding>
          <div className="flex flex-wrap items-end gap-2 border-b border-border p-3">
            <Select
              options={[{ value: "", label: "Тип операции" }, ...STOCK_MOVEMENT_TYPES.map((t) => ({ value: t.value, label: t.label }))]}
              value={movType}
              onChange={(e) => {
                setMovPage(1);
                setMovType(e.target.value);
              }}
              className="w-[180px]"
            />
            <Select
              options={[{ value: "", label: "Склад" }, ...warehouses.map((w) => ({ value: w.id, label: w.name }))]}
              value={movWarehouse}
              onChange={(e) => {
                setMovPage(1);
                setMovWarehouse(e.target.value);
              }}
              className="w-[160px]"
            />
            <Select
              options={[
                { value: "", label: "Позиция" },
                ...catalogParts.map((p) => ({
                  value: p.id,
                  label: p.article ? `${p.name} [${p.article}]` : p.name,
                })),
              ]}
              value={movPartId}
              onChange={(e) => {
                setMovPage(1);
                setMovPartId(e.target.value);
              }}
              className="w-[220px]"
            />
            <Select
              options={[
                { value: "", label: "ТС" },
                ...vehicles.filter((v) => v.vehicleKind !== "trailer").map((v) => ({ value: v.id, label: vehicleLabel(v) })),
              ]}
              value={movVehicleId}
              onChange={(e) => {
                setMovPage(1);
                setMovVehicleId(e.target.value);
              }}
              className="w-[180px]"
            />
            <DateInput label="С" value={movFrom} onChange={(e) => setMovFrom(e.target.value)} className="w-[140px]" />
            <DateInput label="По" value={movTo} onChange={(e) => setMovTo(e.target.value)} className="w-[140px]" />
            <Input label="Пользователь" value={movActor} onChange={(e) => setMovActor(e.target.value)} className="w-[160px]" />
          </div>
          {movements === null ? (
            <div className="p-8">
              <LoadingSpinner />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-sm" data-table-id="warehouse-movements">
                <thead>
                  <tr className="border-b border-border text-left text-[11px] uppercase text-muted-foreground">
                    <th className="px-3 py-2">Дата</th>
                    <th className="px-3 py-2">Операция</th>
                    <th className="px-3 py-2">Позиция</th>
                    <th className="px-3 py-2">Кол-во</th>
                    <th className="px-3 py-2">Цена</th>
                    <th className="px-3 py-2">Склад</th>
                    <th className="px-3 py-2">Документ / ремонт</th>
                    <th className="px-3 py-2">Пользователь</th>
                    <th className="px-3 py-2">Остаток после</th>
                    <th className="px-3 py-2">Основание</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((m) => (
                    <tr key={m.id} className="border-b border-border/50">
                      <td className="px-3 py-2 whitespace-nowrap">{formatDate(m.occurredAt)}</td>
                      <td className="px-3 py-2">{movementTypeLabel(m.type)}</td>
                      <td className="px-3 py-2">{m.sparePart?.name}</td>
                      <td className={cn("px-3 py-2 font-medium", m.quantityDelta > 0 ? "text-emerald-600" : m.quantityDelta < 0 ? "text-red-600" : "")}>
                        {m.quantityDelta > 0 ? "+" : m.quantityDelta < 0 ? "−" : ""}
                        {m.quantity} {m.sparePart?.unit}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{m.unitPrice != null ? formatRub(m.unitPrice) : "—"}</td>
                      <td className="px-3 py-2">{warehouseMoveLabel(m)}</td>
                      <td className="px-3 py-2">
                        {m.documentName ? (
                          <a href={`/api/warehouse/movements/${m.id}/document`} className="text-brand hover:underline" target="_blank" rel="noreferrer">
                            {m.documentName}
                          </a>
                        ) : m.problem ? (
                          <span>
                            {m.problem.number}: {m.problem.title}
                          </span>
                        ) : m.vehicle ? (
                          vehicleLabel(m.vehicle)
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-3 py-2">{m.actorName}</td>
                      <td className="px-3 py-2">{m.quantityAfter != null ? m.quantityAfter : "—"}</td>
                      <td className="px-3 py-2">{m.reason || m.basis || m.comment || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-3 py-2 text-xs text-muted-foreground">
                {movements.length} из {movTotal.toLocaleString("ru-RU")}
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === "purchases" && (
        <WarehousePurchasesTab warehouses={warehouses} financeDocs={financeDocs} onStockChanged={() => { loadStock(); loadMeta(); }} />
      )}

      {tab === "inventory" && (
        <WarehouseInventoryTab warehouses={warehouses} onStockChanged={() => { loadStock(); loadMeta(); }} />
      )}

      <ResizableModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        title="Карточка позиции"
        subtitle="Номенклатура склада. Количество задаётся первичным приходом, не ручным остатком."
        storageKey="warehouse-part-card"
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submitAdd} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Наименование *" value={addForm.name} onChange={(e) => setAddForm({ ...addForm, name: e.target.value })} />
          <Input label="Артикул / OEM" value={addForm.article} onChange={(e) => setAddForm({ ...addForm, article: e.target.value, oem: e.target.value })} />
          <Select
            label="Категория *"
            options={WAREHOUSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            value={addForm.category}
            onChange={(e) => setAddForm({ ...addForm, category: e.target.value })}
          />
          <Input label="Производитель *" value={addForm.manufacturer} onChange={(e) => setAddForm({ ...addForm, manufacturer: e.target.value })} />
          <Select
            label="Склад *"
            options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
            value={addForm.warehouseId}
            onChange={(e) => setAddForm({ ...addForm, warehouseId: e.target.value })}
          />
          <Input label="Место хранения / ячейка" value={addForm.storageCell} onChange={(e) => setAddForm({ ...addForm, storageCell: e.target.value })} />
          <Input label="Количество при первичном приходе" type="number" value={addForm.initialQty} onChange={(e) => setAddForm({ ...addForm, initialQty: e.target.value })} />
          <Input label="Закупочная цена" type="number" value={addForm.purchasePrice} onChange={(e) => setAddForm({ ...addForm, purchasePrice: e.target.value })} />
          <Input label="Поставщик" value={addForm.supplier} onChange={(e) => setAddForm({ ...addForm, supplier: e.target.value })} />
          <DateInput label="Дата поступления" value={addForm.receivedAt} onChange={(e) => setAddForm({ ...addForm, receivedAt: e.target.value })} />
          <Input label="Минимальный остаток" type="number" value={addForm.minQuantity} onChange={(e) => setAddForm({ ...addForm, minQuantity: e.target.value })} />
          <Input label="Ед. изм." value={addForm.unit} onChange={(e) => setAddForm({ ...addForm, unit: e.target.value })} />
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={addForm.comment} onChange={(e) => setAddForm({ ...addForm, comment: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Фото</label>
            <FileDropzone
              files={addPhotos}
              onChange={setAddPhotos}
              accept="image/jpeg,image/png,image/webp"
              label="Перетащите фото или нажмите, чтобы выбрать"
              coverHint="Нажмите на фото, чтобы сделать его первым"
            />
          </div>
        </div>
      </ResizableModal>

      <ResizableModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Реквизиты позиции"
        subtitle="Количество меняется только операциями"
        storageKey="warehouse-part-edit"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submitEdit} disabled={saving}>
              Сохранить
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Input label="Наименование" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
          <Input label="Артикул" value={editForm.article} onChange={(e) => setEditForm({ ...editForm, article: e.target.value })} />
          <Input label="OEM" value={editForm.oem} onChange={(e) => setEditForm({ ...editForm, oem: e.target.value })} />
          <Input label="Производитель" value={editForm.manufacturer} onChange={(e) => setEditForm({ ...editForm, manufacturer: e.target.value })} />
          <Select
            label="Категория"
            options={WAREHOUSE_CATEGORIES.map((c) => ({ value: c.value, label: c.label }))}
            value={editForm.category}
            onChange={(e) => setEditForm({ ...editForm, category: e.target.value })}
          />
          <Input label="Минимальный остаток" type="number" value={editForm.minQuantity} onChange={(e) => setEditForm({ ...editForm, minQuantity: e.target.value })} />
          <Input label="Поставщик" value={editForm.supplier} onChange={(e) => setEditForm({ ...editForm, supplier: e.target.value })} />
          <Input label="Ячейка" value={editForm.storageCell} onChange={(e) => setEditForm({ ...editForm, storageCell: e.target.value })} />
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={editForm.comment} onChange={(e) => setEditForm({ ...editForm, comment: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-sm font-medium text-foreground/80">Фото</label>
            <FileDropzone
              files={editPhotos}
              onChange={setEditPhotos}
              accept="image/jpeg,image/png,image/webp"
              label="Перетащите фото или нажмите. Нажмите на снимок, чтобы сделать его первым"
            />
          </div>
        </div>
      </ResizableModal>

      <ResizableModal
        open={!!op}
        onClose={() => setOp(null)}
        title={OPS.find((o) => o.type === op)?.label || "Операция"}
        subtitle="Остаток изменится только этой операцией и попадёт в историю"
        storageKey="warehouse-operation"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOp(null)}>
              Отмена
            </Button>
            <Button onClick={submitOp} disabled={saving}>
              Провести
            </Button>
          </>
        }
      >
        {error && <p className="mb-3 text-sm text-red-600">{error}</p>}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {(op === "receipt" || op === "write_off" || op === "reserve" || op === "return" || op === "adjustment") && (
            <Select
              label="Склад"
              options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
              value={opForm.fromWarehouseId}
              onChange={(e) => setOpForm({ ...opForm, fromWarehouseId: e.target.value })}
            />
          )}
          {op === "transfer" && (
            <>
              <Select
                label="Склад-источник"
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                value={opForm.fromWarehouseId}
                onChange={(e) => setOpForm({ ...opForm, fromWarehouseId: e.target.value })}
              />
              <Select
                label="Склад-получатель"
                options={warehouses.map((w) => ({ value: w.id, label: w.name }))}
                value={opForm.toWarehouseId}
                onChange={(e) => setOpForm({ ...opForm, toWarehouseId: e.target.value })}
              />
              <Input
                label="Ответственный"
                value={opForm.responsible}
                onChange={(e) => setOpForm({ ...opForm, responsible: e.target.value })}
                placeholder="Если не указать — текущий пользователь"
              />
            </>
          )}
          <Input
            label={op === "adjustment" ? "Изменение (+ приход / − списание)" : "Количество"}
            type="number"
            step="any"
            value={opForm.quantity}
            onChange={(e) => setOpForm({ ...opForm, quantity: e.target.value })}
          />
          {op === "receipt" && (
            <Input label="Цена за единицу" type="number" value={opForm.unitPrice} onChange={(e) => setOpForm({ ...opForm, unitPrice: e.target.value })} />
          )}
          <DateInput label="Дата" type="datetime-local" value={opForm.occurredAt} onChange={(e) => setOpForm({ ...opForm, occurredAt: e.target.value })} />
          {(op === "write_off" || op === "reserve" || op === "return") && (
            <>
              <Select
                label="ТС"
                options={[{ value: "", label: "Не указано" }, ...vehicles.filter((v) => v.vehicleKind !== "trailer").map((v) => ({ value: v.id, label: vehicleLabel(v) }))]}
                value={opForm.vehicleId}
                onChange={(e) => setOpForm({ ...opForm, vehicleId: e.target.value })}
              />
              <Select
                label="Проблема / ремонт"
                options={[
                  { value: "", label: "Не указано" },
                  ...problems.map((p) => ({
                    value: p.id,
                    label: `${p.number} · ${p.title}`,
                  })),
                ]}
                value={opForm.problemId}
                onChange={(e) => setOpForm({ ...opForm, problemId: e.target.value })}
              />
            </>
          )}
          <Input label="Основание" value={opForm.basis} onChange={(e) => setOpForm({ ...opForm, basis: e.target.value })} />
          {(op === "receipt" || op === "write_off") && (
            <Select
              label="Финансовый документ"
              options={[
                { value: "", label: "Не связывать — склад не создаёт дубль" },
                ...financeDocs.map((d) => ({
                  value: d.id,
                  label: `${d.operationNumber} · ${d.title}`,
                })),
              ]}
              value={opForm.bankTransactionId}
              onChange={(e) => setOpForm({ ...opForm, bankTransactionId: e.target.value })}
            />
          )}
          {op === "adjustment" && (
            <div className="sm:col-span-2">
              <Textarea label="Причина *" value={opForm.reason} onChange={(e) => setOpForm({ ...opForm, reason: e.target.value })} />
            </div>
          )}
          <div className="sm:col-span-2">
            <Textarea label="Комментарий" value={opForm.comment} onChange={(e) => setOpForm({ ...opForm, comment: e.target.value })} />
          </div>
          <div className="sm:col-span-2">
            <label className="text-sm font-medium text-foreground/80">Документ</label>
            <input type="file" className="mt-1 block text-sm" onChange={(e) => setOpFile(e.target.files?.[0] || null)} />
            <p className="mt-1 text-[11px] text-muted-foreground">Накладная, акт или существующий финансовый документ. Склад не создаёт дубль финансовой операции.</p>
          </div>
        </div>
      </ResizableModal>
    </div>
  );
}

function Kpi({
  icon,
  value,
  label,
  tone,
}: {
  icon: React.ReactNode;
  value: string;
  label: string;
  tone?: "warn" | "danger";
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-surface-hover text-muted-foreground">{icon}</span>
      <div>
        <div className={cn("text-lg font-bold leading-none", tone === "warn" && "text-amber-600", tone === "danger" && "text-red-600")}>{value}</div>
        <div className="mt-1 text-xs text-muted-foreground">{label}</div>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function AvailabilityCell({ row }: { row: StockRow }) {
  if (row.availability === "out") {
    return <span className="font-medium text-red-600">Нет в наличии</span>;
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <CircleDot size={10} className={row.availability === "low" ? "text-amber-500" : "text-emerald-500"} />
      <span className={row.availability === "low" ? "text-amber-700" : undefined}>
        {formatQty(row.available, row.part.unit)}
        {row.availability === "low" ? " · заканчивается" : ""}
      </span>
    </span>
  );
}

function FlowStep({ icon, label, href, onClick }: { icon: React.ReactNode; label: string; href?: string; onClick?: () => void }) {
  const inner = (
    <span className="flex flex-col items-center gap-1 text-center">
      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-surface">{icon}</span>
      {label}
    </span>
  );
  if (href) return <Link href={href} className="hover:text-brand">{inner}</Link>;
  return (
    <button type="button" className="hover:text-brand" onClick={onClick}>
      {inner}
    </button>
  );
}

function warehouseMoveLabel(m: Movement) {
  if (m.type === "transfer" && m.fromWarehouse && m.toWarehouse) return `${m.fromWarehouse.name} → ${m.toWarehouse.name}`;
  return m.toWarehouse?.name || m.fromWarehouse?.name || "—";
}
