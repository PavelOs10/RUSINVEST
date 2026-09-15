"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Check, CheckCheck } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Правка 13.1 — центр уведомлений.
 * Привязан к иконке Bell в верхней панели. Показывает уведомления сессионного
 * пользователя (GET /api/notifications), бейдж непрочитанных и действие
 * «отметить прочитанным» (PATCH). Опциональный тихий звук на новое уведомление.
 */

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
  isRead: boolean;
  createdAt: string;
}

const POLL_MS = 60_000;

function formatTime(iso: string) {
  const d = new Date(iso);
  const now = Date.now();
  const diff = Math.round((now - d.getTime()) / 1000);
  if (diff < 60) return "только что";
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export function NotificationsMenu() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const prevUnreadRef = useRef(0);

  const playChime = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.4);
    } catch {
      /* тихо игнорируем — звук не критичен */
    }
  }, []);

  const load = useCallback(
    async (withSound = false) => {
      try {
        const res = await fetch("/api/notifications", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { notifications: NotificationItem[]; unreadCount: number };
        setItems(data.notifications ?? []);
        setUnread(data.unreadCount ?? 0);
        if (withSound && data.unreadCount > prevUnreadRef.current) {
          playChime();
        }
        prevUnreadRef.current = data.unreadCount ?? 0;
      } catch {
        /* сеть недоступна — игнорируем */
      }
    },
    [playChime]
  );

  useEffect(() => {
    void load(false);
    const timer = setInterval(() => void load(true), POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (open) {
      setLoading(true);
      void load(false).finally(() => setLoading(false));
    }
  }, [open, load]);

  const markOne = useCallback(async (id: string) => {
    setItems((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnread((u) => Math.max(0, u - 1));
    try {
      await fetch(`/api/notifications/${id}`, { method: "PATCH" });
    } catch {
      /* ignore */
    }
  }, []);

  const markAll = useCallback(async () => {
    setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnread(0);
    prevUnreadRef.current = 0;
    try {
      await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
    } catch {
      /* ignore */
    }
  }, []);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Уведомления"
        className="relative rounded-xl p-2.5 text-nav-muted hover:bg-surface-hover transition-all"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-full z-50 mt-2 w-80 max-w-[calc(100vw-1rem)] overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5">
              <p className="text-sm font-semibold text-foreground">
                Уведомления
                {unread > 0 && <span className="ml-1.5 text-xs text-muted-foreground">({unread})</span>}
              </p>
              {unread > 0 && (
                <button
                  type="button"
                  onClick={markAll}
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                >
                  <CheckCheck size={14} /> Прочитать все
                </button>
              )}
            </div>

            <div className="max-h-96 overflow-y-auto">
              {loading && items.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">Загрузка…</p>
              ) : items.length === 0 ? (
                <p className="px-4 py-8 text-center text-sm text-muted-foreground">Нет уведомлений</p>
              ) : (
                items.map((n) => {
                  const Row = n.link ? "a" : "div";
                  return (
                    <Row
                      key={n.id}
                      {...(n.link ? { href: n.link } : {})}
                      className={cn(
                        "flex items-start gap-2 border-b border-border/60 px-4 py-3 last:border-0",
                        !n.isRead && "bg-brand/5",
                        n.link && "hover:bg-surface-hover cursor-pointer"
                      )}
                    >
                      <span
                        className={cn(
                          "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                          n.isRead ? "bg-transparent" : "bg-brand"
                        )}
                      />
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm text-foreground", !n.isRead && "font-medium")}>{n.title}</p>
                        {n.body && <p className="mt-0.5 text-xs text-muted-foreground">{n.body}</p>}
                        <p className="mt-1 text-[11px] text-muted-foreground/70">{formatTime(n.createdAt)}</p>
                      </div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            void markOne(n.id);
                          }}
                          title="Отметить прочитанным"
                          className="shrink-0 rounded-lg p-1 text-muted-foreground hover:bg-surface-hover hover:text-brand"
                        >
                          <Check size={15} />
                        </button>
                      )}
                    </Row>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
