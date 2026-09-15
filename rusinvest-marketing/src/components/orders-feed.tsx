"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, RefreshCw } from "lucide-react";
import { RegisterModal } from "@/components/register-modal";
import { APP_REGISTER_URL, fetchPublicOrdersClient } from "@/lib/api";
import { goals, trackGoal } from "@/lib/metrika";
import type { PublicOrder } from "@/lib/types";
import { appendUtm, getStoredUtm } from "@/lib/utm";
import { formatPrice, formatWeight } from "@/lib/utils";

function timeAgo(iso: string, now: number | null) {
  if (now == null) return new Date(iso).toLocaleDateString("ru-RU");
  const mins = Math.max(1, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 60) return `${mins} мин назад`;
  const hours = Math.round(mins / 60);
  return `${hours} ч назад`;
}

function carrierRegisterHref(source: string, orderId?: string) {
  const url = new URL(APP_REGISTER_URL);
  url.searchParams.set("role", "carrier");
  url.searchParams.set("source", source);
  if (orderId) {
    url.searchParams.set("orderId", orderId);
    url.searchParams.set("returnUrl", `/public-orders/${orderId}`);
  }
  return appendUtm(url.toString(), getStoredUtm());
}

type Props = {
  initialOrders: PublicOrder[];
  initialGeneratedAt: string | null;
  initialUnavailable: boolean;
};

export function OrdersFeed({ initialOrders, initialGeneratedAt, initialUnavailable }: Props) {
  const [orders, setOrders] = useState<PublicOrder[]>(initialOrders);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(initialUnavailable ? "Не удалось загрузить актуальные заявки." : "");
  const [generatedAt, setGeneratedAt] = useState(initialGeneratedAt);
  const [now, setNow] = useState<number | null>(null);
  const [selected, setSelected] = useState<PublicOrder | null>(null);
  const [emptyRegisterHref, setEmptyRegisterHref] = useState(APP_REGISTER_URL);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setNow(Date.now());
      setEmptyRegisterHref(carrierRegisterHref("orders_feed"));
    });
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(clock);
    };
  }, []);

  const refresh = async () => {
    if (updating) return;
    setUpdating(true);
    try {
      const next = await fetchPublicOrdersClient("?pageSize=6");
      setOrders(next.items);
      setGeneratedAt(next.generatedAt);
      setError("");
      trackGoal(goals.viewOrderFeed, { count: next.items.length, source: next.source });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обновить заявки");
    } finally {
      setUpdating(false);
    }
  };

  useEffect(() => {
    const tick = () => {
      void (async () => {
        setUpdating(true);
        try {
          const next = await fetchPublicOrdersClient("?pageSize=6");
          setOrders(next.items);
          setGeneratedAt(next.generatedAt);
          setError("");
        } finally {
          setUpdating(false);
        }
      })().catch((err) => {
        setError(err instanceof Error ? err.message : "Не удалось обновить заявки");
      });
    };

    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  const empty = orders.length === 0;

  function openOrder(order: PublicOrder) {
    setSelected(order);
    trackGoal(goals.openOrder, { orderId: order.publicId, source: "orders_feed" });
  }

  return (
    <section id="orders" className="section-pad scroll-mt-24 bg-surface">
      <div className="mx-auto max-w-[82rem]">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <div className="eyebrow">
              {!empty ? <span className="live-dot h-2 w-2 rounded-full bg-brand" /> : null}
              Открытые заявки
            </div>
            <h2 className="mt-5 font-display text-[2.25rem] font-medium leading-[1.04] tracking-[-0.045em] text-ink md:text-5xl">
              {empty ? (
                <>
                  Лента открытых грузов
                  <span className="block text-muted">пока без активных заявок</span>
                </>
              ) : (
                <>
                  Открытые грузы
                  <span className="block text-muted">для перевозчиков</span>
                </>
              )}
            </h2>
            <p className="mt-3 text-[0.98rem] leading-relaxed text-ink-soft md:text-[1.05rem]">
              {empty
                ? "Список обновляется автоматически. Когда появятся открытые заявки, они отобразятся здесь."
                : "Список обновляется каждые 30 секунд. Нажмите на заявку, чтобы перейти к регистрации и отклику."}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-xs text-muted">
              <RefreshCw className={`h-3.5 w-3.5 ${updating ? "animate-spin" : ""}`} />
              {generatedAt ? `обновлено ${timeAgo(generatedAt, now)}` : "нет данных"}
            </span>
            <Link href="/search" className="btn-primary !min-h-11 !px-5 !py-2 text-sm">
              Все грузы
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {error ? (
          <div className="mt-6 flex flex-col gap-3 border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
            <span>{error} Последний успешный список сохранён.</span>
            <button type="button" onClick={() => void refresh()} className="font-semibold underline" disabled={updating}>
              Повторить
            </button>
          </div>
        ) : null}

        {empty ? (
          <div className="mt-10 border border-dashed border-line bg-surface-2 px-6 py-14 text-center">
            <p className="font-display text-xl font-semibold text-ink">Открытых грузов пока нет</p>
            <p className="mt-2 text-sm text-muted">
              Загляните позже или зарегистрируйтесь как перевозчик, чтобы работать с заявками на платформе.
            </p>
            <a
              href={emptyRegisterHref}
              className="btn-primary mt-6 inline-flex"
              onClick={() => trackGoal(goals.clickRegister, { role: "carrier", source: "orders_feed" })}
            >
              Регистрация перевозчика
            </a>
          </div>
        ) : (
          <>
            <div className="mt-10 hidden overflow-hidden border-y border-line md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-[0.65rem] uppercase tracking-[0.16em] text-muted">
                  <tr>
                    <th className="px-5 py-3.5 font-semibold">Маршрут</th>
                    <th className="px-5 py-3.5 font-semibold">Контейнер</th>
                    <th className="px-5 py-3.5 font-semibold">Вес</th>
                    <th className="px-5 py-3.5 font-semibold">Цена</th>
                    <th className="px-5 py-3.5 font-semibold">Опубликовано</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.slice(0, 6).map((order) => (
                    <tr
                      key={order.publicId}
                      tabIndex={0}
                      role="link"
                      aria-label={`Открыть заявку ${order.origin} — ${order.destination}`}
                      className="group cursor-pointer border-t border-line/80 transition hover:bg-white focus-visible:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                      onClick={() => openOrder(order)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openOrder(order);
                        }
                      }}
                    >
                      <td className="px-5 py-5 font-semibold text-ink">
                        {order.origin}
                        <span className="mx-2 text-muted">→</span>
                        {order.destination}
                      </td>
                      <td className="px-5 py-4 text-ink-soft">{order.containerSize || order.containerType}</td>
                      <td className="px-5 py-4 text-ink-soft">
                        {order.cargoWeightKg ? formatWeight(order.cargoWeightKg / 1000) : "—"}
                      </td>
                      <td className="px-5 py-4 font-display text-lg font-semibold text-brand">
                        {order.carrierPayout == null ? "После входа" : formatPrice(order.carrierPayout)}
                      </td>
                      <td className="px-5 py-4 text-muted">{timeAgo(order.publishedAt, now)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-6 space-y-3 md:hidden">
              {orders.slice(0, 6).map((order) => (
                <button
                  key={order.publicId}
                  type="button"
                  onClick={() => openOrder(order)}
                  className="w-full border-b border-line bg-transparent py-5 text-left"
                >
                  <p className="font-semibold text-ink">
                    {order.origin} → {order.destination}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-ink-soft">
                    <span>{order.containerSize || order.containerType}</span>
                    <span>{order.cargoWeightKg ? formatWeight(order.cargoWeightKg / 1000) : "Вес не указан"}</span>
                    <span className="font-semibold text-brand">
                      {order.carrierPayout == null ? "Условия после входа" : formatPrice(order.carrierPayout)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-muted">{timeAgo(order.publishedAt, now)}</p>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      <RegisterModal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        order={selected}
        source="orders_feed"
      />
    </section>
  );
}
