import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { OrderDetailActions } from "@/components/features/order-actions";
import { TripTimeline } from "@/components/features/tables";
import { OrderMapCard } from "@/components/features/order-map-card";
import {
  ORDER_STATUS_LABELS,
  TRIP_STATUS_LABELS,
  CONTAINER_TYPE_LABELS,
  PICKUP_TYPE_LABELS,
  DOCUMENT_TYPE_LABELS,
  VERIFICATION_STATUS_LABELS,
} from "@/lib/constants";
import {
  ORDER_DISPATCH_PRIORITY_LABELS,
  ORDER_INTAKE_CHANNEL_LABELS,
  assignmentMethodLabel,
} from "@/lib/order-intake";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { serializeForClient, toOrderActionProps } from "@/lib/serialize";
import { listEligibleCarriersForOrder } from "@/lib/carrier-matching";
import Link from "next/link";

const FIELD_LABELS: Record<string, string> = {
  status: "Статус",
  ratePrice: "Ставка",
  pickupCity: "Город погрузки",
  pickupAddress: "Адрес погрузки",
  dropoffCity: "Город выгрузки",
  dropoffAddress: "Адрес выгрузки",
  readyDate: "Дата готовности",
  deliveryDate: "Дата доставки",
  containerType: "Тип контейнера",
  containerTypeDetailed: "Контейнер",
  containerNumbers: "Номера контейнеров",
  dispatchPriority: "Приоритет",
  specialRequirements: "Особые условия",
  isPublic: "Публикация в открытой ленте",
  publicExpiresAt: "Срок публичной заявки",
  publicWeightVisible: "Видимость веса",
  publicPayoutVisible: "Видимость выплаты",
  carrierPayout: "Выплата перевозчику",
  cancelledAt: "Время отмены",
  cancelledByRole: "Роль инициатора отмены",
  cancelReason: "Причина отмены",
};

export default async function DispatcherOrderDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSession(["dispatcher", "admin"]);
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      shipperCompany: true,
      createdBy: { select: { fullName: true } },
      assignments: {
        include: {
          proposedBy: { select: { fullName: true } },
          confirmedBy: { select: { fullName: true } },
          carrierCompany: { select: { companyName: true } },
        },
        orderBy: { createdAt: "desc" },
      },
      changeLogs: {
        include: { user: { select: { fullName: true } } },
        orderBy: { createdAt: "desc" },
        take: 50,
      },
      trips: {
        include: {
          carrierCompany: true,
          assignedDriver: true,
          assignedVehicle: true,
          events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
          documents: true,
        },
      },
    },
  });

  if (!order) notFound();

  const [carriers, actionLogs] = await Promise.all([
    listEligibleCarriersForOrder(order),
    prisma.platformActionLog.findMany({
      where: { entityType: "order", entityId: id },
      include: { user: { select: { fullName: true } } },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  ]);

  const docs = await prisma.document.findMany({
    where: { OR: [{ entityType: "order", entityId: id }, { tripId: { in: order.trips.map((t) => t.id) } }] },
  });

  const executionTrips = order.trips.filter((t) => t.carrierCompanyId);
  const intakeLabel =
    ORDER_INTAKE_CHANNEL_LABELS[order.intakeChannel] || order.intakeChannel;
  const priorityLabel =
    ORDER_DISPATCH_PRIORITY_LABELS[order.dispatchPriority as keyof typeof ORDER_DISPATCH_PRIORITY_LABELS] ||
    order.dispatchPriority;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{order.orderNumber}</h1>
          <p className="text-muted-foreground">{order.shipperCompany.companyName}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {intakeLabel} · приоритет: {priorityLabel}
            {order.createdBy?.fullName ? ` · создал ${order.createdBy.fullName}` : ""}
          </p>
        </div>
        <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
      </div>

      <OrderDetailActions
        order={serializeForClient(toOrderActionProps(order))}
        carriers={carriers}
        role="dispatcher"
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Маршрут">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-muted-foreground">Погрузка</dt><dd className="font-medium">{order.pickupCity}, {order.pickupAddress}</dd></div>
            <div><dt className="text-muted-foreground">Выгрузка</dt><dd className="font-medium">{order.dropoffCity}, {order.dropoffAddress}</dd></div>
            <div><dt className="text-muted-foreground">Контейнер</dt><dd>{CONTAINER_TYPE_LABELS[order.containerType]} × {order.containerCount}</dd></div>
            <div><dt className="text-muted-foreground">Тип подачи</dt><dd>{PICKUP_TYPE_LABELS[order.pickupType]}</dd></div>
            <div><dt className="text-muted-foreground">Дата готовности</dt><dd>{formatDate(order.readyDate)}</dd></div>
            <div><dt className="text-muted-foreground">Ставка</dt><dd className="text-brand font-semibold">{formatCurrency(Number(order.ratePrice))}</dd></div>
            {order.specialRequirements && (
              <div><dt className="text-muted-foreground">Особые условия</dt><dd>{order.specialRequirements}</dd></div>
            )}
          </dl>
        </Card>

        <Card title="Рейсы">
          {executionTrips.length === 0 ? (
            <p className="text-sm text-muted-foreground">Рейс появится после подтверждённого назначения</p>
          ) : (
            executionTrips.map((trip) => (
              <div key={trip.id} className="mb-4 pb-4 border-b border-border last:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium">{trip.startCity} → {trip.endCity}</p>
                  <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
                </div>
                <p className="text-sm text-muted-foreground">{trip.carrierCompany?.companyName || "Не назначен"}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Этап исполнения рейса. Заявка остаётся заявкой до подтверждённого назначения.
                </p>
                <Link href={`/dispatcher/trips/${trip.id}`} className="mt-2 inline-block text-sm text-brand hover:underline">
                  Карточка рейса
                </Link>
                {trip.events.length > 0 && <div className="mt-3"><TripTimeline events={trip.events} /></div>}
              </div>
            ))
          )}
        </Card>
      </div>

      <OrderMapCard order={order} />

      <Card title="Назначения">
        {order.assignments.length === 0 ? (
          <p className="text-sm text-muted-foreground">Назначений ещё нет</p>
        ) : (
          <div className="space-y-3 text-sm">
            {order.assignments.map((a) => (
              <div key={a.id} className="rounded-xl bg-surface px-4 py-3">
                <p className="font-medium">{a.carrierCompany.companyName}</p>
                <p className="text-muted-foreground">
                  {a.status === "proposed"
                    ? "Предложено, рейс не создан"
                    : a.status === "confirmed"
                      ? `Подтверждено · ${assignmentMethodLabel(a.confirmationMethod)}`
                      : a.status === "rejected"
                        ? `Отклонено${a.rejectReason ? `: ${a.rejectReason}` : ""}`
                        : "Снято"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {a.proposedBy?.fullName || "—"} · {formatDateTime(a.proposedAt)}
                  {a.confirmedAt ? ` · подтвердил ${a.confirmedBy?.fullName || "—"} ${formatDateTime(a.confirmedAt)}` : ""}
                </p>
                {a.confirmationBasis && (
                  <p className="text-xs text-muted-foreground mt-1">Основание: {a.confirmationBasis}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="История критических изменений">
        {order.changeLogs.length === 0 && actionLogs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Изменений пока нет</p>
        ) : (
          <div className="space-y-3 text-sm">
            {order.changeLogs.map((log) => (
              <div key={log.id} className="rounded-xl bg-surface px-4 py-3">
                <p className="font-medium">{FIELD_LABELS[log.field] || log.field}</p>
                <p className="text-muted-foreground">
                  {log.oldValue || "—"} → {log.newValue || "—"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {log.user?.fullName || "—"} · {formatDateTime(log.createdAt)}
                  {log.reason ? ` · ${log.reason}` : ""}
                </p>
              </div>
            ))}
            {actionLogs.map((log) => (
              <div key={log.id} className="rounded-xl bg-surface px-4 py-3">
                <p className="font-medium">{log.summary}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {log.user?.fullName || "—"} · {formatDateTime(log.createdAt)}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card title="Документы">
        {docs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Документов нет</p>
        ) : (
          <div className="space-y-2">
            {docs.map((d) => (
              <div key={d.id} className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm">
                <div>
                  <p className="font-medium">{DOCUMENT_TYPE_LABELS[d.documentType]}</p>
                  <p className="text-muted-foreground">{d.fileName}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Badge status={d.verificationStatus} label={VERIFICATION_STATUS_LABELS[d.verificationStatus]} />
                  <a href={`/api/documents/${d.id}`} className="text-brand hover:underline">Скачать</a>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
