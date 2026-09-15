import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, Clock, MapPin, Package, Truck } from "lucide-react";
import { Card, StatCard } from "@/components/ui";
import { RouteMap } from "@/components/features/route-map";
import { loadDispatcherHome } from "@/lib/dispatcher-home";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { DISPATCHER_OPS_STATUSES, labelOf } from "@/lib/dispatcher-constants";
import { formatDateTime } from "@/lib/utils";
import { getYandexJsApiKey } from "@/lib/yandex";

export const dynamic = "force-dynamic";

export default async function DispatcherPage() {
  const session = await requireSession(["dispatcher", "admin"]);
  if (!session) redirect("/login");

  const data = await loadDispatcherHome();
  const apiKey = getYandexJsApiKey();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Диспетчерская</h1>
        <p className="text-muted-foreground">
          Ситуация смены: заявки без перевозчика, открытые проблемы, активные рейсы. Ожидающие финдешения в очередь не входят.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link href="/dispatcher/orders?status=new" className="block">
          <StatCard title="Новые заявки" value={data.kpis.newOrders} icon={<Package size={22} />} subtitle="Допущенные, на проверке" />
        </Link>
        <Link href="/dispatcher/orders?queue=assign" className="block">
          <StatCard
            title="Без перевозчика"
            value={data.kpis.unassignedOrders}
            icon={<Clock size={22} />}
            subtitle="Заявки без исполнителя"
          />
        </Link>
        <Link href="/dispatcher/problems" className="block">
          <StatCard title="Проблемы" value={data.kpis.openProblems} icon={<AlertTriangle size={22} />} subtitle="Открытые инциденты" />
        </Link>
        <Link href="/dispatcher/trips?filter=active" className="block">
          <StatCard title="Активные рейсы" value={data.kpis.activeTrips} icon={<Truck size={22} />} subtitle="После подтверждения" />
        </Link>
      </div>

      <div className="flex flex-wrap gap-3">
        <Link href="/dispatcher/orders?queue=assign" className="rounded-xl bg-brand/15 px-4 py-2 text-sm text-brand hover:bg-brand/25 transition-all">
          Заявки без перевозчика
        </Link>
        <Link href="/dispatcher/problems" className="rounded-xl bg-surface-elevated border border-border px-4 py-2 text-sm hover:border-brand/50 transition-all">
          Очередь проблем
        </Link>
        <Link href="/dispatcher/documents" className="rounded-xl bg-surface-elevated border border-border px-4 py-2 text-sm hover:border-brand/50 transition-all">
          Документы на проверке · {data.kpis.pendingDocs}
        </Link>
        <Link href="/dispatcher/backhaul" className="rounded-xl bg-surface-elevated border border-border px-4 py-2 text-sm hover:border-brand/50 transition-all">
          Обратный груз
        </Link>
        {data.kpis.routeProposals > 0 && (
          <Link href="/dispatcher/trips?filter=route_change" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">
            Смена маршрута · {data.kpis.routeProposals}
          </Link>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Требуют действия сейчас">
          {data.queue.length === 0 ? (
            <p className="text-sm text-muted-foreground">Очередь пуста</p>
          ) : (
            <ul className="space-y-2">
              {data.queue.map((item) => (
                <li key={item.href + item.title}>
                  <Link href={item.href} className="block rounded-xl border border-border px-3 py-2 hover:border-brand/40">
                    <p className="text-sm font-medium">{item.title}</p>
                    <p className="text-xs text-muted-foreground">{item.detail}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Карта активных рейсов">
          {data.mapPoints.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Нет подтверждённой геопозиции. Устаревший сигнал не показывается как точная текущая точка.
            </p>
          ) : (
            <div className="space-y-3">
              <RouteMap
                apiKey={apiKey || undefined}
                points={data.mapPoints.map((p) => ({
                  coords: p!.coords,
                  label: p!.label,
                  kind: "point" as const,
                }))}
                height={280}
              />
              <ul className="space-y-1 text-xs text-muted-foreground">
                {data.mapPoints.slice(0, 6).map((p) => (
                  <li key={p!.tripId}>
                    <MapPin size={12} className="inline" /> {p!.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Рейсы сегодня">
          {data.todayTrips.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет рейсов с планом на сегодня</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.todayTrips.map((trip) => (
                <li key={trip.id}>
                  <Link href={`/dispatcher/trips/${trip.id}`} className="hover:text-brand">
                    {trip.order.orderNumber} · {trip.startCity} → {trip.endCity}
                    <span className="block text-xs text-muted-foreground">
                      {TRIP_STATUS_LABELS[trip.status] || trip.status}
                      {trip.carrierCompany?.companyName ? ` · ${trip.carrierCompany.companyName}` : ""}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Ближайшие события">
          {data.upcomingTrips.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет ближайших ETA / планов прибытия</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.upcomingTrips.map((trip) => (
                <li key={trip.id}>
                  <Link href={`/dispatcher/trips/${trip.id}`} className="hover:text-brand">
                    {trip.order.orderNumber} · ETA {formatDateTime(trip.etaAt || trip.plannedArrivalAt)}
                    <span className="block text-xs text-muted-foreground">
                      {trip.position ? trip.position.label : "Позиция неизвестна"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Обратные загрузки">
          {data.backhauls.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет открытых предложений</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.backhauls.map((row) => (
                <li key={row.id}>
                  <Link href={`/dispatcher/trips/${row.baseTrip.id}`} className="hover:text-brand">
                    {row.baseTrip.order.orderNumber} → {row.candidateOrder.orderNumber}
                    <span className="block text-xs text-muted-foreground">
                      {row.candidateOrder.pickupCity} → {row.candidateOrder.dropoffCity}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Нагрузка смены">
          {data.team.length === 0 ? (
            <p className="text-sm text-muted-foreground">Нет сотрудников на смене</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {data.team.map((u) => (
                <li key={u.id} className="flex justify-between gap-3">
                  <span>
                    {u.fullName}
                    <span className="block text-xs text-muted-foreground">
                      {labelOf(DISPATCHER_OPS_STATUSES, u.opsStatus)} {u.opsZone ? `· ${u.opsZone}` : ""}
                    </span>
                  </span>
                  <span className="text-muted-foreground">{u.load}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/dispatcher/users" className="mt-3 inline-block text-sm text-brand hover:underline">
            Команда и передача работы
          </Link>
        </Card>
      </div>
    </div>
  );
}
