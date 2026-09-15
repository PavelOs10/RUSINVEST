import type { ReactNode } from "react";
import Link from "next/link";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripTimeline } from "@/components/features/tables";
import { DocumentListItem } from "@/components/features/document-upload";
import { OrderMapCard } from "@/components/features/order-map-card";
import { CopyVehicleDriverButton, type CopyVehicleDriverButtonDriver } from "@/components/features/copy-vehicle-driver-button";
import { ORDER_STATUS_LABELS, TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { serializeForClient } from "@/lib/serialize";
import { estimateMarketRateAsync } from "@/lib/market-rate";
import {
  getContainerLabel,
  getCustomsLabel,
  formatOrderRoute,
  getOrderDistanceKm,
  formatRatePerKm,
  formatPickupDateRange,
  estimateTotalWeight,
  formatCargoWeightDisplay,
  getPortLabel,
  formatAdrClasses,
  getCarryModeLabel,
} from "@/lib/order-options";
import { lastKnownPosition, lastGeoPoint } from "@/lib/trip-geo";

function Param({ label, children }: { label: string; children: ReactNode }) {
  if (children === null || children === undefined || children === "" || children === "—") return null;
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground break-words">{children}</dd>
    </div>
  );
}

/**
 * Ключевые поля заявки показываем всегда — даже если значение пустое, выводим «—»,
 * чтобы карточка не выглядела полупустой и заказчик видел полный состав параметров.
 */
function ParamAlways({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === "" || children === "—";
  return (
    <div className="min-w-0">
      <dt className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground break-words">
        {empty ? <span className="text-muted-foreground">—</span> : children}
      </dd>
    </div>
  );
}

const CHANGE_FIELD_LABELS: Record<string, string> = {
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
};

export default async function ShipperOrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["shipper", "shipping_line"]);
  const { id } = await params;

  const order = await prisma.order.findUnique({
    where: { id },
    include: {
      trips: {
        include: {
          carrierCompany: { select: { companyName: true } },
          assignedDriver: {
            select: {
              fullName: true,
              birthDate: true,
              inn: true,
              snils: true,
              citizenship: true,
              drivingExperienceYears: true,
              licenseCategories: true,
              identityDocuments: true,
            },
          },
          assignedVehicle: {
            select: {
              truckNumber: true,
              displayName: true,
              makeModel: true,
              assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
            },
          },
          events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
          documents: { include: { uploadedBy: { select: { fullName: true } } } },
        },
        orderBy: { createdAt: "desc" },
      },
      assignments: { select: { status: true } },
      changeLogs: {
        orderBy: { createdAt: "desc" },
        take: 40,
        include: { user: { select: { fullName: true } } },
      },
    },
  });

  if (!order) notFound();
  if (session!.role === "shipper" && order.shipperCompanyId !== session!.companyId) notFound();
  if (session!.role === "shipper" && session!.ownOrdersOnly && order.createdByUserId !== session!.id) notFound();
  if (session!.role === "shipping_line") {
    const company = await prisma.company.findUnique({
      where: { id: session!.companyId },
      select: { shippingLineName: true },
    });
    if (company?.shippingLineName && order.shippingLine !== company.shippingLineName) notFound();
  }

  const trip = order.trips[0];
  const position = trip ? lastKnownPosition(trip.events) : null;
  const confirmedAssignment = order.assignments.some((a) => a.status === "confirmed");
  const canEditOrder =
    session!.role === "shipper" && !confirmedAssignment && !trip && !order.markedForDeletion;
  const acceptEvent = trip?.events.find((e) => e.eventType === "accepted");
  const totalWeight = order.totalWeightEstimate ?? estimateTotalWeight(order.cargoWeight, order.containerTypeDetailed);
  const weightDisplay = formatCargoWeightDisplay(order);
  const rate = Number(order.ratePrice) || 0;
  const distanceKm = getOrderDistanceKm(order) || 0;

  const market = await estimateMarketRateAsync({
    pickupCity: order.pickupCity,
    dropoffCity: order.dropoffCity,
    portCode: order.portCode,
    orderDirection: order.orderDirection,
  });

  const pickupFull = [order.pickupCity, order.pickupAddress].filter(Boolean).join(", ");
  const dropoffFull = [order.dropoffCity, order.dropoffAddress].filter(Boolean).join(", ");
  // Если погрузка и выгрузка разрешились в один и тот же адрес — не прячем пункт
  // назначения, а явно показываем город + полный адрес и предупреждаем заказчика.
  const sameLocation =
    Boolean(pickupFull) &&
    pickupFull.trim().toLowerCase() === dropoffFull.trim().toLowerCase();


  const docs = order.trips.flatMap((t) => t.documents).filter((d) => d.verificationStatus === "approved");
  const vehicleLabel = trip?.assignedVehicle
    ? [
        trip.assignedVehicle.displayName || trip.assignedVehicle.truckNumber,
        trip.assignedVehicle.assignedTrailer
          ? trip.assignedVehicle.assignedTrailer.displayName
            || trip.assignedVehicle.assignedTrailer.trailerNumber
            || trip.assignedVehicle.assignedTrailer.truckNumber
          : null,
      ].filter(Boolean).join(" / ")
    : null;

  return (
    <div className="space-y-5">
      {/* 1. Шапка */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{order.orderNumber}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{formatOrderRoute(order)}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {/* При активном рейсе показываем статус исполнения (trip), а не устаревший order.status */}
            {trip &&
            !["completed", "closed"].includes(order.status) &&
            !["assigned"].includes(trip.status) ? (
              <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
            ) : (
              <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status]} />
            )}
            {order.status === "docs_pending" && trip?.status !== "awaiting_documents" && (
              <Badge status="docs_pending" label={ORDER_STATUS_LABELS.docs_pending} />
            )}
            <span className="text-sm text-muted-foreground">
              {getContainerLabel(order.containerTypeDetailed)}
              {totalWeight
                ? ` · ${(totalWeight / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} т`
                : ""}
              {order.customsRegime ? ` · ${getCustomsLabel(order.customsRegime)}` : ""}
              {distanceKm ? ` · ${Math.round(distanceKm)} км` : ""}
            </span>
          </div>
        </div>
        <div className="text-right space-y-2">
          <p className="text-xs text-muted-foreground">Ставка</p>
          <p className="text-xl font-bold text-brand">{formatCurrency(rate)}</p>
          <p className="text-xs text-muted-foreground">{formatRatePerKm(rate, distanceKm || market?.km || 0)}</p>
          {session!.role === "shipper" && (
            <div className="flex flex-wrap justify-end gap-2">
              {canEditOrder && (
                <Link href={`/shipper/orders/new?editId=${order.id}`} className="text-sm font-medium text-brand hover:underline">
                  Редактировать
                </Link>
              )}
              <Link href={`/shipper?repeatFrom=${order.id}`} className="text-sm font-medium text-brand hover:underline">
                Повторить
              </Link>
              {trip && (
                <Link href={`/shipper/documents?tripId=${trip.id}`} className="text-sm font-medium text-brand hover:underline">
                  Документы рейса
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      {(order.financialAdmission === "awaiting_decision" || order.status === "awaiting_financial_decision") && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <p className="font-medium">Ожидает финансового решения</p>
          <p className="mt-1">
            Заявка не опубликована на площадке, пока не хватает лимита постоплаты. После одобрения будет допущена эта же заявка.
          </p>
          <Link
            href={`/shipper/credit?orderId=${order.id}`}
            className="mt-2 inline-block font-medium underline underline-offset-2"
          >
            Отправить на согласование лимита
          </Link>
        </div>
      )}

      {/* 2. Карта */}
      <OrderMapCard order={order} extraPoints={lastGeoPoint(trip?.events)} />

      {/* 3. Параметры + Исполнители */}
      <div className="grid gap-5 lg:grid-cols-2 lg:items-start">
        <Card title="Параметры на перевозку" noPadding>
          <div className="space-y-4 p-4 sm:p-5">
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
              {order.orderDirection === "import_route" && (
                <ParamAlways label="Порт погрузки">{getPortLabel(order.portCode)}</ParamAlways>
              )}
              <ParamAlways label="Погрузка">{pickupFull}</ParamAlways>
              <ParamAlways label="Выгрузка">
                {dropoffFull}
                {order.dropoffContact ? ` · ${order.dropoffContact}` : ""}
              </ParamAlways>
              {order.orderDirection === "export_backhaul" && (
                <ParamAlways label="Порт выгрузки">{getPortLabel(order.portCode)}</ParamAlways>
              )}
              {sameLocation && (
                <div className="col-span-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[11px] leading-snug text-amber-700 dark:text-amber-400">
                  Погрузка и выгрузка по одному адресу: {pickupFull}
                </div>
              )}
              <ParamAlways label="Контакт на погрузке">
                {order.pickupContact}
              </ParamAlways>
              <ParamAlways label="Контакт на выгрузке">
                {order.dropoffContact
                  ? [order.dropoffContactName, order.dropoffContact].filter(Boolean).join(" · ")
                  : order.dropoffContactName}
              </ParamAlways>
              {order.terminal && <Param label="Терминал">{order.terminal}</Param>}
              <ParamAlways label="Груз">{order.cargoName}</ParamAlways>
              <ParamAlways label="Контейнер / вес">
                {getContainerLabel(order.containerTypeDetailed)}
                {weightDisplay.cargo ? ` · ${weightDisplay.cargo}` : ""}
                {weightDisplay.tare ? ` (${weightDisplay.tare})` : ""}
              </ParamAlways>
              <ParamAlways label="Упаковка">{order.packaging}</ParamAlways>
              <ParamAlways label="Погрузка (даты)">{formatPickupDateRange(order.readyDate, order.pickupTimeWindowTo)}</ParamAlways>
              <ParamAlways label="Доставка">
                {order.deliveryDate
                  ? `${formatDate(order.deliveryDate)}${order.deliveryTime ? ` ${order.deliveryTime}` : ""}`
                  : "—"}
              </ParamAlways>
              <ParamAlways label="Линия">{order.shippingLine}</ParamAlways>
              <ParamAlways label="Таможня">{getCustomsLabel(order.customsRegime)}</ParamAlways>
              {order.adrClasses?.length ? (
                <Param label="ADR">{formatAdrClasses(order.adrClasses)}</Param>
              ) : null}
              {order.containerCarryMode && (
                <Param label="Способ 20'">{getCarryModeLabel(order.containerCarryMode)}</Param>
              )}
              {order.specialRequirements && (
                <div className="col-span-2">
                  <Param label="Особые условия">{order.specialRequirements}</Param>
                </div>
              )}
            </dl>
          </div>
        </Card>

        <Card title="Исполнители">
          {trip ? (
            <div className="space-y-4">
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Param label="Перевозчик">{trip.carrierCompany?.companyName || "—"}</Param>
                <Param label="Водитель">
                  {trip.assignedDriver?.fullName || "—"}
                </Param>
                <Param label="ТС / прицеп">{vehicleLabel || "Не назначен"}</Param>
                <Param label="ETA">{trip.etaAt ? formatDateTime(trip.etaAt) : "—"}</Param>
                <Param label="Позиция">{position?.label || "ещё не передавалась"}</Param>
                <Param label="Принята">{acceptEvent ? formatDateTime(acceptEvent.eventTime) : "—"}</Param>
                <Param label="Принял">{acceptEvent?.createdBy.fullName || "—"}</Param>
              </dl>

              {trip.assignedVehicle && trip.assignedDriver && (
                <CopyVehicleDriverButton
                  driver={serializeForClient(trip.assignedDriver) as CopyVehicleDriverButtonDriver}
                  vehicle={trip.assignedVehicle}
                  hidePhones
                />
              )}

              {trip.events.length > 0 && (
                <div className="border-t border-border/70 pt-3">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Ход рейса
                  </p>
                  <TripTimeline events={trip.events} />
                </div>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {order.financialAdmission === "awaiting_decision" || order.status === "awaiting_financial_decision"
                ? "Заявка ожидает финансового решения и пока не на площадке"
                : "Перевозчик ещё не назначен — заявка на площадке"}
            </p>
          )}
        </Card>
      </div>

      {/* 4. Документы */}
      <Card title="Документы">
        <div className="space-y-2">
          {docs.map((d) => (
            <DocumentListItem key={d.id} doc={d} hideVerification />
          ))}
          {!docs.length && (
            <p className="text-sm text-muted-foreground">Документы появятся после начала рейса</p>
          )}
          {trip && (
            <Link href={`/shipper/documents?tripId=${trip.id}`} className="inline-block text-sm text-brand hover:underline">
              Открыть комплект рейса
            </Link>
          )}
        </div>
      </Card>

      <Card title="История изменений">
        {order.changeLogs.length === 0 ? (
          <p className="text-sm text-muted-foreground">Изменений пока нет</p>
        ) : (
          <div className="space-y-3 text-sm">
            {order.changeLogs.map((log) => (
              <div key={log.id} className="rounded-xl bg-surface px-4 py-3">
                <p className="font-medium">{CHANGE_FIELD_LABELS[log.field] || log.field}</p>
                <p className="text-muted-foreground">
                  {log.oldValue || "—"} → {log.newValue || "—"}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {log.user?.fullName || "—"} · {formatDateTime(log.createdAt)}
                  {log.reason ? ` · ${log.reason}` : ""}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
