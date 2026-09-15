"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw, RotateCcw, Search } from "lucide-react";
import { CityInput } from "@/components/city-input";
import { RegisterModal } from "@/components/register-modal";
import { fetchPublicOrderClient, fetchPublicOrdersClient } from "@/lib/api";
import { goals, trackGoal } from "@/lib/metrika";
import type { PublicOrder, PublicOrdersResponse } from "@/lib/types";
import { formatPrice, formatVatMode, formatWeight } from "@/lib/utils";

type Props = {
  initialResponse: PublicOrdersResponse | null;
  initialParams: Record<string, string>;
};

type Filters = {
  from: string;
  to: string;
  dateFrom: string;
  dateTo: string;
  containerType: string;
  minWeight: string;
  maxWeight: string;
  vatMode: string;
  sort: string;
};

const CONTAINERS = [
  { value: "", label: "Все контейнеры" },
  { value: "ft20", label: "20 футов" },
  { value: "ft40", label: "40 футов" },
  { value: "reefer", label: "Рефрижератор" },
  { value: "high_cube", label: "High Cube" },
];

const VAT_OPTIONS = [
  { value: "", label: "Любой режим" },
  { value: "no_vat", label: "Без НДС" },
  { value: "vat_0", label: "НДС 0%" },
  { value: "vat_22", label: "НДС 22%" },
];

function fromParams(params: Record<string, string>): Filters {
  return {
    from: params.from || "",
    to: params.to || "",
    dateFrom: params.dateFrom || "",
    dateTo: params.dateTo || "",
    containerType: params.containerType || "",
    minWeight: params.minWeight || "",
    maxWeight: params.maxWeight || "",
    vatMode: params.vatMode || "",
    sort: params.sort || "loadingDate",
  };
}

function queryFor(filters: Filters, page = 1, orderId?: string | null) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === "sort" && value === "loadingDate")) params.set(key, value);
  }
  if (page > 1) params.set("page", String(page));
  if (orderId) params.set("orderId", orderId);
  return params;
}

function apiQuery(params: URLSearchParams) {
  const api = new URLSearchParams(params);
  api.delete("orderId");
  if (api.has("from")) {
    api.set("origin", api.get("from") || "");
    api.delete("from");
  }
  if (api.has("to")) {
    api.set("destination", api.get("to") || "");
    api.delete("to");
  }
  if (api.has("minWeight")) {
    api.set("minWeightKg", String(Number(api.get("minWeight")) * 1000));
    api.delete("minWeight");
  }
  if (api.has("maxWeight")) {
    api.set("maxWeightKg", String(Number(api.get("maxWeight")) * 1000));
    api.delete("maxWeight");
  }
  return `?${api.toString()}`;
}

export function SearchTable({ initialResponse, initialParams }: Props) {
  const router = useRouter();
  const initialFilters = useMemo(() => fromParams(initialParams), [initialParams]);
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [response, setResponse] = useState<PublicOrdersResponse | null>(initialResponse);
  const [orderId, setOrderId] = useState(initialParams.orderId || "");
  const [selected, setSelected] = useState<PublicOrder | null>(null);
  const [orderUnavailable, setOrderUnavailable] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialResponse ? "" : "Не удалось загрузить актуальные заявки.");

  useEffect(() => {
    const id = initialParams.orderId;
    if (!id) return;

    const fromList = initialResponse?.items.find((item) => item.publicId === id);
    if (fromList) {
      setSelected(fromList);
      trackGoal(goals.openOrder, { orderId: id, source: "search_url" });
      return;
    }

    let cancelled = false;
    void (async () => {
      const result = await fetchPublicOrderClient(id);
      if (cancelled) return;
      if (result.order) {
        setSelected(result.order);
        setOrderUnavailable("");
        trackGoal(goals.openOrder, { orderId: id, source: "search_url" });
        return;
      }
      if (result.status === 410 || result.status === 404) {
        setSelected(null);
        setOrderUnavailable(
          result.status === 410
            ? "Эта заявка больше недоступна. Ниже — похожие открытые грузы."
            : "Заявка не найдена. Ниже — актуальные открытые грузы."
        );
      } else {
        setOrderUnavailable(
          result.error
            ? `${result.error}${result.correlationId ? ` (код: ${result.correlationId})` : ""}`
            : "Не удалось загрузить заявку."
        );
      }
    })();

    return () => {
      cancelled = true;
    };
    // Только при первом монтировании / смене начального orderId из URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialParams.orderId]);

  async function load(nextFilters: Filters, page = 1, nextOrderId: string | null = orderId || null) {
    const urlParams = queryFor(nextFilters, page, nextOrderId);
    router.replace(`/search${urlParams.size ? `?${urlParams.toString()}` : ""}`, { scroll: false });
    setOrderId(nextOrderId || "");
    setLoading(true);
    setError("");
    try {
      const data = await fetchPublicOrdersClient(apiQuery(urlParams));
      setResponse(data);
      trackGoal(goals.filterOrders, {
        from: Boolean(nextFilters.from),
        to: Boolean(nextFilters.to),
        containerType: nextFilters.containerType || undefined,
        vatMode: nextFilters.vatMode || undefined,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обновить заявки");
    } finally {
      setLoading(false);
    }
  }

  function onFilter(event: FormEvent) {
    event.preventDefault();
    void load(
      {
        ...filters,
        from: filters.from.trim(),
        to: filters.to.trim(),
      },
      1,
      orderId || null
    );
  }

  function reset() {
    const clean = fromParams({});
    setFilters(clean);
    setOrderId("");
    setSelected(null);
    setOrderUnavailable("");
    void load(clean, 1, null);
  }

  function openOrder(order: PublicOrder) {
    setSelected(order);
    setOrderUnavailable("");
    const urlParams = queryFor(filters, response?.page || 1, order.publicId);
    setOrderId(order.publicId);
    router.replace(`/search?${urlParams.toString()}`, { scroll: false });
    trackGoal(goals.openOrder, { orderId: order.publicId, source: "search" });
  }

  function closeModal() {
    setSelected(null);
  }

  const orders = response?.items || [];

  return (
    <>
      <form
        onSubmit={onFilter}
        className="rounded-[1.35rem] border border-line bg-white p-4 shadow-[var(--shadow-soft)] md:p-5"
      >
        <div className="grid items-end gap-3 md:grid-cols-2 lg:grid-cols-4">
          <CityInput
            label="Город отправления"
            value={filters.from}
            onChange={(from) => setFilters((v) => ({ ...v, from }))}
            placeholder="Москва"
          />
          <CityInput
            label="Город назначения"
            value={filters.to}
            onChange={(to) => setFilters((v) => ({ ...v, to }))}
            placeholder="Казань"
          />
          <label className="text-sm font-medium text-ink-soft">
            Дата от
            <input
              type="date"
              className="input-field mt-1.5"
              value={filters.dateFrom}
              onChange={(e) => setFilters((v) => ({ ...v, dateFrom: e.target.value }))}
            />
          </label>
          <label className="text-sm font-medium text-ink-soft">
            Дата до
            <input
              type="date"
              className="input-field mt-1.5"
              value={filters.dateTo}
              onChange={(e) => setFilters((v) => ({ ...v, dateTo: e.target.value }))}
            />
          </label>
          <label className="text-sm font-medium text-ink-soft">
            Контейнер
            <select
              className="input-field mt-1.5"
              value={filters.containerType}
              onChange={(e) => setFilters((v) => ({ ...v, containerType: e.target.value }))}
            >
              {CONTAINERS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-medium text-ink-soft">
              Вес от, т
              <input
                type="number"
                min="0"
                step="0.1"
                className="input-field mt-1.5"
                value={filters.minWeight}
                onChange={(e) => setFilters((v) => ({ ...v, minWeight: e.target.value }))}
              />
            </label>
            <label className="text-sm font-medium text-ink-soft">
              Вес до, т
              <input
                type="number"
                min="0"
                step="0.1"
                className="input-field mt-1.5"
                value={filters.maxWeight}
                onChange={(e) => setFilters((v) => ({ ...v, maxWeight: e.target.value }))}
              />
            </label>
          </div>
          <label className="text-sm font-medium text-ink-soft">
            НДС
            <select
              className="input-field mt-1.5"
              value={filters.vatMode}
              onChange={(e) => setFilters((v) => ({ ...v, vatMode: e.target.value }))}
            >
              {VAT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-medium text-ink-soft">
            Сортировка
            <select
              className="input-field mt-1.5"
              value={filters.sort}
              onChange={(e) => setFilters((v) => ({ ...v, sort: e.target.value }))}
            >
              <option value="loadingDate">По дате загрузки</option>
              <option value="publishedAt">По времени публикации</option>
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <button type="submit" className="btn-primary h-12 px-6 text-[0.95rem]" disabled={loading}>
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
            Найти
          </button>
          <button
            type="button"
            className="inline-flex h-12 items-center justify-center gap-2 px-5 text-sm font-semibold text-ink-soft"
            onClick={reset}
            disabled={loading}
          >
            <RotateCcw className="h-4 w-4" /> Сбросить
          </button>
        </div>
      </form>

      {error ? (
        <div className="mt-5 flex items-center justify-between gap-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span>{error} Последний успешный список сохранён.</span>
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => void load(filters, response?.page || 1)}
          >
            Повторить
          </button>
        </div>
      ) : null}

      {orderUnavailable ? (
        <div className="mt-5 rounded-xl border border-line bg-surface-2 px-4 py-3 text-sm text-ink-soft">
          {orderUnavailable}
        </div>
      ) : null}

      <p className="mt-5 text-sm text-muted">
        Найдено заявок: <span className="font-semibold text-ink">{response?.total || 0}</span>
        {filters.vatMode ? (
          <span className="ml-2">· фильтр НДС: {formatVatMode(filters.vatMode)}</span>
        ) : null}
      </p>

      <div className="mt-4 overflow-hidden rounded-[1.35rem] border border-line bg-white shadow-[var(--shadow-soft)]">
        <div className="hidden md:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-surface-2 text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-5 py-3.5">Маршрут</th>
                <th className="px-5 py-3.5">Контейнер</th>
                <th className="px-5 py-3.5">Вес</th>
                <th className="px-5 py-3.5">НДС</th>
                <th className="px-5 py-3.5">Условия</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((order) => (
                <tr
                  key={order.publicId}
                  tabIndex={0}
                  role="button"
                  aria-label={`Открыть заявку ${order.origin} — ${order.destination}`}
                  className="cursor-pointer border-t border-line/80 transition hover:bg-brand/[0.04] focus-visible:bg-brand/[0.06] focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  onClick={() => openOrder(order)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openOrder(order);
                    }
                  }}
                >
                  <td className="px-5 py-4 font-medium text-ink">
                    {order.origin}
                    <span className="mx-2 text-muted">→</span>
                    {order.destination}
                  </td>
                  <td className="px-5 py-4 text-ink-soft">{order.containerSize || order.containerType}</td>
                  <td className="px-5 py-4 text-ink-soft">
                    {order.cargoWeightKg ? formatWeight(order.cargoWeightKg / 1000) : "—"}
                  </td>
                  <td className="px-5 py-4 text-ink-soft">{formatVatMode(order.vatMode)}</td>
                  <td className="px-5 py-4 font-semibold text-brand">
                    {order.carrierPayout == null ? "После входа" : formatPrice(order.carrierPayout)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-2 p-3 md:hidden">
          {orders.map((order) => (
            <button
              key={order.publicId}
              type="button"
              onClick={() => openOrder(order)}
              className="w-full rounded-2xl border border-line p-4 text-left"
            >
              <p className="font-semibold text-ink">
                {order.origin} → {order.destination}
              </p>
              <p className="mt-2 text-sm text-ink-soft">
                {order.containerSize || order.containerType} ·{" "}
                {order.cargoWeightKg ? formatWeight(order.cargoWeightKg / 1000) : "вес не указан"} ·{" "}
                {formatVatMode(order.vatMode)}
              </p>
            </button>
          ))}
        </div>
        {!orders.length ? (
          <div className="px-5 py-12 text-center text-muted">По выбранным фильтрам заявок нет.</div>
        ) : null}
      </div>

      {response && response.totalPages > 1 ? (
        <div className="mt-5 flex items-center justify-center gap-3 text-sm">
          <button
            type="button"
            className="px-3 py-2 disabled:opacity-40"
            disabled={response.page <= 1 || loading}
            onClick={() => void load(filters, response.page - 1)}
          >
            Назад
          </button>
          <span>
            {response.page} из {response.totalPages}
          </span>
          <button
            type="button"
            className="px-3 py-2 disabled:opacity-40"
            disabled={response.page >= response.totalPages || loading}
            onClick={() => void load(filters, response.page + 1)}
          >
            Далее
          </button>
        </div>
      ) : null}

      <RegisterModal open={Boolean(selected)} onClose={closeModal} order={selected} source="search" />
    </>
  );
}
