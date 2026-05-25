import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge, Button } from "@/components/ui";
import { ORDER_STATUS_LABELS, ORDER_STATUS_DESCRIPTIONS } from "@/lib/constants";
import {
  getContainerLabel,
  getCustomsLabel,
  formatOrderRoute,
  getOrderDistanceKm,
  formatRatePerKm,
} from "@/lib/order-options";
import { formatCurrency, formatDate } from "@/lib/utils";
import Link from "next/link";
import { AcceptOrderButton } from "@/components/features/accept-order-button";

export default async function CarrierOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner"]);
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      shipperCompany: { select: { companyName: true } },
      trips: {
        include: {
          carrierCompany: { select: { companyName: true } },
        },
      },
    },
  });

  if (!order) notFound();

  const ownsTrip = order.trips.some((t) => t.carrierCompanyId === session!.companyId);
  const onMarketplace = ["published", "verified"].includes(order.status) && !order.trips.some((t) => t.carrierCompanyId);
  if (!ownsTrip && !onMarketplace) notFound();

  const existingTrip = order.trips.find((t) => t.carrierCompanyId === session!.companyId);

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">{order.orderNumber}</h1>
          <p className="text-muted-foreground">{formatOrderRoute(order)}</p>
          <p className="text-sm text-muted-foreground mt-1">Заказчик: {order.shipperCompany.companyName}</p>
        </div>
        <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Параметры на перевозку">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted-foreground">Контейнер</dt><dd>{getContainerLabel(order.containerTypeDetailed)}</dd></div>
            <div><dt className="text-muted-foreground">Вес груза</dt><dd>{order.cargoWeight ? `${order.cargoWeight} кг` : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Таможня</dt><dd>{getCustomsLabel(order.customsRegime)}</dd></div>
            <div><dt className="text-muted-foreground">Линия</dt><dd>{order.shippingLine || "—"}</dd></div>
            <div><dt className="text-muted-foreground">Пробег</dt><dd>{getOrderDistanceKm(order) ? `${getOrderDistanceKm(order)} км` : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Ставка перевозчику</dt><dd className="text-brand font-semibold">{formatCurrency(Number(order.ratePrice))}</dd></div>
            <div><dt className="text-muted-foreground">₽/км</dt><dd>{formatRatePerKm(Number(order.ratePrice), getOrderDistanceKm(order))}</dd></div>
            <div><dt className="text-muted-foreground">Погрузка</dt><dd>{formatDate(order.readyDate)} — {order.pickupAddress}</dd></div>
            <div><dt className="text-muted-foreground">Выгрузка</dt><dd>{order.dropoffCity}, {order.dropoffAddress}</dd></div>
            {order.dropoffContact && <div><dt className="text-muted-foreground">Контакт на выгрузке</dt><dd>{order.dropoffContact}</dd></div>}
          </dl>
        </Card>

        <Card title="Действия">
          {existingTrip ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Вы уже работаете с этой заявкой</p>
              <Link href={`/carrier/trips/${existingTrip.id}`}>
                <Button>Перейти к рейсу</Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Примите перевозку и укажите водителя, автомобиль и прицеп</p>
              <AcceptOrderButton orderId={order.id} label="Принять перевозку" />
              <Link href="/carrier">
                <Button variant="secondary">Назад к поиску</Button>
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
