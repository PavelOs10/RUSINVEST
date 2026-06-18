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
  Search,
  ClipboardList,
  Fuel,
  Cog,
  CircleDot,
  AlertTriangle,
  Receipt,
  Satellite,
  Plug,
  Ship,
  Box,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/lib/constants";
import { useEffect, useState } from "react";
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
  items: Array<{ href: string; label: string; icon?: React.ReactNode }>;
}

type NavEntry = NavItem | NavDropdown;

function isDropdown(entry: NavEntry): entry is NavDropdown {
  return "items" in entry;
}

const CARRIER_NAV: NavEntry[] = [
  { href: "/carrier/home", label: "Главная", icon: <LayoutDashboard size={20} /> },
  { href: "/carrier", label: "Поиск грузов", icon: <Search size={20} /> },
  { href: "/carrier/trips", label: "Мои заявки", icon: <ClipboardList size={20} /> },
  {
    label: "Автопарк",
    icon: <Car size={20} />,
    items: [
      { href: "/carrier/fleet", label: "Автопарк", icon: <Car size={16} /> },
      { href: "/carrier/fleet/maintenance", label: "Тех. обслуживание", icon: <Cog size={16} /> },
      { href: "/carrier/fleet/accidents", label: "ДТП и страховые случаи", icon: <AlertTriangle size={16} /> },
      { href: "/carrier/fleet/fines", label: "Штрафы ГИБДД, МАДИ, АМПП", icon: <Receipt size={16} /> },
    ],
  },
  {
    label: "Поставщики",
    icon: <Wrench size={20} />,
    items: [
      { href: "/carrier/service/gas-stations", label: "АЗС", icon: <Fuel size={16} /> },
      { href: "/carrier/service/parts", label: "Запчасти", icon: <Cog size={16} /> },
      { href: "/carrier/service/tires", label: "Шиномонтаж", icon: <CircleDot size={16} /> },
      { href: "/carrier/service/sto", label: "СТО", icon: <Wrench size={16} /> },
      { href: "/carrier/service/osago", label: "ОСАГО", icon: <FileText size={16} /> },
      { href: "/carrier/service/car-wash", label: "Мойка", icon: <Car size={16} /> },
    ],
  },
  { href: "/carrier/documents", label: "Документы", icon: <FileText size={20} /> },
  { href: "/carrier/finance", label: "Взаиморасчёты", icon: <Wallet size={20} /> },
  {
    label: "Интеграции",
    icon: <Link2 size={20} />,
    items: [
      { href: "/carrier/integrations/glonass", label: "ГЛОНАСС", icon: <Satellite size={16} /> },
      { href: "/carrier/integrations/other", label: "Другое", icon: <Plug size={16} /> },
    ],
  },
];

const NAV_BY_ROLE: Record<string, NavEntry[]> = {
  admin: [
    { href: "/admin", label: "Панель", icon: <LayoutDashboard size={20} /> },
    { href: "/admin/companies", label: "Компании", icon: <Building2 size={20} /> },
    { href: "/admin/users", label: "Пользователи", icon: <Users size={20} /> },
    { href: "/admin/carrier-own-orders", label: "Заявки вне платформы", icon: <ClipboardList size={20} /> },
    { href: "/admin/analytics", label: "Аналитика", icon: <BarChart3 size={20} /> },
  ],
  dispatcher: [
    { href: "/dispatcher", label: "Диспетчерская", icon: <LayoutDashboard size={20} /> },
    { href: "/dispatcher/orders", label: "Заявки", icon: <Package size={20} /> },
    { href: "/dispatcher/trips", label: "Рейсы", icon: <Truck size={20} /> },
    { href: "/dispatcher/users", label: "Пользователи", icon: <Users size={20} /> },
    { href: "/dispatcher/documents", label: "Документы", icon: <FileText size={20} /> },
    { href: "/dispatcher/analytics", label: "Аналитика", icon: <BarChart3 size={20} /> },
  ],
  shipper: [
    { href: "/shipper/platform", label: "Поиск груза", icon: <Search size={20} /> },
    { href: "/shipper", label: "Мои заявки", icon: <ClipboardList size={20} /> },
    { href: "/shipper/documents", label: "Документы", icon: <FileText size={20} /> },
    { href: "/shipper/finance", label: "Взаиморасчёты", icon: <Wallet size={20} /> },
  ],
  shipping_line: [
    { href: "/shipping-line/platform", label: "Поиск груза", icon: <Search size={20} /> },
    { href: "/shipping-line", label: "Мои перевозки", icon: <Ship size={20} /> },
    { href: "/shipping-line/documents", label: "Документы", icon: <FileText size={20} /> },
    { href: "/shipping-line/finance", label: "Взаиморасчёты", icon: <Wallet size={20} /> },
    { href: "/shipping-line/empty-equipment", label: "Сдача порожнего", icon: <Box size={20} /> },
  ],
  carrier_owner: CARRIER_NAV,
  driver_light: [{ href: "/driver", label: "Мой рейс", icon: <Truck size={20} /> }],
};

function getBasePath(role: string) {
  if (role === "carrier_owner") return "/carrier/home";
  if (role === "driver_light") return "/driver";
  if (role === "shipping_line") return "/shipping-line";
  return `/${role}`;
}

function collectNavHrefs(navItems: NavEntry[]): string[] {
  const hrefs: string[] = [];
  for (const entry of navItems) {
    if (isDropdown(entry)) {
      entry.items.forEach((item) => hrefs.push(item.href));
    } else {
      hrefs.push(entry.href);
    }
  }
  return hrefs;
}

function resolveActiveHref(pathname: string, hrefs: string[]): string | null {
  const matches = hrefs.filter((href) => pathname === href || pathname.startsWith(`${href}/`));
  if (!matches.length) return null;
  return matches.reduce((best, href) => (href.length > best.length ? href : best));
}

function isNavActive(href: string, activeHref: string | null) {
  return activeHref === href;
}

function isDropdownActive(items: Array<{ href: string }>, activeHref: string | null) {
  return items.some((item) => isNavActive(item.href, activeHref));
}

function SidebarDropdown({
  entry,
  activeHref,
  expanded,
}: {
  entry: NavDropdown;
  activeHref: string | null;
  expanded: boolean;
}) {
  const active = isDropdownActive(entry.items, activeHref);
  const [open, setOpen] = useState(active);

  useEffect(() => {
    if (active) setOpen(true);
  }, [active]);

  if (!expanded) {
    return (
      <div className="relative group/item">
        <button
          type="button"
          title={entry.label}
          className={cn(
            "flex w-full items-center justify-center rounded-xl p-2.5 transition-colors",
            active ? "bg-brand/15 text-brand" : "text-nav-muted hover:bg-surface-hover hover:text-nav-text"
          )}
        >
          {entry.icon}
        </button>
        <div className="absolute left-full top-0 z-50 ml-2 hidden min-w-[220px] rounded-xl border border-border bg-surface py-2 shadow-lg group-hover/item:block">
          <p className="px-3 py-1.5 text-xs font-semibold text-muted-foreground">{entry.label}</p>
          {entry.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 px-3 py-2 text-sm",
                isNavActive(item.href, activeHref)
                  ? "bg-brand/10 text-brand font-medium"
                  : "text-muted-foreground hover:bg-surface-hover"
              )}
            >
              {item.icon && <span className="shrink-0 opacity-70">{item.icon}</span>}
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn(
          "flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
          active ? "bg-brand/15 text-brand" : "text-nav-muted hover:bg-surface-hover hover:text-nav-text"
        )}
      >
        <span className="shrink-0">{entry.icon}</span>
        <span className="flex-1 text-left truncate">{entry.label}</span>
        <ChevronDown size={16} className={cn("shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="ml-4 mt-1 space-y-0.5 border-l border-border pl-3">
          {entry.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                isNavActive(item.href, activeHref)
                  ? "bg-brand/10 text-brand font-medium"
                  : "text-muted-foreground hover:bg-surface-hover hover:text-foreground"
              )}
            >
              {item.icon && <span className="shrink-0 opacity-70">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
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
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const { theme } = useTheme();
  const navItems = NAV_BY_ROLE[user.role] || [];
  const basePath = getBasePath(user.role);
  const activeHref = resolveActiveHref(pathname, collectNavHrefs(navItems));

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const sidebarContent = (expanded: boolean) => (
    <nav className="flex flex-1 flex-col gap-1 overflow-y-auto overflow-x-hidden p-3">
      {navItems.map((item) => {
        if (isDropdown(item)) {
          return (
            <SidebarDropdown
              key={item.label}
              entry={item}
              activeHref={activeHref}
              expanded={expanded}
            />
          );
        }
        const active = isNavActive(item.href, activeHref);
        return (
          <Link
            key={item.href}
            href={item.href}
            title={!expanded ? item.label : undefined}
            onClick={() => setMobileOpen(false)}
            className={cn(
              "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
              !expanded && "justify-center px-2.5",
              active ? "bg-brand/15 text-brand" : "text-nav-muted hover:bg-surface-hover hover:text-nav-text"
            )}
          >
            <span className="shrink-0">{item.icon}</span>
            {expanded && <span className="truncate">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar — icons by default, expands on hover */}
      <aside
        onMouseEnter={() => setSidebarExpanded(true)}
        onMouseLeave={() => setSidebarExpanded(false)}
        className={cn(
          "hidden lg:flex flex-col sticky top-0 h-screen border-r border-border bg-nav-bg shrink-0 transition-[width] duration-200 ease-out z-40",
          sidebarExpanded ? "w-64" : "w-[72px]"
        )}
      >
        <div className={cn("flex h-14 items-center border-b border-border px-3", sidebarExpanded ? "gap-2" : "justify-center")}>
          <Link href={basePath} className="shrink-0">
            {sidebarExpanded ? (
              <NavLogo />
            ) : (
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white text-xs font-bold">Р</div>
            )}
          </Link>
        </div>
        {sidebarContent(sidebarExpanded)}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <>
          <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setMobileOpen(false)} />
          <aside className="fixed inset-y-0 left-0 z-50 flex w-72 flex-col border-r border-border bg-nav-bg lg:hidden">
            <div className="flex h-14 items-center justify-between border-b border-border px-4">
              <NavLogo />
              <button type="button" onClick={() => setMobileOpen(false)} className="rounded-lg p-2 hover:bg-surface-hover">
                <X size={20} />
              </button>
            </div>
            {sidebarContent(true)}
          </aside>
        </>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-nav-bg px-4 shadow-sm">
          <button
            type="button"
            className="rounded-xl p-2.5 text-nav-text hover:bg-surface-hover lg:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={20} />
          </button>

          <div className="flex flex-1 items-center justify-end gap-1">
            <ThemeToggle lightBg={theme === "light"} />
            <button className="hidden sm:flex rounded-xl p-2.5 text-nav-muted hover:bg-surface-hover transition-all">
              <Bell size={18} />
            </button>

            <div className="relative">
              <button
                onClick={() => setUserMenuOpen(!userMenuOpen)}
                className={cn(
                  "flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-nav-text transition-all",
                  theme === "light" ? "hover:bg-surface-hover" : "hover:bg-white/10"
                )}
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand text-xs font-bold text-white">
                  {user.fullName.charAt(0)}
                </div>
                <div className="hidden text-left md:block">
                  <p className="text-xs font-medium leading-none">{user.fullName.split(" ")[0]}</p>
                  <p className="mt-0.5 text-[10px] text-nav-muted">{ROLE_LABELS[user.role]}</p>
                </div>
                <ChevronDown size={14} className="hidden text-nav-muted md:block" />
              </button>
              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-border bg-surface py-2 shadow-lg">
                    <div className="border-b border-border px-4 py-2">
                      <p className="text-sm font-medium text-foreground">{user.fullName}</p>
                      <p className="truncate text-xs text-muted-foreground">{user.companyName}</p>
                    </div>
                    <button
                      onClick={handleLogout}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-muted-foreground transition-all hover:bg-surface-hover hover:text-red-500"
                    >
                      <LogOut size={16} />
                      Выйти
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
