"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button, Card, StatCard } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { ExtendedOrdersTable, type OrderRow } from "@/components/features/extended-orders-table";
import { ShipperOrdersFilters } from "@/components/features/shipper-orders-filters";
import { NewOrderForm } from "@/components/features/new-order-form";
import { SHIPPER_STATUS_GROUPS } from "@/lib/order-options";
import { Truck, Clock, CheckCircle, Activity } from "lucide-react";

export function ShipperOrdersPage({
  companyName,
  basePath = "/shipper",
  title = "Мои заявки",
  canCreateOrders = true,
}: {
  companyName: string;
  basePath?: string;
  title?: string;
  canCreateOrders?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [repeatFromId, setRepeatFromId] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const filters = useMemo(() => ({
    q: searchParams.get("q") || "",
    pickupCity: searchParams.get("pickupCity") || "",
    dropoffCity: searchParams.get("dropoffCity") || "",
    containerType: searchParams.get("containerType") || "",
    orderDirection: searchParams.get("orderDirection") || "",
    minWeight: searchParams.get("minWeight") || "",
    maxWeight: searchParams.get("maxWeight") || "",
    readyDateFrom: searchParams.get("readyDateFrom") || "",
  }), [searchParams]);

  const activeGroup = searchParams.get("group") || "active";

  useEffect(() => {
    const from = searchParams.get("repeatFrom");
    if (from && canCreateOrders) {
      setRepeatFromId(from);
      setNewOrderOpen(true);
    }
  }, [searchParams, canCreateOrders]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    if (!params.get("group")) params.set("group", "active");
    setLoading(true);
    fetch(`/api/orders?${params}`)
      .then((r) => r.json())
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .finally(() => setLoading(false));
  }, [searchParams, refreshTick]);

  useEffect(() => {
    fetch("/api/orders?stats=1")
      .then((r) => r.json())
      .then(setStats)
      .catch(() => setStats({}));
  }, [refreshTick]);

  function refreshAfterCreate() {
    setRefreshTick((t) => t + 1);
  }

  function applyFilters(values: Record<string, string>) {
    const params = new URLSearchParams();
    const group = searchParams.get("group") || "active";
    params.set("group", group);
    Object.entries(values).forEach(([key, value]) => {
      if (value) params.set(key, value);
    });
    router.push(`${basePath}?${params}`);
  }

  function setGroup(group: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("group", group);
    router.push(`${basePath}?${params}`);
  }

  function resetFilters() {
    router.push(`${basePath}?group=${activeGroup}`);
  }

  function openRepeat(id: string) {
    setRepeatFromId(id);
    setNewOrderOpen(true);
  }

  async function importCsv(file: File) {
    setImporting(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/orders/import", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Импорт не выполнен");
      const created = Array.isArray(data.created) ? data.created.length : Number(data.count) || 0;
      const errors = Array.isArray(data.errors) ? data.errors.length : 0;
      alert(errors ? `Создано ${created}, ошибок ${errors}` : `Создано заявок: ${created || "см. список"}`);
      refreshAfterCreate();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Импорт не выполнен");
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const statCards = [
    { id: "active", title: "Активные", value: stats.active ?? 0, icon: <Activity size={22} /> },
    { id: "in_progress", title: "В работе", value: stats.in_progress ?? 0, icon: <Truck size={22} /> },
    { id: "waiting", title: "В ожидании", value: stats.waiting ?? 0, icon: <Clock size={22} /> },
    { id: "completed", title: "Завершённые", value: stats.completed ?? 0, icon: <CheckCircle size={22} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">{title}</h1>
          <p className="text-muted-foreground">{companyName}</p>
        </div>
        {canCreateOrders && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void importCsv(file);
              }}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={importing}>
              {importing ? "Импорт…" : "Импорт CSV"}
            </Button>
            <Button size="lg" onClick={() => { setRepeatFromId(null); setNewOrderOpen(true); }}>+ Новая заявка</Button>
          </div>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => (
          <button key={card.id} type="button" onClick={() => setGroup(card.id)} className="text-left">
            <div className={activeGroup === card.id ? "rounded-2xl ring-2 ring-brand/40" : ""}>
              <StatCard title={card.title} value={card.value} icon={card.icon} />
            </div>
          </button>
        ))}
      </div>

      <Card>
        <ShipperOrdersFilters
          initialValues={filters}
          onApply={applyFilters}
          onReset={resetFilters}
        />
      </Card>

      <TableCard tableId="shipper-orders" title={SHIPPER_STATUS_GROUPS[activeGroup as keyof typeof SHIPPER_STATUS_GROUPS]?.label || "Заявки"} defaultFontSize={10}>
        {loading ? (
          <p className="text-muted-foreground py-8 text-center">Загрузка...</p>
        ) : (
          <ExtendedOrdersTable
            orders={orders}
            basePath={basePath}
            variant="shipper"
            onRepeat={canCreateOrders ? openRepeat : undefined}
          />
        )}
      </TableCard>

      <ResizableModal
        open={newOrderOpen}
        onClose={() => { setNewOrderOpen(false); setRepeatFromId(null); }}
        title={repeatFromId ? "Повтор заявки" : "Новая заявка на перевозку"}
        subtitle="Контейнер или груз в контейнере"
        storageKey="new-order-form"
        defaultWidthRatio={0.92}
        defaultHeightRatio={0.92}
      >
        <NewOrderForm
          basePath={basePath}
          repeatFromId={repeatFromId}
          onCancel={() => { setNewOrderOpen(false); setRepeatFromId(null); }}
          onCreated={refreshAfterCreate}
        />
      </ResizableModal>
    </div>
  );
}
