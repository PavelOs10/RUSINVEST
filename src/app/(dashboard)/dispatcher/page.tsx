import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { StatCard } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { TripsTable } from "@/components/features/tables";
import { AlertTriangle, Truck, Package, Clock } from "lucide-react";
import Link from "next/link";

export default async function DispatcherPage() {
  await requireSession(["dispatcher", "admin"]);
  if (!(await requireSession(["dispatcher", "admin"]))) redirect("/login");

  const [activeTrips, unassigned, issues, pendingOrders, recentTrips] = await Promise.all([
    prisma.trip.count({ where: { status: { in: ["accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded"] } } }),
    prisma.trip.count({ where: { carrierCompanyId: null, order: { status: { in: ["verified", "published"] } } } }),
    prisma.trip.count({ where: { issueFlag: true } }),
    prisma.order.count({ where: { status: { in: ["new", "verified"] } } }),
    prisma.trip.findMany({
      where: { issueFlag: true },
      take: 5,
      include: {
        order: { select: { orderNumber: true, ratePrice: true } },
        carrierCompany: { select: { companyName: true } },
        assignedDriver: { select: { fullName: true } },
        assignedVehicle: {
          select: {
            truckNumber: true,
            displayName: true,
            makeModel: true,
            assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Диспетчерская</h1>
        <p className="text-muted-foreground">Оперативное управление перевозками</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Активные рейсы" value={activeTrips} icon={<Truck size={22} />} />
        <StatCard title="Без перевозчика" value={unassigned} icon={<Clock size={22} />} subtitle="Требуют назначения" />
        <StatCard title="Проблемы" value={issues} icon={<AlertTriangle size={22} />} subtitle="Рейсы с флагом" trend="down" />
        <StatCard title="Новые заявки" value={pendingOrders} icon={<Package size={22} />} />
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/dispatcher/orders?status=new" className="rounded-xl bg-brand/15 px-4 py-2 text-sm text-brand hover:bg-brand/25 transition-all">
          Проверить заявки
        </Link>
        <Link href="/dispatcher/trips?filter=unassigned" className="rounded-xl bg-surface-elevated border border-border px-4 py-2 text-sm hover:border-brand/50 transition-all">
          Неназначенные рейсы
        </Link>
        <Link href="/dispatcher/backhaul" className="rounded-xl bg-surface-elevated border border-border px-4 py-2 text-sm hover:border-brand/50 transition-all">
          Обратный груз
        </Link>
      </div>

      {recentTrips.length > 0 && (
        <TableCard tableId="dispatcher-issue-trips" title="Проблемные рейсы" defaultFontSize={12}>
          <TripsTable trips={recentTrips} basePath="/dispatcher" tableId="dispatcher-issue-trips" />
        </TableCard>
      )}
    </div>
  );
}
