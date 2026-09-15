"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Menu, X, ArrowUpRight } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { APP_CABINET_URL, APP_LOGIN_URL } from "@/lib/api";
import { appendUtm, getStoredUtm, readUtmFromSearch, storeUtm } from "@/lib/utm";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/search", label: "Доступные грузы" },
  { href: "/#calculator", label: "Получить ставку" },
  { href: "/#how-it-works", label: "Как работаем" },
  { href: "/zakazchikam", label: "Заказчикам" },
  { href: "/perevozchikam", label: "Перевозчикам" },
];

type AuthState = {
  name?: string;
  token?: string;
};

function readAuth(): AuthState {
  if (typeof window === "undefined") return {};
  try {
    const token = localStorage.getItem("rusinvest_token") || undefined;
    const name = localStorage.getItem("rusinvest_user_name") || undefined;
    return { token, name };
  } catch {
    return {};
  }
}

const FOCUSABLE =
  'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])';

export function Header() {
  const pathname = usePathname();
  const menuId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [auth, setAuth] = useState<AuthState>({});
  const [loginHref, setLoginHref] = useState(APP_LOGIN_URL);
  const [cabinetHref, setCabinetHref] = useState(APP_CABINET_URL);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const utm = readUtmFromSearch(window.location.search);
    storeUtm(utm);
    const merged = { ...getStoredUtm(), ...utm };
    const frame = requestAnimationFrame(() => {
      setLoginHref(appendUtm(APP_LOGIN_URL, merged));
      setCabinetHref(appendUtm(APP_CABINET_URL, merged));
      setAuth(readAuth());
    });

    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const panel = panelRef.current;
    const focusables = panel ? Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)) : [];
    focusables[0]?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButtonRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const overHero = pathname === "/" && !scrolled && !open;

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-all duration-300",
        overHero ? "bg-transparent" : "border-b border-line/80 bg-surface/90 backdrop-blur-xl",
      )}
    >
      <div className="mx-auto flex h-[4.5rem] max-w-[88rem] items-center justify-between gap-4 px-5 md:px-8 lg:px-12">
        <BrandLogo className="relative z-10" variant="dark" />

        <nav className="hidden items-center gap-5 xl:gap-6 lg:flex" aria-label="Основная навигация">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "text-[0.72rem] font-semibold uppercase tracking-[0.12em] transition",
                overHero ? "text-ink/65 hover:text-brand" : "text-ink-soft hover:text-brand",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          {auth.token ? (
            <div className="hidden items-center gap-2 sm:flex">
              <span className={cn("max-w-[9rem] truncate text-sm", overHero ? "text-ink/70" : "text-ink-soft")}>
                {auth.name || "Пользователь"}
              </span>
              <a href={cabinetHref} className="btn-primary !min-h-10 !px-4 !py-2 text-sm">
                В кабинет
                <ArrowUpRight className="h-4 w-4" />
              </a>
            </div>
          ) : (
            <a
              href={loginHref}
              className={cn(
                "inline-flex min-h-10 items-center gap-2 border px-4 text-sm font-semibold transition",
                overHero
                  ? "border-ink/20 bg-white/55 text-ink backdrop-blur-md hover:border-brand hover:bg-brand hover:text-white"
                  : "border-brand/35 bg-white text-brand shadow-sm hover:border-brand hover:bg-brand hover:text-white",
              )}
            >
              Войти
              <ArrowUpRight className="h-4 w-4" />
            </a>
          )}

          <button
            ref={menuButtonRef}
            type="button"
            className={cn(
              "inline-flex h-10 w-10 items-center justify-center rounded-full lg:hidden",
              overHero ? "border border-ink/20 bg-white/60 text-ink" : "border border-line bg-white/80 text-ink",
            )}
            aria-label={open ? "Закрыть меню" : "Открыть меню"}
            aria-expanded={open}
            aria-controls={menuId}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {open ? (
        <div
          id={menuId}
          ref={panelRef}
          className="border-t border-line bg-surface px-4 py-4 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Мобильное меню"
        >
          <nav className="flex flex-col gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="border-b border-line/70 px-2 py-3 text-sm font-semibold uppercase tracking-wider text-ink hover:text-brand"
              >
                {item.label}
              </Link>
            ))}
            {auth.token ? (
              <a href={cabinetHref} className="btn-primary mt-2" onClick={() => setOpen(false)}>
                В кабинет
              </a>
            ) : (
              <a href={loginHref} className="btn-primary mt-2" onClick={() => setOpen(false)}>
                Войти
              </a>
            )}
          </nav>
        </div>
      ) : null}
    </header>
  );
}
