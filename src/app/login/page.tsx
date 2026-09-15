"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { Unbounded, Manrope } from "next/font/google";
import { Package, Truck, FileText, Shield, ShieldCheck } from "lucide-react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { LoginForm } from "@/components/features/login-form";
import { RegisterForm } from "@/components/features/register-form";
import {
  BRAND_LOGO_HEIGHT,
  BRAND_LOGO_SRC,
  BRAND_LOGO_WIDTH,
  BRAND_NAME,
  BRAND_POSITIONING,
  buildAuthReturnTarget,
  normalizePublicAuthRole,
  sanitizeRegistrationContext,
  sanitizeReturnUrl,
  type PublicAuthRole,
  type RegistrationContext,
} from "@/lib/public-auth";
import { cn } from "@/lib/utils";
import "./landing.css";

const display = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700"],
  variable: "--font-landing-display",
  display: "swap",
});

const body = Manrope({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-landing-body",
  display: "swap",
});

const CAPABILITIES = [
  {
    icon: Package,
    title: "Заявки и рейсы",
    desc: "Создание и отслеживание перевозок в реальном времени",
  },
  {
    icon: Truck,
    title: "Площадка перевозок",
    desc: "Поиск грузов и управление рейсами в один клик",
  },
  {
    icon: FileText,
    title: "Документы онлайн",
    desc: "ТТН, ЦМР, ТН формируются автоматически",
  },
  {
    icon: Shield,
    title: "Взаиморасчёты",
    desc: "Счета, УПД. Контроль оплат в одном окне",
  },
];

const PAGE_X = "px-5 sm:px-8 lg:px-10 xl:px-14";

type Mode = "login" | "register";

function AuthCard({
  mode,
  setMode,
  initialRole,
  returnUrl,
  registrationContext,
  returnTarget,
}: {
  mode: Mode;
  setMode: (mode: Mode) => void;
  initialRole?: PublicAuthRole;
  returnUrl?: string;
  registrationContext?: RegistrationContext;
  returnTarget: ReturnType<typeof buildAuthReturnTarget>;
}) {
  return (
    <div
      className={cn(
        "landing-modal-in relative flex w-full flex-col overflow-hidden rounded-2xl border border-border/70 bg-surface shadow-2xl shadow-black/20 dark:border-white/10 dark:shadow-black/50",
        mode === "register" && "min-h-0 max-h-full"
      )}
      aria-label={mode === "login" ? "Вход в систему" : "Регистрация компании"}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-brand/50 to-transparent" />

      <div className="relative flex shrink-0 items-center border-b border-border/70 px-2 pt-2">
        <div className="flex flex-1">
          {(
            [
              { id: "login", label: "Вход" },
              { id: "register", label: "Регистрация" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setMode(tab.id)}
              className={cn(
                "relative flex-1 rounded-t-xl px-4 py-3 text-sm font-semibold transition-colors",
                mode === tab.id ? "text-brand" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
              {mode === tab.id && (
                <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-brand" />
              )}
            </button>
          ))}
        </div>
      </div>

      <div
        className={cn(
          "relative p-6 sm:p-8",
          mode === "register" && "min-h-0 flex-1 overflow-y-auto overscroll-contain"
        )}
      >
        {mode === "login" ? (
          <LoginForm onSwitchToRegister={() => setMode("register")} returnUrl={returnUrl} />
        ) : (
          <RegisterForm
            onSwitchToLogin={() => setMode("login")}
            initialRole={initialRole}
            registrationContext={registrationContext}
            returnTarget={returnTarget}
          />
        )}
      </div>
    </div>
  );
}

function PortPhoto() {
  return (
    <div className="pointer-events-none absolute inset-y-0 -left-5 right-0 sm:-left-8 lg:-left-10 xl:-left-14">
      <div className="landing-port-x h-full w-full">
        <div className="landing-port-y relative h-full w-full">
          <img
            src="/media/landing-port.webp"
            srcSet="/media/landing-port-720.webp 720w, /media/landing-port.webp 1024w"
            sizes="(max-width: 1024px) 100vw, 55vw"
            alt=""
            width={1024}
            height={576}
            decoding="async"
            loading="eager"
            fetchPriority="high"
            className="landing-port-img absolute inset-0 h-full w-full object-cover object-[18%_42%]"
          />
          <video
            className="landing-port-img absolute inset-0 hidden h-full w-full object-cover object-[18%_42%] motion-reduce:hidden"
            poster="/media/landing-port.webp"
            autoPlay
            muted
            loop
            playsInline
            preload="none"
            onCanPlay={(e) => {
              e.currentTarget.classList.remove("hidden");
            }}
          >
            <source src="/media/landing-hero.webm" type="video/webm" />
          </video>
          <div className="landing-port-tint absolute inset-0" />
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const searchParams = useSearchParams();
  const initialRole = normalizePublicAuthRole(searchParams.get("role")) ?? undefined;
  const registrationContext = useMemo(
    () => sanitizeRegistrationContext(searchParams),
    [searchParams]
  );
  const returnUrl = sanitizeReturnUrl(registrationContext.returnUrl || searchParams.get("returnUrl")) ?? undefined;
  const returnTarget = useMemo(
    () =>
      buildAuthReturnTarget({
        role: initialRole,
        orderId: registrationContext.orderId,
        calculationId: registrationContext.calculationId,
        returnUrl: registrationContext.returnUrl || returnUrl,
      }),
    [initialRole, registrationContext, returnUrl]
  );

  // Без role остаёмся на входе; register открывается только через mode=register или role.
  const [mode, setMode] = useState<Mode>(
    searchParams.get("mode") === "register" || Boolean(initialRole) ? "register" : "login"
  );
  const [activeCap, setActiveCap] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveCap((v) => (v + 1) % CAPABILITIES.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      className={cn(
        display.variable,
        body.variable,
        "landing-page relative flex min-h-dvh flex-col overflow-x-hidden text-foreground lg:h-dvh lg:max-h-dvh lg:overflow-hidden"
      )}
      style={{ fontFamily: "var(--font-landing-body), var(--font-geist-sans), sans-serif" }}
    >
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

      <header className={cn("relative z-20 flex shrink-0 items-center justify-between gap-4 py-3 sm:py-4", PAGE_X)}>
        <a href="/login" className="inline-flex shrink-0" aria-label={`${BRAND_NAME} — на главную`}>
          <Image
            src={BRAND_LOGO_SRC}
            alt={BRAND_NAME}
            width={BRAND_LOGO_WIDTH}
            height={BRAND_LOGO_HEIGHT}
            className="h-11 w-auto sm:h-12 lg:h-14"
            priority
          />
        </a>
        <ThemeToggle lightBg />
      </header>

      <div className={cn("relative z-10 flex min-h-0 flex-1 flex-col", PAGE_X)}>
        <section className="grid min-h-0 flex-1 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)] lg:grid-rows-[auto_minmax(0,1fr)] lg:gap-x-8 lg:gap-y-3 xl:grid-cols-[minmax(0,1fr)_minmax(24rem,30rem)] xl:gap-x-12">
          <div className="landing-reveal landing-reveal-d1 flex flex-col justify-start text-center lg:col-start-1 lg:row-start-1 lg:self-start lg:text-left">
            <h1
              className="text-[clamp(1.7rem,3.2vw,2.55rem)] font-semibold leading-[1.12] tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-landing-display), sans-serif" }}
            >
              {BRAND_NAME}
            </h1>

            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground sm:text-base">
              {BRAND_POSITIONING}
            </p>

            <p className="mt-5 flex items-start justify-center gap-2 text-sm leading-relaxed text-muted-foreground lg:justify-start">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-brand" />
              <span>Операционные действия становятся доступны после проверки компании.</span>
            </p>
          </div>

          <div
            className={cn(
              "relative z-20 w-full lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start",
              mode === "register" && "max-lg:fixed max-lg:inset-0 max-lg:z-40 max-lg:flex max-lg:max-h-none max-lg:items-stretch max-lg:bg-background max-lg:p-0",
              mode === "register" && "flex min-h-0 max-h-[min(70dvh,40rem)] lg:max-h-full"
            )}
          >
            {mode === "register" && (
              <div className="hidden max-lg:flex items-center justify-between border-b border-border px-4 py-3">
                <p className="text-sm font-semibold">Регистрация</p>
                <button type="button" className="text-sm text-muted-foreground" onClick={() => setMode("login")}>
                  Закрыть
                </button>
              </div>
            )}
            <AuthCard
              mode={mode}
              setMode={setMode}
              initialRole={initialRole}
              returnUrl={returnUrl}
              registrationContext={registrationContext}
              returnTarget={returnTarget}
            />
          </div>

          <div className="relative min-h-[160px] flex-1 sm:min-h-[200px] lg:col-start-1 lg:row-start-2 lg:min-h-0">
            <PortPhoto />
          </div>
        </section>

        <section className="landing-reveal landing-reveal-d6 shrink-0 pb-4 pt-3 sm:pb-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CAPABILITIES.map((item, index) => {
              const Icon = item.icon;
              const active = activeCap === index;
              return (
                <button
                  key={item.title}
                  type="button"
                  onMouseEnter={() => setActiveCap(index)}
                  onFocus={() => setActiveCap(index)}
                  className={cn(
                    "flex items-start gap-3 rounded-2xl border bg-white/90 px-4 py-3.5 text-left shadow-sm transition-all duration-200 dark:bg-white/[0.04]",
                    "hover:-translate-y-1 hover:border-brand/35 hover:shadow-lg hover:shadow-brand/10",
                    active
                      ? "-translate-y-1 border-brand/30 shadow-md shadow-brand/10"
                      : "border-border/70"
                  )}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#8b1e1e]/[0.1] text-brand">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                    <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{item.desc}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
