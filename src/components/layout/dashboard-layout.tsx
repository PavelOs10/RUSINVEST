"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useSearchParams } from "next/navigation";
import {
  LayoutDashboard,
  Package,
  Truck,
  FileText,
  FileSpreadsheet,
  BarChart3,
  Users,
  Building2,
  LogOut,
  Menu,
  X,
  Wallet,
  ChevronDown,
  ClipboardList,
  Search,
  Ship,
  Box,
  ShieldCheck,
  LifeBuoy,
  Landmark,
  Banknote,
  HelpCircle,
  LayoutGrid,
  CreditCard,
  CarFront,
  Wrench,
  Ticket,
  ShieldAlert,
  Scale,
  Trash2,
  Target,
  Plug,
  ScrollText,
  AlertTriangle,
  Workflow,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { sessionRoleLabel } from "@/lib/constants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/theme-provider";
import { NotificationsMenu } from "@/components/features/notifications-menu";
import { CallbackWidget } from "@/components/features/callback-widget";
import { HelpMenuFeedback } from "@/components/features/help-menu-feedback";
import { NavLogo } from "@/components/ui/logo";
import { ToastProvider } from "@/components/ui/toast";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  /** Прямая ссылка без подменю — не раскрывать панель при наведении. */
  noHoverExpand?: boolean;
}

interface NavLink {
  href: string;
  label: string;
  icon?: React.ReactNode;
  /** Выделить пункт жирным (как у раскрывающих групп). */
  bold?: boolean;
  /** Сместить пункт вправо (подпункт внутри блока). */
  indent?: boolean;
}

interface NavSubmenu {
  label: string;
  icon?: React.ReactNode;
  items: NavLink[];
}

/** Некликабельный заголовок блока внутри панели. */
interface NavHeading {
  heading: string;
}

interface NavDivider {
  divider: true;
}

type NavSectionChild = NavLink | NavSubmenu | NavHeading | NavDivider;

function isSubmenu(child: NavSectionChild): child is NavSubmenu {
  return "items" in child && !("href" in child);
}

function isHeading(child: NavSectionChild): child is NavHeading {
  return "heading" in child;
}

function isDivider(child: NavSectionChild): child is NavDivider {
  return "divider" in child;
}

function isNavLink(child: NavSectionChild): child is NavLink {
  return "href" in child;
}

interface NavSection {
  section: string;
  icon: React.ReactNode;
  items: NavSectionChild[];
  /** Закрепить секцию внизу рельсы иконок (например «Помощь»). */
  pinBottom?: boolean;
  /** Не показывать крупный заголовок панели — блоки задаются heading-ами внутри. */
  hideTitle?: boolean;
  /** Заголовок второй панели, если отличается от имени секции в рельсе. */
  panelTitle?: string;
}

type NavEntry = NavItem | NavSection;

function isSection(entry: NavEntry): entry is NavSection {
  return "items" in entry;
}

const HELP_SECTION_CARRIER: NavSection = {
  section: "Помощь",
  icon: <HelpCircle size={24} strokeWidth={1.75} />,
  pinBottom: true,
  items: [
    { href: "/carrier/help/news", label: "Новости" },
    { href: "/carrier/help/knowledge", label: "База знаний" },
    { href: "/carrier/help/support", label: "Техподдержка" },
    { href: "/carrier/help/legal", label: "Правовые документы" },
  ],
};

const HELP_SECTION_SHIPPER: NavSection = {
  section: "Помощь",
  icon: <HelpCircle size={24} strokeWidth={1.75} />,
  pinBottom: true,
  items: [
    { href: "/shipper/help/news", label: "Новости" },
    { href: "/shipper/help/knowledge", label: "База знаний" },
    { href: "/shipper/help/support", label: "Техподдержка" },
    { href: "/shipper/help/legal", label: "Правовые документы" },
  ],
};

/** Итоговое меню роли «Перевозчик» — правки по макетам боковой панели */
const CARRIER_NAV: NavEntry[] = [
  {
    section: "Кабинет перевозчика",
    icon: <LayoutGrid size={24} strokeWidth={1.75} />,
    items: [
      { href: "/carrier/home", label: "Главное" },
      { href: "/carrier/goals", label: "Цели" },
      { href: "/carrier", label: "Поиск груза" },
      { href: "/carrier/trips", label: "Мои заявки" },
      { divider: true },
      { heading: "Аналитика" },
      { href: "/carrier/fleet/analytics", label: "Сводка по ТС" },
      { href: "/carrier/analytics", label: "Сводка по водителям" },
      { divider: true },
      { heading: "Настройки" },
      { href: "/carrier/company", label: "Профиль компании" },
      { href: "/carrier/employees", label: "Сотрудники" },
      { href: "/carrier/settings/api", label: "API" },
      { href: "/carrier/settings/integrations", label: "Интеграции" },
    ],
  },
  {
    section: "Автопарк",
    icon: <Wrench size={24} strokeWidth={1.75} />,
    items: [
      { href: "/carrier/fleet?tab=drivers", label: "Водители" },
      { href: "/carrier/fleet?tab=fleet", label: "Техника" },
      { divider: true },
      { heading: "Обслуживание" },
      { href: "/carrier/fleet/maintenance", label: "Проблемы" },
      { href: "/carrier/fleet/service-reminders", label: "Плановое обслуживание" },
      { href: "/carrier/fleet/service-book", label: "Сервисная книжка" },
      { href: "/carrier/fleet/warehouse", label: "Склад" },
      { href: "/carrier/fleet/fuel", label: "Контроль топлива" },
      { href: "/carrier/fleet/tires", label: "Учёт шин и покрышек" },
      { divider: true },
      { heading: "Безопасность / Сервисы" },
      { href: "/carrier/fleet/fines", label: "Штрафы" },
      { href: "/carrier/fleet/port-pass", label: "Пропуска" },
      { href: "/carrier/fleet/accidents", label: "ДТП и страховые случаи" },
      { href: "/carrier/fleet/driver-inspections", label: "Осмотры водителями" },
    ],
  },
  {
    section: "Документооборот",
    icon: <FileText size={24} strokeWidth={1.75} />,
    items: [
      { href: "/carrier/documents", label: "Документы по рейсам" },
      { href: "/carrier/documents?type=upd", label: "Счета и УПД" },
      { href: "/carrier/documents?type=reconciliation", label: "Акт сверки" },
      { href: "/carrier/finance", label: "Взаиморасчёты" },
    ],
  },
  { href: "/carrier/trash", label: "Корзина", icon: <Trash2 size={24} strokeWidth={1.75} />, noHoverExpand: true },
  {
    section: "Финансирование",
    icon: <Banknote size={24} strokeWidth={1.75} />,
    items: [
      { href: "/carrier/financing/business", label: "Финансирование бизнеса" },
      { href: "/carrier/financing/express", label: "Деньги на рейс" },
      { divider: true },
      { heading: "РУСИНВЕСТ Флот" },
      { href: "/carrier/financing/leasing", label: "Авто в лизинг" },
      { href: "/carrier/financing/leasing-apps", label: "Заявки на лизинг" },
    ],
  },
  { href: "/carrier/bank", label: "РУСИНВЕСТ Банк", icon: <Landmark size={24} strokeWidth={1.75} />, noHoverExpand: true },
  HELP_SECTION_CARRIER,
];

const NAV_BY_ROLE: Record<string, NavEntry[]> = {
  admin: [
    { href: "/admin", label: "Панель", icon: <LayoutDashboard size={24} strokeWidth={1.75} /> },
    { href: "/admin/registrations", label: "Заявки на регистрацию", icon: <ShieldCheck size={24} strokeWidth={1.75} /> },
    { href: "/admin/support", label: "Техподдержка", icon: <LifeBuoy size={24} strokeWidth={1.75} /> },
    { href: "/admin/companies", label: "Компании", icon: <Building2 size={24} strokeWidth={1.75} /> },
    { href: "/admin/shipper-terms", label: "Условия заказчиков", icon: <Scale size={24} strokeWidth={1.75} /> },
    { href: "/admin/users", label: "Пользователи", icon: <Users size={24} strokeWidth={1.75} /> },
    { href: "/admin/prospects", label: "Потенциальные заказчики", icon: <Target size={24} strokeWidth={1.75} /> },
    { href: "/admin/carrier-own-orders", label: "Заявки вне платформы", icon: <ClipboardList size={24} strokeWidth={1.75} /> },
    { href: "/admin/financing-applications", label: "Финансирование", icon: <CreditCard size={24} strokeWidth={1.75} /> },
    { href: "/admin/trip-money", label: "Деньги на рейс", icon: <Wallet size={24} strokeWidth={1.75} /> },
    { href: "/admin/reconciliation", label: "Акты сверки", icon: <FileSpreadsheet size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/invoices", label: "Счета и УПД", icon: <FileText size={24} strokeWidth={1.75} /> },
    { href: "/admin/trash", label: "Корзина", icon: <Trash2 size={24} strokeWidth={1.75} /> },
    { href: "/admin/tariffs", label: "Тарифы дорог", icon: <Landmark size={24} strokeWidth={1.75} /> },
    { href: "/admin/leasing-offers", label: "Лизинг. предложения", icon: <CarFront size={24} strokeWidth={1.75} /> },
    { href: "/admin/leasing-applications", label: "Заявки на лизинг", icon: <CreditCard size={24} strokeWidth={1.75} /> },
    { href: "/admin/analytics", label: "Аналитика", icon: <BarChart3 size={24} strokeWidth={1.75} /> },
    { href: "/admin/integrations", label: "Интеграции", icon: <Plug size={24} strokeWidth={1.75} /> },
    { href: "/admin/automations", label: "Автоматизации", icon: <Workflow size={24} strokeWidth={1.75} /> },
    { href: "/admin/audit", label: "Журнал действий", icon: <ScrollText size={24} strokeWidth={1.75} /> },
    { href: "/admin/port-passes", label: "Пропуска", icon: <Ticket size={24} strokeWidth={1.75} /> },
  ],
  dispatcher: [
    { href: "/dispatcher", label: "Диспетчерская", icon: <LayoutDashboard size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/orders", label: "Заявки", icon: <Package size={24} strokeWidth={1.75} /> },
    { href: "/admin/shipper-terms", label: "Условия заказчиков", icon: <Scale size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/trips", label: "Рейсы", icon: <Truck size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/problems", label: "Проблемы", icon: <AlertTriangle size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/users", label: "Команда", icon: <Users size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/documents", label: "Документы", icon: <FileText size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/trash", label: "Корзина", icon: <Trash2 size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/invoices", label: "Счета и УПД", icon: <FileSpreadsheet size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/reconciliation", label: "Акты сверки", icon: <FileSpreadsheet size={24} strokeWidth={1.75} /> },
    { href: "/dispatcher/analytics", label: "Аналитика", icon: <BarChart3 size={24} strokeWidth={1.75} /> },
  ],
  shipper: [
    {
      section: "Кабинет заказчика",
      icon: <LayoutGrid size={24} strokeWidth={1.75} />,
      items: [
        { href: "/shipper", label: "Мои заявки", bold: true },
        { href: "/shipper/credit", label: "РУСИНВЕСТ Финансы" },
        { href: "/shipper/documents", label: "Документы по рейсам" },
        { href: "/shipper/invoices", label: "Счета и УПД" },
        { href: "/shipper/reconciliation", label: "Акт сверки" },
        { href: "/shipper/goals", label: "Цели" },
        { href: "/shipper/company", label: "Профиль компании" },
        { href: "/shipper/employees", label: "Управление доступом" },
        { href: "/shipper/settings/api", label: "API и интеграции" },
      ],
    },
    { href: "/shipper/trash", label: "Корзина", icon: <Trash2 size={24} strokeWidth={1.75} />, noHoverExpand: true },
    HELP_SECTION_SHIPPER,
  ],
  shipping_line: [
    { href: "/shipping-line/platform", label: "Поиск груза", icon: <Search size={24} strokeWidth={1.75} /> },
    { href: "/shipping-line", label: "Мои перевозки", icon: <Ship size={24} strokeWidth={1.75} /> },
    { href: "/shipping-line/documents", label: "Документы", icon: <FileText size={24} strokeWidth={1.75} /> },
    { href: "/shipping-line/finance", label: "Взаиморасчёты", icon: <Wallet size={24} strokeWidth={1.75} /> },
    { href: "/shipping-line/empty-equipment", label: "Сдача порожнего", icon: <Box size={24} strokeWidth={1.75} /> },
  ],
  carrier_owner: CARRIER_NAV,
  driver_light: [
    { href: "/driver", label: "Мой рейс", icon: <Truck size={24} strokeWidth={1.75} /> },
    { href: "/driver/inspections", label: "Осмотры", icon: <ClipboardList size={24} strokeWidth={1.75} /> },
    { href: "/driver/port-pass", label: "Пропуска", icon: <Ticket size={24} strokeWidth={1.75} /> },
    { href: "/driver/accidents", label: "ДТП", icon: <ShieldAlert size={24} strokeWidth={1.75} /> },
  ],
};

function getBasePath(role: string) {
  if (role === "carrier_owner") return "/carrier/home";
  if (role === "driver_light") return "/driver";
  if (role === "shipping_line") return "/shipping-line";
  return `/${role}`;
}

const NAV_LINK_CLASSES = "flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors";
const NAV_LINK_ACTIVE = "bg-nav-active-bg text-brand font-semibold";
const NAV_LINK_INACTIVE = "text-nav-text/80 hover:bg-surface-hover hover:text-nav-text";

const ICON_RAIL_W = 72;
const MAIN_PANEL_W = 256;
const SUB_PANEL_W = 256;

function collectChildHrefs(items: NavSectionChild[]): string[] {
  const hrefs: string[] = [];
  for (const child of items) {
    if (isSubmenu(child)) hrefs.push(...child.items.map((item) => item.href));
    else if (isNavLink(child)) hrefs.push(child.href);
  }
  return hrefs;
}

function collectNavHrefs(navItems: NavEntry[]): string[] {
  const hrefs: string[] = [];
  for (const entry of navItems) {
    if (isSection(entry)) hrefs.push(...collectChildHrefs(entry.items));
    else hrefs.push(entry.href);
  }
  return hrefs;
}

function hrefCouldMatch(href: string, pathname: string, search: string): boolean {
  const [path, query = ""] = href.split("?");
  if (query) {
    if (pathname !== path) return false;
    const want = new URLSearchParams(query);
    const have = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    for (const [k, v] of want.entries()) {
      if (have.get(k) !== v) return false;
    }
    return true;
  }
  // Точное совпадение пути или вложенный путь (но не «ложное» совпадение коротких префиксов
  // вроде /carrier → /carrier/bank: для верхнеуровневых листьев требуем exact или child).
  if (pathname === path) return true;
  if (!pathname.startsWith(`${path}/`)) return false;
  // Банк / финансирование / короткие корни не должны подсвечиваться на чужих ветках.
  if (path === "/carrier" || path === "/shipper") return false;
  return true;
}

function resolveActiveHref(hrefs: string[], pathname: string, search: string): string | null {
  let normalized = search.startsWith("?") ? search : search ? `?${search}` : "";
  if (pathname === "/carrier/fleet") {
    const params = new URLSearchParams(normalized.startsWith("?") ? normalized.slice(1) : normalized);
    if (!params.get("tab")) {
      params.set("tab", "fleet");
      normalized = `?${params.toString()}`;
    }
  }

  const matches = hrefs.filter((h) => hrefCouldMatch(h, pathname, normalized));
  if (!matches.length) return null;
  return matches.reduce((best, h) => (h.length > best.length ? h : best));
}

function isActiveHref(href: string, activeHref: string | null) {
  return activeHref != null && activeHref === href;
}

function normalizeNavLink(link: string): { path: string; search: string } {
  try {
    if (link.startsWith("http")) {
      const u = new URL(link);
      return { path: u.pathname, search: u.search.startsWith("?") ? u.search.slice(1) : u.search };
    }
  } catch {
    /* fallthrough */
  }
  const [path, search = ""] = link.split("?");
  return { path, search };
}

/** Сколько непрочитанных уведомлений относится к пункту меню. */
function countBadgesForHref(href: string, links: string[], trashBadge = 0): number {
  const want = normalizeNavLink(href);
  if (want.path.endsWith("/trash")) return trashBadge;
  return links.filter((link) => {
    const have = normalizeNavLink(link);
    if (have.path !== want.path) return false;
    if (!want.search) return true;
    const wantParams = new URLSearchParams(want.search);
    const haveParams = new URLSearchParams(have.search);
    for (const [k, v] of wantParams.entries()) {
      if (haveParams.get(k) !== v) return false;
    }
    return true;
  }).length;
}

function countBadgesForChildren(items: NavSectionChild[], links: string[], trashCount = 0): number {
  let n = 0;
  for (const child of items) {
    if (isSubmenu(child)) {
      for (const item of child.items) n += countBadgesForHref(item.href, links, trashCount);
    } else if (isNavLink(child)) {
      n += countBadgesForHref(child.href, links, trashCount);
    }
  }
  return n;
}

function NavBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}

function NavBadgeDot({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-0.5 text-[9px] font-bold leading-none text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}

function sectionHasActive(items: NavSectionChild[], activeHref: string | null) {
  if (!activeHref) return false;
  return collectChildHrefs(items).includes(activeHref);
}

function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Image
      src="/logos/logo-mark.png"
      alt="РУСИНВЕСТ"
      width={size}
      height={size}
      className="object-contain"
      style={{ width: size, height: size }}
      priority
    />
  );
}

export function DashboardLayout({
  children,
  user,
}: {
  children: React.ReactNode;
  user: {
    fullName: string;
    role: string;
    staffRole?: string | null;
    companyName: string;
    phone?: string;
    managerName?: string;
    managerPhone?: string;
    companyStatus?: string;
  };
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams?.toString() ? `?${searchParams.toString()}` : "";
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [openSection, setOpenSection] = useState<NavSection | null>(null);
  const [unreadLinks, setUnreadLinks] = useState<string[]>([]);
  const [trashCount, setTrashCount] = useState(0);
  const [trashSeen, setTrashSeen] = useState(0);
  const trashBadge = Math.max(0, trashCount - trashSeen);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { theme } = useTheme();
  const navItems = useMemo(() => {
    return (NAV_BY_ROLE[user.role] || []).map((entry) => {
      if (user.role !== "shipper" || !isSection(entry)) return entry;
      const hideAccess = user.staffRole === "accountant" || user.staffRole === "dispatcher";
      if (!hideAccess) return entry;
      return {
        ...entry,
        items: entry.items.filter((child) => {
          if (!isNavLink(child)) return true;
          return child.href !== "/shipper/employees" && child.href !== "/shipper/settings/api";
        }),
      };
    });
  }, [user.role, user.staffRole]);
  const hasTrashNav = useMemo(
    () => collectNavHrefs(navItems).some((href) => href.endsWith("/trash")),
    [navItems],
  );
  const basePath = getBasePath(user.role);
  const activeHref = resolveActiveHref(collectNavHrefs(navItems), pathname, search);

  const topNav = navItems.filter((e) => !(isSection(e) && e.pinBottom));
  const bottomNav = navItems.filter((e) => isSection(e) && e.pinBottom);

  const loadNavBadges = useCallback(async () => {
    try {
      const res = await fetch("/api/nav-badges", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { links?: string[] };
        setUnreadLinks(data.links ?? []);
      }
    } catch {
      /* ignore */
    }
    if (!hasTrashNav) {
      setTrashCount(0);
      return;
    }
    try {
      const trashRes = await fetch("/api/trash?count=1", { cache: "no-store" });
      if (trashRes.ok) {
        const trashData = (await trashRes.json()) as { count?: number };
        setTrashCount(Number(trashData.count) || 0);
      }
    } catch {
      /* ignore */
    }
  }, [hasTrashNav]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("rusinvest.trash-seen-count");
      if (raw) setTrashSeen(Number(raw) || 0);
    } catch {
      /* ignore */
    }
  }, []);

  // Отмечаем просмотренным только при смене раздела — не на каждом поллинге
  useEffect(() => {
    if (!pathname) return;
    void fetch("/api/nav-badges", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: pathname }),
    }).catch(() => null);
  }, [pathname]);

  useEffect(() => {
    void loadNavBadges();
    const t = setInterval(() => void loadNavBadges(), 60_000);
    return () => clearInterval(t);
  }, [loadNavBadges]);

  useEffect(() => {
    if (!pathname?.endsWith("/trash")) return;
    setTrashSeen(trashCount);
    try {
      window.localStorage.setItem("rusinvest.trash-seen-count", String(trashCount));
    } catch {
      /* ignore */
    }
  }, [pathname, trashCount]);

  useEffect(() => {
    setOpenSection(null);
    setHovering(false);
    setMobileOpen(false);
  }, [pathname, search]);

  useEffect(() => {
    return () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, []);

  // Главная панель с подписями открывается только при наведении на вкладку без подменю.
  // Пустое место рельсы панель не раскрывает.
  const subOpen = openSection != null;
  const mainExpanded = hovering && !subOpen;
  /** Ширина области наведения/оверлея; контент не сдвигается — только рельса иконок. */
  const shellWidth = subOpen
    ? ICON_RAIL_W + SUB_PANEL_W
    : mainExpanded
      ? MAIN_PANEL_W
      : ICON_RAIL_W;

  function cancelClose() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
  }

  function scheduleClose() {
    cancelClose();
    closeTimer.current = setTimeout(() => {
      setHovering(false);
      setOpenSection(null);
    }, 120);
  }

  function handleSidebarEnter() {
    cancelClose();
  }

  /** Пустое место / лого / лист — раскрыть главную, закрыть вторую. */
  function expandMainOnly() {
    cancelClose();
    setHovering(true);
    setOpenSection(null);
  }

  function showSection(entry: NavSection) {
    cancelClose();
    setHovering(true);
    setOpenSection(entry);
  }

  function clearPanels() {
    setOpenSection(null);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  function renderIconButton(
    entry: NavEntry,
    opts?: { onNavigate?: () => void; forceExpanded?: boolean }
  ) {
    const expanded = opts?.forceExpanded ?? mainExpanded;

    if (isSection(entry)) {
      const active =
        sectionHasActive(entry.items, activeHref) || openSection?.section === entry.section;
      const badge = countBadgesForChildren(entry.items, unreadLinks, trashBadge);
      return (
        <button
          key={`section-${entry.section}`}
          type="button"
          title={!expanded ? entry.section : undefined}
          onMouseEnter={() => showSection(entry)}
          onFocus={() => showSection(entry)}
          onClick={() => showSection(entry)}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors",
            !expanded && "justify-center px-2.5",
            active ? "bg-nav-active-bg text-brand" : "text-nav-muted hover:bg-surface-hover hover:text-nav-text"
          )}
        >
          <span className="relative shrink-0 text-current">
            {entry.icon}
            {!expanded && <NavBadgeDot count={badge} />}
          </span>
          {expanded && (
            <>
              <span className="flex-1 truncate text-left font-semibold">{entry.section}</span>
              <NavBadge count={badge} />
            </>
          )}
        </button>
      );
    }

    const active = isActiveHref(entry.href, activeHref);
    const badge = countBadgesForHref(entry.href, unreadLinks, trashBadge);
    const leafLabel = entry.label;
    return (
      <Link
        key={`leaf-${entry.label}`}
        href={entry.href}
        title={!expanded ? leafLabel : undefined}
        onMouseEnter={() => {
          cancelClose();
          if (entry.noHoverExpand) {
            setOpenSection(null);
            setHovering(false);
            return;
          }
          expandMainOnly();
        }}
        onClick={() => {
          clearPanels();
          opts?.onNavigate?.();
        }}
        className={cn(
          "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors",
          !expanded && "justify-center px-2.5",
          active ? "bg-nav-active-bg text-brand" : "text-nav-muted hover:bg-surface-hover hover:text-nav-text"
        )}
      >
        <span className="relative shrink-0 text-current">
          {entry.icon}
          {!expanded && <NavBadgeDot count={badge} />}
        </span>
        {expanded && (
          <>
            <span className="truncate flex-1">{leafLabel}</span>
            <NavBadge count={badge} />
          </>
        )}
      </Link>
    );
  }

  function renderIconRail(opts?: { onNavigate?: () => void; forceExpanded?: boolean }) {
    return (
      <nav className="flex flex-1 flex-col overflow-y-auto overflow-x-hidden p-3">
        <div className="flex flex-col gap-2">{topNav.map((item) => renderIconButton(item, opts))}</div>
        <div className="min-h-[24px] flex-1" aria-hidden />
        {bottomNav.length > 0 && (
          <div className="flex flex-col gap-2 pt-1">
            {bottomNav.map((item) => renderIconButton(item, opts))}
          </div>
        )}
      </nav>
    );
  }

  function renderSubPanel(onNavigate?: () => void) {
    if (!openSection) return null;

    return (
      <div className="flex h-full min-w-0 flex-1 flex-col bg-nav-bg">
        <div className="flex h-14 shrink-0 items-center border-b border-border px-4">
          {!openSection.hideTitle && (
            <h2 className="min-w-0 text-xl font-bold leading-tight tracking-tight text-black dark:text-white">
              {openSection.panelTitle ?? openSection.section}
            </h2>
          )}
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3">
          {openSection.items.map((child, index) => {
            if (isDivider(child)) {
              return (
                <div
                  key={`div-${openSection.section}-${index}`}
                  className="mx-1 my-1.5 border-t border-border"
                  role="separator"
                />
              );
            }
            if (isHeading(child)) {
              return (
                <div
                  key={`head-${openSection.section}-${child.heading}`}
                  className="pointer-events-none select-none px-3 py-1.5 text-center text-sm font-bold text-nav-text"
                >
                  {child.heading}
                </div>
              );
            }
            if (isSubmenu(child)) {
              const active = child.items.some((item) => isActiveHref(item.href, activeHref));
              return (
                <div key={`sub-${openSection.section}-${child.label}`} className="rounded-lg">
                  <div
                    className={cn(
                      "flex w-full items-center gap-2.5 rounded-lg px-3 py-1.5 text-sm",
                      active ? "text-brand" : "text-nav-text"
                    )}
                  >
                    {child.icon && <span className="shrink-0 text-current">{child.icon}</span>}
                    <span className="flex-1 truncate text-left font-bold">{child.label}</span>
                  </div>
                  <div className="mb-1 space-y-1 pl-3">
                    {child.items.map((item) => {
                      const itemActive = isActiveHref(item.href, activeHref);
                      const itemBadge = countBadgesForHref(item.href, unreadLinks, trashBadge);
                      const itemLabel = item.label;
                      return (
                        <Link
                          key={`subitem-${child.label}-${item.label}`}
                          href={item.href}
                          onClick={() => {
                            clearPanels();
                            onNavigate?.();
                          }}
                          className={cn(
                            NAV_LINK_CLASSES,
                            itemActive ? NAV_LINK_ACTIVE : NAV_LINK_INACTIVE,
                            item.bold && !itemActive && "font-bold text-nav-text"
                          )}
                        >
                          <span className="truncate flex-1">{itemLabel}</span>
                          <NavBadge count={itemBadge} />
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            }

            const active = isActiveHref(child.href, activeHref);
            const childBadge = countBadgesForHref(child.href, unreadLinks, trashBadge);
            const childLabel = child.label;
            return (
              <Link
                key={`item-${openSection.section}-${child.label}`}
                href={child.href}
                onClick={() => {
                  clearPanels();
                  onNavigate?.();
                }}
                className={cn(
                  NAV_LINK_CLASSES,
                  active ? NAV_LINK_ACTIVE : NAV_LINK_INACTIVE,
                  child.bold && !active && "font-bold text-nav-text",
                  child.indent && "pl-6"
                )}
              >
                <span className="truncate flex-1">{childLabel}</span>
                <NavBadge count={childBadge} />
              </Link>
            );
          })}
        </nav>
        {openSection.section === "Помощь" && (
          <HelpMenuFeedback
            newsHref={user.role === "shipper" ? "/shipper/help/news" : "/carrier/help/news"}
            onNavigate={() => {
              clearPanels();
              onNavigate?.();
            }}
          />
        )}
      </div>
    );
  }

  function renderDesktopSidebar() {
    return (
      <div
        className="fixed left-0 top-0 z-40 hidden h-screen lg:block"
        style={{ width: shellWidth }}
        onMouseEnter={handleSidebarEnter}
        onMouseLeave={scheduleClose}
      >
        <div className="relative h-full">
          {/* Вторая панель — поверх главной (под рельсой иконок) */}
          {subOpen && (
            <div
              className="absolute inset-0 z-10 flex border-r border-border bg-nav-bg shadow-xl"
              style={{ paddingLeft: ICON_RAIL_W }}
            >
              {renderSubPanel()}
            </div>
          )}

          {/* Главная: при открытой второй — только иконки + лого */}
          <aside
            className={cn(
              "relative z-20 flex h-full flex-col overflow-hidden border-r border-border bg-nav-bg transition-[width] duration-200 ease-out",
              mainExpanded && "shadow-xl",
              subOpen && "border-r-transparent bg-transparent"
            )}
            style={{ width: mainExpanded ? MAIN_PANEL_W : ICON_RAIL_W }}
          >
            <div
              className={cn(
                "flex h-14 shrink-0 items-center border-b border-border px-3",
                mainExpanded ? "justify-start" : "justify-center",
                subOpen && "border-border bg-nav-bg"
              )}
            >
              <Link href={basePath} onClick={clearPanels} className="shrink-0">
                {mainExpanded ? <NavLogo /> : <BrandMark size={36} />}
              </Link>
            </div>
            <div className={cn("flex min-h-0 flex-1 flex-col", subOpen && "bg-nav-bg")}>
              {renderIconRail()}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  function renderMobileSidebar() {
    return (
      <aside className="relative flex h-full w-72 flex-col overflow-hidden border-r border-border bg-nav-bg">
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-3">
          <Link href={basePath} className="flex items-center gap-2" onClick={clearPanels}>
            <BrandMark size={32} />
            <span className="text-sm font-bold text-nav-text">РУСИНВЕСТ</span>
          </Link>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              clearPanels();
            }}
            className="rounded-lg p-2 hover:bg-surface-hover"
          >
            <X size={24} strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <div className="flex w-[72px] shrink-0 flex-col border-r border-border">
            {renderIconRail({ onNavigate: () => setMobileOpen(false) })}
          </div>
          {openSection ? (
            renderSubPanel(() => setMobileOpen(false))
          ) : (
            <div className="flex flex-1 flex-col overflow-y-auto p-3">
              <p className="px-2 py-3 text-xs text-muted-foreground">
                Нажмите на раздел слева, чтобы открыть меню
              </p>
              {topNav
                .filter((e) => !isSection(e))
                .map((item) =>
                  renderIconButton(item, {
                    onNavigate: () => setMobileOpen(false),
                    forceExpanded: true,
                  })
                )}
            </div>
          )}
        </div>
      </aside>
    );
  }

  return (
    <ToastProvider>
    <div className="flex h-dvh overflow-hidden">
      {/* Только рельса иконок; раскрытые панели поверх контента */}
      <div className="hidden w-[72px] shrink-0 lg:block" aria-hidden />

      {renderDesktopSidebar()}

      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-black/50 lg:hidden"
            onClick={() => {
              setMobileOpen(false);
              clearPanels();
            }}
          />
          <div className="fixed inset-y-0 left-0 z-50 lg:hidden">{renderMobileSidebar()}</div>
        </>
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-nav-bg px-4 shadow-sm">
          <button
            type="button"
            className="rounded-xl p-2.5 text-nav-text hover:bg-surface-hover lg:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={24} strokeWidth={1.75} />
          </button>

          {user.managerName && (user.role === "shipper" || user.role === "carrier_owner") && (
            <p className="hidden truncate text-sm text-nav-muted lg:block">
              Менеджер: <span className="text-nav-text">{user.managerName}</span>
              {user.managerPhone && <> · {user.managerPhone}</>}
            </p>
          )}

          <div className="flex flex-1 items-center justify-end gap-1">
            <ThemeToggle lightBg={theme === "light"} />
            <NotificationsMenu />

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
                <div className="hidden min-w-0 text-left md:block">
                  {user.companyName ? (
                    <>
                      <p className="max-w-[200px] truncate text-xs font-medium leading-tight">{user.companyName}</p>
                      <p className="mt-0.5 text-[10px] leading-tight text-nav-muted">
                        {user.fullName} · {sessionRoleLabel(user)}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-medium leading-none">{user.fullName.split(" ")[0]}</p>
                      <p className="mt-0.5 text-[10px] text-nav-muted">{sessionRoleLabel(user)}</p>
                    </>
                  )}
                </div>
                <ChevronDown size={14} className="hidden text-nav-muted md:block" />
              </button>
              {userMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setUserMenuOpen(false)} />
                  <div className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-border bg-surface py-2 shadow-lg">
                    <div className="border-b border-border px-4 py-2">
                      <p className="text-sm font-medium text-foreground">{user.fullName}</p>
                      <p className="truncate text-xs text-muted-foreground">{user.companyName}</p>
                      {user.companyStatus && user.companyStatus !== "active" && (
                        <p className="mt-1 text-xs text-amber-700">Компания на проверке: только профиль</p>
                      )}
                    </div>
                    <Link
                      href="/account/security"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-muted-foreground transition-all hover:bg-surface-hover hover:text-foreground"
                    >
                      <ShieldCheck size={16} />
                      Безопасность и сессии
                    </Link>
                    {user.role === "carrier_owner" && (
                      <div className="border-b border-border py-1">
                        <Link
                          href="/carrier/company"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-4 py-2 text-sm text-muted-foreground transition-all hover:bg-surface-hover hover:text-foreground"
                        >
                          <Building2 size={16} />
                          Профиль компании
                        </Link>
                        <Link
                          href="/carrier/employees"
                          onClick={() => setUserMenuOpen(false)}
                          className="flex items-center gap-2 px-4 py-2 text-sm text-muted-foreground transition-all hover:bg-surface-hover hover:text-foreground"
                        >
                          <Users size={16} />
                          Сотрудники
                        </Link>
                      </div>
                    )}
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

        <main className="min-h-0 flex-1 overflow-y-auto px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>

      {user.role !== "admin" && <CallbackWidget defaultName={user.fullName} />}
    </div>
    </ToastProvider>
  );
}
