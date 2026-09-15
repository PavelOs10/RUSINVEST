"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, Button } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { ExtendedOrdersTable, type OrderRow } from "@/components/features/extended-orders-table";
import { CargoSearchFilters } from "@/components/features/cargo-search-filters";
import { CarrierProposalsPanel } from "@/components/features/carrier-proposals-panel";
import { Bell } from "lucide-react";

export function CarrierMarketplacePage({ viewerVatMode }: { viewerVatMode?: string | null }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [backhaulHint, setBackhaulHint] = useState<string | null>(null);

  const filters = useMemo(() => ({
    q: searchParams.get("q") || "",
    pickupCity: searchParams.get("pickupCity") || "",
    dropoffCity: searchParams.get("dropoffCity") || "",
    portCode: searchParams.get("portCode") || "",
    dropoffPortCode: searchParams.get("dropoffPortCode") || "",
    orderDirection: searchParams.get("orderDirection") || "",
    containerType: searchParams.get("containerType") || "",
    minWeight: searchParams.get("minWeight") || "",
    maxWeight: searchParams.get("maxWeight") || "",
    adrClass: searchParams.get("adrClass") || "",
    readyDateFrom: searchParams.get("readyDateFrom") || "",
    readyDateTo: searchParams.get("readyDateTo") || "",
    readyDatePlusDays: searchParams.get("readyDatePlusDays") || "",
    dropoffRadius: searchParams.get("dropoffRadius") || "",
    packaging: searchParams.get("packaging") || "",
    deliveryDate: searchParams.get("deliveryDate") || "",
    deliveryTime: searchParams.get("deliveryTime") || "",
  }), [searchParams]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("scope", "marketplace");
    setLoading(true);
    fetch(`/api/orders?${params}`)
      .then((r) => r.json())
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .finally(() => setLoading(false));
  }, [searchParams]);

  useEffect(() => {
    const dropoff = searchParams.get("dropoffCity");
    if (!dropoff) {
      setBackhaulHint(null);
      return;
    }
    fetch(`/api/backhaul?city=${encodeURIComponent(dropoff)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.suggestedPickup) {
          setBackhaulHint(
            `Обратный груз: при выгрузке в «${dropoff}» ищите погрузку в «${data.suggestedPickup}» или по пути.`
          );
        } else {
          setBackhaulHint(`Подсказка: грузы с погрузкой в «${dropoff}» и выгрузкой в порт Новороссийск.`);
        }
      })
      .catch(() => setBackhaulHint(null));
  }, [searchParams]);

  function applySearch(values: Record<string, string>) {
    const params = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => {
      if (value && value !== "0") params.set(key, value);
    });
    router.push(`/carrier?${params}`);
  }

  function resetFilters() {
    router.push("/carrier");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Поиск грузов</h1>
          <p className="text-muted-foreground">Активные заявки без назначенного перевозчика</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          onClick={() => alert("Уведомления о новых грузах по маршруту — в разработке (Telegram-бот).")}
        >
          <Bell size={16} />
          Уведомлять о грузах
        </Button>
      </div>

      {backhaulHint && (
        <div className="rounded-xl border border-brand/20 bg-brand/5 px-4 py-3 text-sm text-foreground">
          {backhaulHint}
        </div>
      )}

      <CarrierProposalsPanel />

      {orders.length > 0 && (
        <Card>
          <h2 className="text-sm font-semibold">Подходящие вам грузы</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Ранжирование по экономике и маршруту. Общий поиск ниже не скрывается.
          </p>
          <ul className="mt-3 space-y-2">
            {[...orders]
              .sort((a, b) => Number(b.ratePrice) - Number(a.ratePrice))
              .slice(0, 3)
              .map((order) => (
                <li key={`match-${order.id}`} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">
                    <span className="font-medium text-brand">{order.orderNumber}</span>{" "}
                    <span className="text-muted-foreground">
                      {order.pickupCity} → {order.dropoffCity}
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    {Number(order.ratePrice).toLocaleString("ru-RU")} ₽
                  </span>
                </li>
              ))}
          </ul>
        </Card>
      )}

      <Card>
        <CargoSearchFilters
          initialValues={filters}
          onSearch={applySearch}
          onReset={resetFilters}
        />
      </Card>

      <TableCard tableId="marketplace-orders" title="Доступные перевозки" defaultFontSize={10}>
        {!loading && (
          <p className="text-sm text-muted-foreground mb-3">
            Найдено <span className="font-semibold text-foreground">{orders.length}</span>{" "}
            {orders.length === 1 ? "груз" : orders.length >= 2 && orders.length <= 4 ? "груза" : "грузов"}
          </p>
        )}
        {loading ? (
          <p className="text-muted-foreground py-8 text-center">Загрузка...</p>
        ) : (
          <ExtendedOrdersTable
            orders={orders}
            basePath="/carrier"
            showCarrierActions
            viewerVatMode={viewerVatMode}
          />
        )}
      </TableCard>
    </div>
  );
}
