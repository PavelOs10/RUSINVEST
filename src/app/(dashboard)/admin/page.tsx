import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/ui";
import { Building2, Users, Package, Truck } from "lucide-react";
import Link from "next/link";

export default async function AdminPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");

  const [companies, users, orders, trips] = await Promise.all([
    prisma.company.count(),
    prisma.user.count(),
    prisma.order.count(),
    prisma.trip.count(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Панель администратора</h1>
        <p className="text-muted-foreground">Просмотр компаний, пользователей и аналитики платформы</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Компании" value={companies} icon={<Building2 size={22} />} />
        <StatCard title="Пользователи" value={users} icon={<Users size={22} />} />
        <StatCard title="Заявки" value={orders} icon={<Package size={22} />} />
        <StatCard title="Рейсы" value={trips} icon={<Truck size={22} />} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { href: "/admin/companies", title: "Компании", desc: "Список организаций на платформе" },
          { href: "/admin/users", title: "Пользователи", desc: "Создание, поиск и управление учётными записями" },
          { href: "/admin/carrier-own-orders", title: "Заявки вне платформы", desc: "Собственные журналы перевозчиков" },
          { href: "/admin/analytics", title: "Аналитика", desc: "KPI и отчёты" },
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
    </div>
  );
}
