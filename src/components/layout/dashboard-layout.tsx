"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  Truck,
  FileText,
  BarChart3,
  Users,
  Building2,
  LogOut,
  Menu,
  X,
  Wallet,
  Car,
  Bell,
  ChevronDown,
  Wrench,
  Link2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { useState } from "react";
import { NavLogo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/theme-provider";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

interface NavDropdown {
  label: string;
  icon: React.ReactNode;
  items: Array<{ href: string; label: string }>;
}

type NavEntry = NavItem | NavDropdown;

function isDropdown(entry: NavEntry): entry is NavDropdown {
  return "items" in entry;
}

const CARRIER_NAV: NavEntry[] = [
  { href: "/carrier", label: "Поиск грузов", icon: <Package size={18} /> },
  { href: "/carrier/trips", label: "Мои заявки", icon: <Truck size={18} /> },
  {
    label: "Автопарк",
    icon: <Car size={18} />,
    items: [
      { href: "/carrier/fleet", label: "Автопарк" },
      { href: "/carrier/fleet/inspections", label: "Осмотры" },
      { href: "/carrier/fleet/driver-inspections", label: "Осмотры водителей" },
      { href: "/carrier/fleet/maintenance", label: "Тех. обслуживание" },
      { href: "/carrier/fleet/accidents", label: "ДТП и страховые случаи" },
      { href: "/carrier/fleet/fines", label: "Штрафы ГИБДД, МАДИ, АМПП" },
    ],
  },
  {
    label: "Сервис",
    icon: <Wrench size={18} />,
    items: [
      { href: "/carrier/service/gas-stations", label: "АЗС" },
      { href: "/carrier/service/parts", label: "Запчасти" },
      { href: "/carrier/service/tires", label: "Шиномонтаж" },
      { href: "/carrier/service/sto", label: "СТО" },
      { href: "/carrier/service/osago", label: "ОСАГО" },
    ],
  },
  { href: "/carrier/documents", label: "Документы", icon: <FileText size={18} /> },
  { href: "/carrier/finance", label: "Взаиморасчёты", icon: <Wallet size={18} /> },
  {
    label: "Интеграции",
    icon: <Link2 size={18} />,
    items: [
      { href: "/carrier/integrations/glonass", label: "ГЛОНАСС" },
      { href: "/carrier/integrations/other", label: "Другое" },
    ],
  },
];

const NAV_BY_ROLE: Record<string, NavEntry[]> = {
  admin: [
    { href: "/admin", label: "Панель", icon: <LayoutDashboard size={18} /> },
    { href: "/admin/companies", label: "Компании", icon: <Building2 size={18} /> },
    { href: "/admin/users", label: "Пользователи", icon: <Users size={18} /> },
    { href: "/admin/analytics", label: "Аналитика", icon: <BarChart3 size={18} /> },
  ],
  dispatcher: [
    { href: "/dispatcher", label: "Диспетчерская", icon: <LayoutDashboard size={18} /> },
    { href: "/dispatcher/orders", label: "Заявки", icon: <Package size={18} /> },
    { href: "/dispatcher/trips", label: "Рейсы", icon: <Truck size={18} /> },
    { href: "/dispatcher/users", label: "Пользователи", icon: <Users size={18} /> },
    { href: "/dispatcher/documents", label: "Документы", icon: <FileText size={18} /> },
    { href: "/dispatcher/analytics", label: "Аналитика", icon: <BarChart3 size={18} /> },
  ],
  shipper: [
    { href: "/shipper/platform", label: "Поиск груза", icon: <Truck size={18} /> },
    { href: "/shipper", label: "Мои заявки", icon: <Package size={18} /> },
    { href: "/shipper/documents", label: "Документы", icon: <FileText size={18} /> },
    { href: "/shipper/finance", label: "Взаиморасчёты", icon: <Wallet size={18} /> },
  ],
  shipping_line: [
    { href: "/shipping-line/platform", label: "Поиск груза", icon: <Truck size={18} /> },
    { href: "/shipping-line", label: "Мои перевозки", icon: <Package size={18} /> },
    { href: "/shipping-line/documents", label: "Документы", icon: <FileText size={18} /> },
    { href: "/shipping-line/finance", label: "Взаиморасчёты", icon: <Wallet size={18} /> },
  ],
  carrier_owner: CARRIER_NAV,
  driver_light: [
    { href: "/driver", label: "Мой рейс", icon: <Truck size={18} /> },
  ],
};

function getBasePath(role: string) {
  if (role === "carrier_owner") return "/carrier";
  if (role === "driver_light") return "/driver";
  if (role === "shipping_line") return "/shipping-line";
  return `/${role}`;
}

function isNavActive(pathname: string, href: string, basePath: string) {
  return pathname === href || (href !== basePath && pathname.startsWith(`${href}/`));
}

function isDropdownActive(pathname: string, items: Array<{ href: string }>, basePath: string) {
  return items.some((item) => isNavActive(pathname, item.href, basePath));
}

function DesktopNavDropdown({
  entry,
  pathname,
  basePath,
}: {
  entry: NavDropdown;
  pathname: string;
  basePath: string;
}) {
  const [open, setOpen] = useState(false);
  const active = isDropdownActive(pathname, entry.items, basePath);

  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={cn(
          "relative flex items-center gap-1 px-4 py-4 text-sm font-medium transition-colors",
          active ? "text-nav-text" : "text-nav-muted hover:text-nav-text"
        )}
      >
        {entry.label}
        <ChevronDown size={14} className={cn("transition-transform", open && "rotate-180")} />
        {active && (
          <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-nav-active" />
        )}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 min-w-[240px] rounded-xl border border-border bg-surface py-2 shadow-lg">
          {entry.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "block px-4 py-2.5 text-sm transition-colors",
                isNavActive(pathname, item.href, basePath)
                  ? "bg-brand/10 text-brand font-medium"
                  : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              )}
            >
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function DashboardLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { fullName: string; role: string; companyName: string };
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { theme } = useTheme();
  const navItems = NAV_BY_ROLE[user.role] || [];
  const basePath = getBasePath(user.role);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-nav-bg shadow-sm">
        <div className="mx-auto flex h-14 items-center gap-4 px-4 lg:px-6">
          <Link href={basePath} className="shrink-0">
            <NavLogo />
          </Link>

          <nav className="hidden lg:flex flex-1 items-center gap-1 ml-6">
            {navItems.map((item) => {
              if (isDropdown(item)) {
                return (
                  <DesktopNavDropdown
                    key={item.label}
                    entry={item}
                    pathname={pathname}
                    basePath={basePath}
                  />
                );
              }
              const active = isNavActive(pathname, item.href, basePath);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "relative px-4 py-4 text-sm font-medium transition-colors",
                    active ? "text-nav-text" : "text-nav-muted hover:text-nav-text"
                  )}
                >
                  {item.label}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-nav-active" />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="flex flex-1 lg:flex-none items-center justify-end gap-1">
            <ThemeToggle lightBg={theme === "light"} />
            <button
              className={cn(
                "hidden sm:flex rounded-xl p-2.5 transition-all",
                theme === "light" ? "text-nav-muted hover:bg-surface-hover" : "text-nav-muted hover:bg-white/10"
              )}
            >
              <Bell size={18} />
            </button>

            <div className="relative hidden sm:block">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-nav-text transition-all",
                  theme === "light" ? "hover:bg-surface-hover" : "hover:bg-white/10"
                )}
              >
                <div className="h-8 w-8 rounded-full bg-brand flex items-center justify-center text-xs font-bold text-white">
                  {user.fullName.charAt(0)}
                </div>
                <div className="text-left hidden md:block">
                  <p className="text-xs font-medium leading-none">{user.fullName.split(" ")[0]}</p>
                  <p className="text-[10px] text-nav-muted mt-0.5">{ROLE_LABELS[user.role]}</p>
                </div>
                <ChevronDown size={14} className="text-nav-muted" />
              </button>
              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full mt-2 z-50 w-56 rounded-xl border border-border bg-surface shadow-lg py-2">
                    <div className="px-4 py-2 border-b border-border">
                      <p className="text-sm font-medium text-foreground">{user.fullName}</p>
                      <p className="text-xs text-muted-foreground truncate">{user.companyName}</p>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-muted-foreground hover:bg-surface-hover hover:text-red-500 transition-all"
                    >
                      <LogOut size={16} />
                      Выйти
                    </button>
                  </div>
                </>
              )}
            </div>

            <button
              className={cn(
                "lg:hidden rounded-xl p-2.5 text-nav-text transition-all",
                theme === "light" ? "hover:bg-surface-hover" : "hover:bg-white/10"
              )}
              onClick={() => setMobileOpen(!mobileOpen)}
            >
              {mobileOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav
            className={cn(
              "lg:hidden border-t px-4 py-3 space-y-1",
              theme === "light" ? "border-border bg-surface-hover/50" : "border-white/10"
            )}
          >
            {navItems.map((item) => {
              if (isDropdown(item)) {
                return (
                  <div key={item.label} className="space-y-1">
                    <p className="px-3 pt-2 text-xs font-semibold uppercase tracking-wide text-nav-muted">
                      {item.label}
                    </p>
                    {item.items.map((sub) => {
                      const active = isNavActive(pathname, sub.href, basePath);
                      return (
                        <Link
                          key={sub.href}
                          href={sub.href}
                          onClick={() => setMobileOpen(false)}
                          className={cn(
                            "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm ml-2",
                            active
                              ? theme === "light"
                                ? "bg-brand/10 text-brand font-medium"
                                : "bg-white/10 text-nav-text font-medium"
                              : "text-nav-muted"
                          )}
                        >
                          {sub.label}
                        </Link>
                      );
                    })}
                  </div>
                );
              }
              const active = isNavActive(pathname, item.href, basePath);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm",
                    active
                      ? theme === "light"
                        ? "bg-brand/10 text-brand font-medium"
                        : "bg-white/10 text-nav-text font-medium"
                      : "text-nav-muted"
                  )}
                >
                  {item.icon}
                  {item.label}
                </Link>
              );
            })}
            <button
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-nav-muted"
            >
              <LogOut size={18} />
              Выйти
            </button>
          </nav>
        )}
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 py-6 lg:px-8 lg:py-8">{children}</main>
    </div>
  );
}
