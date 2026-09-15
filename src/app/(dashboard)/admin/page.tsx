import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/ui";
import {
  Building2,
  Users,
  Package,
  Truck,
  ShieldCheck,
  CreditCard,
  LayoutList,
  Wallet,
  Scale,
  LifeBuoy,
  Plug,
  Target,
} from "lucide-react";
import Link from "next/link";
import { listPlatformIntegrations } from "@/lib/platform-integrations";

export default async function AdminPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");

  const [
    companies,
    users,
    orders,
    trips,
    pendingRegistrations,
    pendingFinancingApps,
    leasingOffers,
    pendingTripMoney,
    pendingCredit,
    openSupport,
    restricted,
    emergency,
    profileFill,
    prospects,
    integrations,
  ] = await Promise.all([
    prisma.company.count(),
    prisma.user.count(),
    prisma.order.count(),
    prisma.trip.count(),
    prisma.company.count({ where: { status: "pending_approval", selfRegistered: true } }),
    prisma.financingApplication.count({ where: { status: { in: ["active", "in_review", "needs_data"] } } }),
    prisma.leasingOffer.count({ where: { isActive: true } }),
    prisma.tripMoneyRequest.count({ where: { status: { in: ["pending_review", "needs_data", "to_pay"] } } }),
    prisma.limitChangeRequest.count({ where: { status: "pending" } }),
    prisma.callbackRequest.count({ where: { status: { in: ["new", "in_progress"] } } }),
    prisma.company.count({ where: { accessState: "restricted_new_ops" } }),
    prisma.company.count({ where: { accessState: "emergency_blocked" } }),
    prisma.company.count({ where: { profileFillAllowed: true, status: "pending_approval" } }),
    prisma.prospectCustomer.count({ where: { funnelStage: { not: "archived" } } }),
    listPlatformIntegrations(),
  ]);

  const integrationDown = integrations.filter((row) => row.configured && row.lastStatus === "error").length;
  const actions = [
    { href: "/admin/registrations", count: pendingRegistrations, label: "регистрац", color: "amber" },
    { href: "/admin/shipper-terms", count: pendingCredit, label: "услов. заказчиков", color: "amber" },
    { href: "/admin/trip-money", count: pendingTripMoney, label: "деньги на рейс", color: "emerald" },
    { href: "/admin/financing-applications", count: pendingFinancingApps, label: "финансирование", color: "blue" },
    { href: "/admin/support", count: openSupport, label: "поддержка", color: "sky" },
  ].filter((item) => item.count > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Панель администратора</h1>
        <p className="text-muted-foreground">
          Очередь действий, состояние платформы и раздельные полномочия: просмотр ≠ решение ≠ финансы.
        </p>
      </div>

      {actions.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Очередь действий</h2>
          {actions.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900 hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
            >
              <span className="font-medium">
                {item.count} · {item.label}
              </span>
              <span className="ml-auto underline underline-offset-2">Открыть →</span>
            </Link>
          ))}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Компании" value={companies} icon={<Building2 size={22} />} />
        <StatCard title="Пользователи" value={users} icon={<Users size={22} />} />
        <StatCard title="Заявки" value={orders} icon={<Package size={22} />} />
        <StatCard title="Рейсы" value={trips} icon={<Truck size={22} />} />
        <StatCard title="Ограничены" value={restricted} icon={<ShieldCheck size={22} />} />
        <StatCard title="Экстренный блок" value={emergency} icon={<ShieldCheck size={22} />} />
        <StatCard title="Профиль без допуска" value={profileFill} icon={<Users size={22} />} />
        <StatCard title="Лизинг. предложений" value={leasingOffers} icon={<LayoutList size={22} />} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: "/admin/registrations", title: "Заявки на регистрацию", desc: "Проверка ИНН, запрос данных, одобрение" },
          { href: "/admin/companies", title: "Компании", desc: "Проверка и состояние аккаунта раздельно" },
          { href: "/admin/shipper-terms", title: "Условия заказчиков", desc: "Лимит, отсрочка, исключения" },
          { href: "/admin/users", title: "Пользователи", desc: "Сессии, 2FA, блокировка — права безопасности" },
          { href: "/admin/prospects", title: "Потенциальные заказчики", desc: "Агрегация по ИНН без утечки перевозчикам" },
          { href: "/admin/support", title: "Техподдержка", desc: "Категории, назначение, закрытие с результатом" },
          { href: "/admin/financing-applications", title: "Оборотные средства", desc: "Частичное одобрение и погашения" },
          { href: "/admin/trip-money", title: "Деньги на рейс", desc: "Целевая оплата поставщику, след до заявки" },
          { href: "/admin/leasing-offers", title: "РУСИНВЕСТ Флот", desc: "Ручной каталог работает без внешнего API" },
          { href: "/admin/analytics", title: "Аналитика", desc: "KPI с переходом к спискам" },
          { href: "/admin/integrations", title: "Интеграции", desc: `Реестр и журнал${integrationDown ? ` · ошибок: ${integrationDown}` : ""}` },
          { href: "/admin/automations", title: "Автоматизации и приёмка", desc: "Связи потоков и сквозная приёмка раздела V" },
          { href: "/admin/audit", title: "Журнал действий", desc: "Неизменяемый аудит" },
          { href: "/admin/carrier-own-orders", title: "Заявки вне платформы", desc: "Собственные журналы перевозчиков" },
        ].map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="rounded-2xl border border-border bg-surface-elevated p-6 hover:border-brand/50 transition-all"
          >
            <h3 className="font-semibold text-lg">{item.title}</h3>
            <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
          </Link>
        ))}
      </div>

      <p className="text-xs text-muted-foreground">
        <Target size={12} className="inline" /> Потенциальных карточек: {prospects}
        {" · "}
        <LifeBuoy size={12} className="inline" /> Открытых обращений: {openSupport}
        {" · "}
        <Plug size={12} className="inline" /> Интеграций в реестре: {integrations.length}
        {" · "}
        <Wallet size={12} className="inline" /> / <CreditCard size={12} className="inline" /> /{" "}
        <Scale size={12} className="inline" /> финансовые очереди выше
      </p>
    </div>
  );
}
