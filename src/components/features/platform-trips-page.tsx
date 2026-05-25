"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card } from "@/components/ui";
import { ExtendedOrdersTable, type OrderRow } from "@/components/features/extended-orders-table";
import { CargoSearchFilters } from "@/components/features/cargo-search-filters";

export function PlatformTripsPage({
  viewerVatMode,
  basePath = "/shipper",
}: {
  viewerVatMode?: string | null;
  basePath?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);

  const filters = useMemo(() => ({
    pickupCity: searchParams.get("pickupCity") || "",
    dropoffCity: searchParams.get("dropoffCity") || "",
    portCode: searchParams.get("portCode") || "",
    dropoffPortCode: searchParams.get("dropoffPortCode") || "",
    orderDirection: searchParams.get("orderDirection") || "",
    containerType: searchParams.get("containerType") || "",
    minWeight: searchParams.get("minWeight") || "",
    maxWeight: searchParams.get("maxWeight") || "",
    dangerous: searchParams.get("dangerous") || "",
    adrClass: searchParams.get("adrClass") || "",
    readyDateFrom: searchParams.get("readyDateFrom") || "",
    readyDateTo: searchParams.get("readyDateTo") || "",
    dropoffRadius: searchParams.get("dropoffRadius") || "",
  }), [searchParams]);

  useEffect(() => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("scope", "platform");
    setLoading(true);
    fetch(`/api/orders?${params}`)
      .then((r) => r.json())
      .then((data) => setOrders(Array.isArray(data) ? data : []))
      .finally(() => setLoading(false));
  }, [searchParams]);

  function applySearch(values: Record<string, string>) {
    const params = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => {
      if (value && value !== "0") params.set(key, value);
    });
    router.push(`${basePath}/platform?${params}`);
  }

  function resetFilters() {
    router.push(`${basePath}/platform`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Поиск груза</h1>
        <p className="text-muted-foreground">Доступные перевозки на платформе</p>
      </div>

      <Card>
        <CargoSearchFilters
          initialValues={filters}
          onSearch={applySearch}
          onReset={resetFilters}
        />
      </Card>

      <Card title="Доступные перевозки">
        {loading ? (
          <p className="text-muted-foreground py-8 text-center">Загрузка...</p>
        ) : (
          <ExtendedOrdersTable
            orders={orders}
            basePath={basePath}
            showShipper
            hideStatus
            viewerVatMode={viewerVatMode}
          />
        )}
      </Card>
    </div>
  );
}
