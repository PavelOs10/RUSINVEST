import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge, Button } from "@/components/ui";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import {
  getContainerLabel,
  getCustomsLabel,
  formatOrderRoute,
  getOrderDistanceKm,
  formatRatePerKm,
  sanitizeOrderForCarrier,
  CARRIER_HIDDEN_FIELD,
} from "@/lib/order-options";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import { AcceptOrderButton } from "@/components/features/accept-order-button";
import { OrderMapCard } from "@/components/features/order-map-card";
import { TripFinanceCard } from "@/components/features/trip-finance-card";
import { tripFinanceBreakdown, estimateOrderAcceptCosts } from "@/lib/services";
import { PackageX } from "lucide-react";

export default async function CarrierOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner"]);
  const { id } = await params;

  const orderRaw = await prisma.order.findUnique({
    where: { id },
    include: {
      shipperCompany: { select: { companyName: true } },
      trips: {
        include: {
          carrierCompany: { select: { companyName: true } },
          financeRecord: true,
        },
      },
    },
  });

  if (!orderRaw) notFound();

  const ownsTrip = orderRaw.trips.some((t) => t.carrierCompanyId === session!.companyId);
  const onMarketplace =
    ["published", "verified"].includes(orderRaw.status) &&
    !orderRaw.trips.some((t) => t.carrierCompanyId);
  if (!ownsTrip && !onMarketplace) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Card className="max-w-md text-center">
          <div className="flex flex-col items-center px-2 py-6">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
              <PackageX size={26} />
            </span>
            <h1 className="mt-6 text-xl font-bold tracking-tight text-foreground">
              Заявка уже недоступна
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
              Эту перевозку уже принял другой перевозчик или заказчик снял её с площадки. Посмотрите
              другие доступные заявки на площадке.
            </p>
            <div className="mt-6">
              <Link href="/carrier">
                <Button>Вернуться к поиску заявок</Button>
              </Link>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  const order = sanitizeOrderForCarrier(orderRaw, { accepted: ownsTrip });
  const existingTrip = orderRaw.trips.find((t) => t.carrierCompanyId === session!.companyId);
  const distanceKm = getOrderDistanceKm(order);
  const finance = existingTrip
    ? await tripFinanceBreakdown({ ...existingTrip, order: orderRaw })
    : await estimateOrderAcceptCosts(orderRaw);

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] flex-col overflow-hidden px-4 py-3 lg:-mx-8 lg:-my-8 lg:px-8 lg:py-4">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-bold lg:text-2xl">{order.orderNumber}</h1>
          <p className="truncate text-sm text-muted-foreground">{formatOrderRoute(order)}</p>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            Заказчик: {order.shipperCompany.companyName}
          </p>
        </div>
        <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>

      {!ownsTrip && (
        <div className="mt-2 shrink-0 rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs text-foreground">
          Точный адрес, контакт на выгрузке и реквизиты заказчика откроются сразу после принятия
          перевозки.
        </div>
      )}

      <div className="mt-3 grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-0.5">
          <Card title="Параметры на перевозку" className="shrink-0">
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Контейнер</dt>
                <dd>{getContainerLabel(order.containerTypeDetailed)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Вес груза</dt>
                <dd>
                  {order.cargoWeight
                    ? `${(order.cargoWeight / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} т`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Таможня</dt>
                <dd>{getCustomsLabel(order.customsRegime)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Линия</dt>
                <dd>{order.shippingLine || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Пробег</dt>
                <dd className="font-semibold">{distanceKm ? `${distanceKm} км` : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">₽/км</dt>
                <dd className="font-semibold">
                  {formatRatePerKm(Number(order.ratePrice), distanceKm)}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Ставка перевозчику</dt>
                <dd className="font-semibold text-brand">{formatCurrency(Number(order.ratePrice))}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Погрузка</dt>
                <dd className="text-sm">
                  {formatDate(order.readyDate)} —{" "}
                  {order.pickupAddress || `${order.pickupCity} (${CARRIER_HIDDEN_FIELD})`}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-xs text-muted-foreground">Выгрузка</dt>
                <dd className="text-sm">
                  {order.dropoffCity}
                  {order.dropoffAddress ? `, ${order.dropoffAddress}` : ` (${CARRIER_HIDDEN_FIELD})`}
                </dd>
              </div>
              {order.dropoffContact && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Контакт на выгрузке</dt>
                  <dd>{order.dropoffContact}</dd>
                </div>
              )}
              {order.specialRequirements && (
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Особые условия</dt>
                  <dd>{order.specialRequirements}</dd>
                </div>
              )}
            </dl>
          </Card>

          <TripFinanceCard
            data={finance}
            compact
            showRoadSplit
            title="Примерные расходы"
          />
        </div>

        <div className="hidden min-h-0 lg:block">
          <OrderMapCard order={{ ...order, distanceKm }} className="h-full" mapHeight={420} />
        </div>
      </div>

      <div className="mt-3 flex shrink-0 flex-wrap items-center gap-3 border-t border-border pt-3">
        {existingTrip ? (
          <>
            <p className="mr-auto text-sm text-muted-foreground">Вы уже работаете с этой заявкой</p>
            <Link href={`/carrier/trips/${existingTrip.id}`}>
              <Button>Перейти к рейсу</Button>
            </Link>
          </>
        ) : (
          <>
            <Link href="/carrier" className="order-2 sm:order-1">
              <Button variant="secondary">Назад к поиску</Button>
            </Link>
            <div className="order-1 sm:order-2">
              <AcceptOrderButton orderId={order.id} orderNumber={order.orderNumber} label="Взять заявку" />
            </div>
          </>
        )}
      </div>

      <div className="mt-3 lg:hidden">
        <OrderMapCard order={{ ...order, distanceKm }} />
      </div>
    </div>
  );
}
