"use client";

import Image from "next/image";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { cn } from "@/lib/utils";

/**
 * Брендированная обёртка для отдельных страниц авторизации (восстановление
 * пароля и т.п.) — единый фон, логотип и карточка в стиле окна входа на /login.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden text-foreground">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-[linear-gradient(145deg,#f3efe9_0%,#e8eef5_48%,#f6f1ec_100%)] dark:bg-[linear-gradient(145deg,#0c1016_0%,#141a22_55%,#1a1214_100%)]" />
        <div className="absolute -left-24 top-0 h-[70vh] w-[70vh] rounded-full bg-[#8b1e1e]/[0.07] blur-3xl dark:bg-[#e05252]/[0.12]" />
        <div className="absolute -right-16 bottom-0 h-[55vh] w-[55vh] rounded-full bg-[#c9920a]/[0.1] blur-3xl" />
        <div
          className="absolute inset-0 opacity-[0.35] dark:opacity-[0.2]"
          style={{
            backgroundImage: "radial-gradient(rgba(15,23,42,0.06) 0.7px, transparent 0.7px)",
            backgroundSize: "22px 22px",
          }}
        />
      </div>

      <header className="relative z-20 flex shrink-0 items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Link href="/login" aria-label="На страницу входа">
          <Image
            src="/logos/rusinvest-logo.png"
            alt="РУСИНВЕСТ"
            width={864}
            height={247}
            className="h-9 w-auto sm:h-10"
            priority
          />
        </Link>
        <ThemeToggle lightBg />
      </header>

      <main className="relative z-10 flex min-h-0 flex-1 items-center justify-center px-4 py-8 sm:px-6">
        <div
          className={cn(
            "relative w-full max-w-[440px] overflow-hidden rounded-2xl border border-border/70 bg-surface p-6 shadow-2xl shadow-black/25 sm:p-8"
          )}
        >
          <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent" />
          {children}
        </div>
      </main>
    </div>
  );
}
