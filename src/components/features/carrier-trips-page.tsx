"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, Button } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { CarrierTripsTable, tripPaymentView, type CarrierTripRow } from "@/components/features/carrier-trips-table";
import {
  CarrierTripsFilters,
  defaultCarrierTripsPeriod,
  type CarrierTripsFilterValues,
} from "@/components/features/carrier-trips-filters";
import { isCarrierOwnOrder, formatOrderRoute, formatVehiclePlate, formatTrailerPlate } from "@/lib/order-options";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatDueDate } from "@/lib/client-payment";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { Plus, Copy, RefreshCw, Ban, RotateCcw, Table2 } from "lucide-react";
import { DeletionBanner } from "@/components/features/trash-page";

/** «8 заявок» / «1 заявка» / «2 заявки» */
function pluralRu(count: number, one: string, few: string, many: string) {
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return many;
  const mod10 = count % 10;
  if (mod10 === 1) return one;
  if (mod10 >= 2 && mod10 <= 4) return few;
  return many;
}

function periodPhrase(dateFrom: string, dateTo: string) {
  if (dateFrom && dateTo) return `За период ${formatDate(dateFrom)}–${formatDate(dateTo)}`;
  if (dateFrom) return `С ${formatDate(dateFrom)}`;
  if (dateTo) return `По ${formatDate(dateTo)}`;
  return "За всё время";
}

/**
 * Ремарки B‑8: единый список без вкладок «В работе / Ожидает оплаты / Завершённые».
 * Сортировка по дате погрузки (новые сверху) + фильтры / период сверху.
 */
export function CarrierTripsPage({ trips }: { trips: CarrierTripRow[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Первое открытие без периода в URL — подставляем текущий месяц (пустых дат быть не должно).
  // Пустой период возможен только осознанно: чип «За всё время» ставит period=all.
  const rawFrom = searchParams.get("from") || "";
  const rawTo = searchParams.get("to") || "";
  const isAllTime = searchParams.get("period") === "all";
  const showMarked = searchParams.get("marked") === "1";
  const needsDefaultPeriod = !rawFrom && !rawTo && !isAllTime;

  const filters: CarrierTripsFilterValues = useMemo(() => {
    const period = needsDefaultPeriod ? defaultCarrierTripsPeriod() : { from: rawFrom, to: rawTo };
    return {
      q: searchParams.get("q") || "",
      source: searchParams.get("source") || "",
      status: searchParams.get("status") || "",
      payment: searchParams.get("payment") || "",
      direction: searchParams.get("direction") || "",
      driver: searchParams.get("driver") || "",
      route: searchParams.get("route") || "",
      customer: searchParams.get("customer") || "",
      dateFrom: period.from,
      dateTo: period.to,
    };
  }, [searchParams, needsDefaultPeriod, rawFrom, rawTo]);

  useEffect(() => {
    if (!needsDefaultPeriod) return;
    const params = new URLSearchParams(searchParams.toString());
    params.set("from", filters.dateFrom);
    params.set("to", filters.dateTo);
    router.replace(`/carrier/trips?${params}`, { scroll: false });
  }, [needsDefaultPeriod, filters.dateFrom, filters.dateTo, searchParams, router]);

  const markedCount = useMemo(
    () => trips.filter((trip) => trip.order.markedForDeletion).length,
    [trips]
  );
  const activeCount = trips.length - markedCount;

  const filtered = useMemo(() => {
    let list = [...trips];

    list = list.filter((trip) => Boolean(trip.order.markedForDeletion) === showMarked);

    if (filters.source) {
      list = list.filter((trip) =>
        filters.source === "own" ? isCarrierOwnOrder(trip.order) : !isCarrierOwnOrder(trip.order)
      );
    }
    if (filters.status) {
      list = list.filter((trip) => trip.status === filters.status);
    }
    if (filters.payment) {
      list = list.filter((trip) => tripPaymentView(trip).status === filters.payment);
    }
    if (filters.customer.trim()) {
      const c = filters.customer.trim().toLowerCase();
      list = list.filter((trip) => {
        const name = isCarrierOwnOrder(trip.order)
          ? trip.order.externalCustomerName
          : trip.order.shipperCompany?.companyName || trip.order.externalCustomerName;
        return String(name || "").toLowerCase().includes(c);
      });
    }
    if (filters.direction) {
      list = list.filter((trip) => trip.order.orderDirection === filters.direction);
    }
    if (filters.driver.trim()) {
      const d = filters.driver.trim().toLowerCase();
      list = list.filter((trip) => trip.assignedDriver?.fullName?.toLowerCase().includes(d));
    }
    if (filters.route.trim()) {
      const r = filters.route.trim().toLowerCase();
      list = list.filter(
        (trip) =>
          trip.order.pickupCity?.toLowerCase().includes(r) || trip.order.dropoffCity?.toLowerCase().includes(r)
      );
    }
    if (filters.dateFrom) {
      const from = new Date(filters.dateFrom).getTime();
      list = list.filter((trip) => new Date(trip.order.readyDate).getTime() >= from);
    }
    if (filters.dateTo) {
      const to = new Date(filters.dateTo).getTime() + 24 * 60 * 60 * 1000 - 1;
      list = list.filter((trip) => new Date(trip.order.readyDate).getTime() <= to);
    }

    const q = filters.q.trim().toLowerCase();
    if (q) {
      list = list.filter((trip) =>
        [
          trip.order.orderNumber,
          trip.order.carrierInternalNumber,
          trip.order.externalCustomerName,
          trip.order.pickupCity,
          trip.order.dropoffCity,
          trip.order.portCode,
          trip.order.customsAddress,
          trip.assignedDriver?.fullName,
          trip.assignedVehicle?.truckNumber,
          trip.assignedVehicle?.displayName,
          trip.assignedVehicle?.makeModel,
          trip.assignedVehicle?.assignedTrailer?.truckNumber,
          trip.assignedVehicle?.assignedTrailer?.trailerNumber,
          trip.dispatcher?.fullName,
          trip.status,
          trip.financeRecord?.paymentStatus,
          trip.invoices?.map((i) => i.status).join(" "),
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      );
    }

    return list;
  }, [trips, filters, showMarked]);

  const customers = useMemo(() => {
    const set = new Set<string>();
    for (const trip of trips) {
      const name = isCarrierOwnOrder(trip.order)
        ? trip.order.externalCustomerName
        : trip.order.shipperCompany?.companyName || trip.order.externalCustomerName;
      if (name) set.add(name);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "ru"));
  }, [trips]);

  const summary = useMemo(() => {
    const views = filtered.map(tripPaymentView);
    const customersInView = new Set(
      filtered.map((trip) =>
        isCarrierOwnOrder(trip.order)
          ? trip.order.externalCustomerName
          : trip.order.shipperCompany?.companyName || trip.order.externalCustomerName
      ).filter(Boolean)
    );
    return {
      count: filtered.length,
      customers: customersInView.size,
      sum: views.reduce((s, v) => s + v.cost, 0),
      toPay: views.reduce((s, v) => s + v.debt, 0),
      overdue: views.reduce((s, v) => s + v.overdueAmount, 0),
    };
  }, [filtered]);

  function pushParams(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    params.delete("group");
    // Фильтры применяются автоматически при каждом изменении — не засоряем историю.
    router.replace(`/carrier/trips?${params}`, { scroll: false });
  }

  function applyFilters(values: CarrierTripsFilterValues) {
    const hasPeriod = Boolean(values.dateFrom || values.dateTo);
    pushParams({
      q: values.q.trim() || null,
      source: values.source || null,
      status: values.status || null,
      payment: values.payment || null,
      direction: values.direction || null,
      driver: values.driver.trim() || null,
      route: values.route.trim() || null,
      customer: values.customer.trim() || null,
      from: values.dateFrom || null,
      to: values.dateTo || null,
      period: hasPeriod ? null : "all",
    });
  }

  function resetFilters() {
    const period = defaultCarrierTripsPeriod();
    pushParams({
      q: null,
      source: null,
      status: null,
      payment: null,
      direction: null,
      driver: null,
      route: null,
      customer: null,
      from: period.from,
      to: period.to,
      period: null,
    });
  }

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const hasSelection = checkedIds.length > 0 || Boolean(selectedId);

  function toggleCheck(id: string) {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function copySelected() {
    const id = selectedId || checkedIds[0];
    if (!id) return alert("Выберите заявку для копирования");
    const trip = filtered.find((x) => x.id === id);
    if (!trip || !isCarrierOwnOrder(trip.order)) {
      alert("Копировать можно только собственную заявку перевозчика");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/carrier-own-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ copyFromTripId: id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось скопировать");
      const newId = data.trip?.id || data.id || data.tripId;
      if (newId) router.push(`/carrier/trips/${newId}`);
      else router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Ошибка копирования");
    } finally {
      setBusy(false);
    }
  }

  async function markChecked(mark: boolean) {
    const ids = checkedIds.length ? checkedIds : selectedId ? [selectedId] : [];
    if (!ids.length) {
      alert("Выберите заявки");
      return;
    }
    if (mark && !confirm("Пометить выбранные заявки на удаление? Их можно будет найти во вкладке «Помеченные на удаление» и снять пометку.")) {
      return;
    }
    setBusy(true);
    try {
      for (const id of ids) {
        const res = await fetch(`/api/carrier-own-orders/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ markedForDeletion: mark }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error || (mark ? "Не удалось пометить заявку" : "Не удалось снять пометку"));
        }
      }
      setCheckedIds([]);
      setSelectedId(null);
      router.refresh();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setBusy(false);
    }
  }

  async function exportTrips(format: "xlsx" | "pdf") {
    const rows = filtered.map((trip) => {
      const pay = tripPaymentView(trip);
      const truck = formatVehiclePlate(trip.assignedVehicle);
      const trailer = formatTrailerPlate(trip.assignedVehicle);
      const vehicle = truck && trailer && truck !== "—" ? `${truck} / ${trailer}` : truck || trailer || "—";
      return {
        status: TRIP_STATUS_LABELS[trip.status] || trip.status,
        source: isCarrierOwnOrder(trip.order) ? "Своя" : "РУСИНВЕСТ",
        number: isCarrierOwnOrder(trip.order)
          ? trip.order.carrierInternalNumber || trip.order.orderNumber
          : trip.order.orderNumber,
        pickupDate: formatDate(trip.order.readyDate),
        customer: isCarrierOwnOrder(trip.order)
          ? trip.order.externalCustomerName || "—"
          : trip.order.shipperCompany?.companyName || trip.order.externalCustomerName || "—",
        route: formatOrderRoute(trip.order),
        driver: trip.assignedDriver?.fullName || "—",
        vehicle,
        cost: pay.cost ? String(pay.cost) : "",
        dueDate: pay.status === "paid" ? "Оплачено" : formatDueDate(pay.dueDate),
        overdue: pay.status === "overdue" ? `${pay.overdueDays} дн. / ${pay.overdueAmount}` : pay.label,
      };
    });
    setBusy(true);
    try {
      const res = await fetch(`/api/carrier-trips/export?format=${format}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      if (!res.ok) throw new Error("Не удалось выгрузить файл");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = format === "pdf" ? "zayavki.pdf" : "zayavki.xlsx";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Ошибка экспорта");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Мои заявки</h1>
        <p className="text-muted-foreground">
          Все перевозки в едином журнале — заявки с площадки РУСИНВЕСТ и собственные рейсы под вашим
          контролем.
        </p>
      </div>

      <Card>
        <div
          role="tablist"
          aria-label="Список заявок"
          className="mb-3 inline-flex flex-wrap gap-1 rounded-full border border-border bg-surface-hover/50 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!showMarked}
            onClick={() => pushParams({ marked: null })}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              !showMarked ? "bg-surface text-brand shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Все заявки
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                !showMarked ? "bg-brand/10 text-brand" : "bg-surface text-muted-foreground"
              }`}
            >
              {activeCount}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={showMarked}
            onClick={() => pushParams({ marked: "1" })}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${
              showMarked ? "bg-surface text-red-700 shadow-sm" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Ban size={14} />
            Помеченные на удаление
            <span
              className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold ${
                markedCount ? "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300" : "bg-surface text-muted-foreground"
              }`}
            >
              {markedCount}
            </span>
          </button>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Link href="/carrier/trips/own/new">
            <Button type="button" className="bg-emerald-600 hover:bg-emerald-700">
              <Plus size={16} className="mr-1" />
              Создать заявку
            </Button>
          </Link>
          <Button type="button" variant="secondary" onClick={() => router.refresh()}>
            <RefreshCw size={14} className="mr-1" />
            Обновить
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy || !filtered.length}
            onClick={() => exportTrips("xlsx")}
            className="border border-border"
            title="Экспорт в Excel"
          >
            <Table2 size={14} className="mr-1" />
            Экспорт в Excel
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy || !filtered.length}
            onClick={() => exportTrips("pdf")}
            className="border border-border"
            title="Экспорт в PDF"
          >
            <Table2 size={14} className="mr-1" />
            PDF
          </Button>
          {hasSelection && (
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={copySelected}>
                <Copy size={14} className="mr-1" />
                Скопировать
              </Button>
              {showMarked ? (
                <Button type="button" variant="secondary" disabled={busy} onClick={() => markChecked(false)}>
                  <RotateCcw size={14} className="mr-1" />
                  Снять пометку
                </Button>
              ) : (
                <Button type="button" variant="danger" disabled={busy} onClick={() => markChecked(true)}>
                  <Ban size={14} className="mr-1" />
                  Пометить на удаление
                </Button>
              )}
            </>
          )}
        </div>
        <CarrierTripsFilters
          initial={filters}
          onApply={applyFilters}
          onReset={resetFilters}
          customers={customers}
        />
      </Card>

      {showMarked && <DeletionBanner />}

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
        <span>
          {periodPhrase(filters.dateFrom, filters.dateTo)} найдено <strong>{summary.count}</strong>{" "}
          {pluralRu(summary.count, "заявка", "заявки", "заявок")}
        </span>
        <span>
          {summary.customers} {pluralRu(summary.customers, "заказчик", "заказчика", "заказчиков")}
        </span>
        <span>
          Сумма <strong>{formatCurrency(summary.sum)}</strong>
        </span>
        <span>К оплате {formatCurrency(summary.toPay)}</span>
        <span className={summary.overdue > 0 ? "font-semibold text-red-600" : ""}>
          Просрочено {formatCurrency(summary.overdue)}
        </span>
      </div>

      <TableCard
        tableId="carrier-trips"
        title={showMarked ? `Помеченные на удаление (${filtered.length})` : `Все заявки (${filtered.length})`}
        defaultFontSize={12}
      >
        <CarrierTripsTable
          trips={filtered}
          selectedId={selectedId}
          onSelect={setSelectedId}
          checkedIds={checkedIds}
          onToggleCheck={toggleCheck}
        />
      </TableCard>
    </div>
  );
}
