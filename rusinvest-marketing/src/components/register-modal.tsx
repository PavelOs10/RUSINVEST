"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { APP_REGISTER_URL } from "@/lib/api";
import { goals, trackGoal } from "@/lib/metrika";
import type { PublicOrder } from "@/lib/types";
import { appendUtm, getStoredUtm } from "@/lib/utm";
import { formatVatMode } from "@/lib/utils";

type Props = {
  open: boolean;
  onClose: () => void;
  order: PublicOrder | null;
  source?: string;
};

export function RegisterModal({ open, onClose, order, source = "public_order" }: Props) {
  const [href, setHref] = useState(APP_REGISTER_URL);

  useEffect(() => {
    if (!order) return;
    const url = new URL(APP_REGISTER_URL);
    url.searchParams.set("role", "carrier");
    url.searchParams.set("source", source);
    url.searchParams.set("orderId", order.publicId);
    url.searchParams.set("returnUrl", `/public-orders/${order.publicId}`);
    const frame = requestAnimationFrame(() => {
      setHref(appendUtm(url.toString(), getStoredUtm()));
    });
    return () => cancelAnimationFrame(frame);
  }, [open, order, source]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        className="absolute inset-0 bg-ink/50 backdrop-blur-sm"
        aria-label="Закрыть"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="register-modal-title"
        className="relative w-full max-w-md rounded-[1.5rem] border border-line bg-white p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-muted hover:bg-surface-2 hover:text-ink"
          aria-label="Закрыть окно"
        >
          <X className="h-5 w-5" />
        </button>

        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">Отклик на заявку</p>
        <h2 id="register-modal-title" className="mt-2 font-display text-2xl font-semibold text-ink">
          Зарегистрируйтесь и отправьте отклик
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-ink-soft">
          {order
            ? `Заявка «${order.origin} → ${order.destination}» откроется после регистрации и проверки компании. Назначение подтверждает диспетчер РУСИНВЕСТ.`
            : "После регистрации и проверки компании вы сможете отправить отклик на доступную заявку."}
        </p>
        {order ? (
          <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-surface-2 p-4 text-xs">
            <div>
              <dt className="text-muted">Загрузка</dt>
              <dd className="mt-1 font-semibold text-ink">
                {new Date(order.loadingDateFrom).toLocaleDateString("ru-RU")}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Контейнер</dt>
              <dd className="mt-1 font-semibold text-ink">{order.containerSize || order.containerType}</dd>
            </div>
            <div>
              <dt className="text-muted">Вес</dt>
              <dd className="mt-1 font-semibold text-ink">
                {order.cargoWeightKg
                  ? `${(order.cargoWeightKg / 1000).toLocaleString("ru-RU")} т`
                  : "Не указан"}
              </dd>
            </div>
            <div>
              <dt className="text-muted">НДС</dt>
              <dd className="mt-1 font-semibold text-ink">{formatVatMode(order.vatMode)}</dd>
            </div>
          </dl>
        ) : null}

        <div className="mt-6 flex flex-col gap-2.5">
          <a
            href={href}
            className="btn-primary w-full"
            onClick={() =>
              trackGoal(goals.clickRegister, {
                role: "carrier",
                source,
                orderId: order?.publicId,
              })
            }
          >
            Зарегистрироваться и откликнуться
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-3 text-sm font-medium text-ink-soft hover:bg-surface-2"
          >
            Позже
          </button>
        </div>
      </div>
    </div>
  );
}
