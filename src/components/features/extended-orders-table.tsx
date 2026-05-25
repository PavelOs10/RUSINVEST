"use client";

import { useRouter } from "next/navigation";
import { Badge, Button } from "@/components/ui";
import { ORDER_STATUS_LABELS, ORDER_STATUS_DESCRIPTIONS } from "@/lib/constants";
import {
  getContainerLabel,
  getVatLabel,
  estimateTotalWeight,
  formatRatePerKm,
  adjustRateForVat,
  getOrderDistanceKm,
  formatOrderRoute,
  getCustomsLabel,
  formatPickupDateRange,
  formatAdrClasses,
  TRANSPORT_TYPE_LABEL,
} from "@/lib/order-options";
import { formatCurrency, formatDate } from "@/lib/utils";
import { AcceptOrderButton } from "@/components/features/accept-order-button";

export type OrderRow = {
  id: string;
  orderNumber: string;
  pickupCity: string;
  dropoffCity: string;
  pickupPointName?: string | null;
  dropoffPointName?: string | null;
  portCode?: string | null;
  containerType: string;
  containerTypeDetailed?: string | null;
  cargoWeight?: number | null;
  totalWeightEstimate?: number | null;
  customsRegime?: string | null;
  customsAddress?: string | null;
  orderDirection?: string | null;
  shippingLine?: string | null;
  ratePrice: unknown;
  vatMode?: string | null;
  readyDate: Date | string;
  pickupTimeWindowTo?: Date | string | null;
  deliveryDate?: Date | string | null;
  status: string;
  distanceKm?: number | null;
  isDangerousCargo?: boolean;
  adrClasses?: number[];
  shipperCompany?: { companyName: string };
  trips?: Array<{ loadedMiles?: number | null; carrierCompanyId?: string | null }>;
};

export function ExtendedOrdersTable({
  orders,
  basePath,
  showShipper = false,
  hideStatus = false,
  showCarrierActions = false,
  viewerVatMode,
}: {
  orders: OrderRow[];
  basePath: string;
  showShipper?: boolean;
  hideStatus?: boolean;
  showCarrierActions?: boolean;
  viewerVatMode?: string | null;
}) {
  const router = useRouter();

  if (!orders.length) {
    return <p className="text-sm text-muted-foreground py-8 text-center">Заявок не найдено</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[1200px]">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="pb-3 pr-3 font-medium whitespace-nowrap">№ / Пробег</th>
            <th className="pb-3 pr-3 font-medium">Тип ТС</th>
            <th className="pb-3 pr-3 font-medium">Маршрут</th>
            <th className="pb-3 pr-3 font-medium">Тип контейнера</th>
            <th className="pb-3 pr-3 font-medium">Вес груза + контейнера</th>
            <th className="pb-3 pr-3 font-medium">Таможня</th>
            <th className="pb-3 pr-3 font-medium">Погрузка</th>
            <th className="pb-3 pr-3 font-medium">Выгрузка</th>
            <th className="pb-3 pr-3 font-medium">Линия</th>
            <th className="pb-3 pr-3 font-medium">Ставка</th>
            <th className="pb-3 pr-3 font-medium">Р / КЛ</th>
            {showShipper && <th className="pb-3 pr-3 font-medium">Заказчик</th>}
            {!hideStatus && <th className="pb-3 font-medium">{showCarrierActions ? "Действие" : "Статус"}</th>}
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => {
            const km = getOrderDistanceKm(order);
            const rate = Number(order.ratePrice);
            const displayRate = viewerVatMode
              ? adjustRateForVat(rate, order.vatMode, viewerVatMode)
              : rate;
            const totalWeight = order.totalWeightEstimate ?? estimateTotalWeight(order.cargoWeight, order.containerTypeDetailed);
            const statusHint = ORDER_STATUS_DESCRIPTIONS[order.status];
            const adrLabel = order.isDangerousCargo ? formatAdrClasses(order.adrClasses) : "—";

            return (
              <tr
                key={order.id}
                className="border-b border-border/50 hover:bg-surface-hover/70 align-top cursor-pointer transition-colors"
                onClick={() => router.push(`${basePath}/orders/${order.id}`)}
              >
                <td className="py-3 pr-3">
                  <span className="text-brand font-medium block">{order.orderNumber}</span>
                  <span className="text-xs text-muted-foreground">{km ? `${km} км` : "—"}</span>
                </td>
                <td className="py-3 pr-3 text-xs whitespace-nowrap">{TRANSPORT_TYPE_LABEL}</td>
                <td className="py-3 pr-3 max-w-[220px]">
                  <div>{formatOrderRoute(order)}</div>
                </td>
                <td className="py-3 pr-3 text-xs max-w-[140px]">
                  {getContainerLabel(order.containerTypeDetailed) || order.containerType.replace("ft", "") + " ft"}
                </td>
                <td className="py-3 pr-3 text-xs whitespace-nowrap">
                  {totalWeight ? `${totalWeight.toLocaleString("ru-RU")} кг` : "—"}
                  {order.cargoWeight && (
                    <div className="text-muted-foreground">груз {order.cargoWeight.toLocaleString("ru-RU")} кг</div>
                  )}
                </td>
                <td className="py-3 pr-3">{getCustomsLabel(order.customsRegime)}</td>
                <td className="py-3 pr-3 whitespace-nowrap">
                  {formatPickupDateRange(order.readyDate, order.pickupTimeWindowTo)}
                </td>
                <td className="py-3 pr-3 whitespace-nowrap">{order.deliveryDate ? formatDate(order.deliveryDate) : "—"}</td>
                <td className="py-3 pr-3">{order.shippingLine || "—"}</td>
                <td className="py-3 pr-3 whitespace-nowrap">
                  <div>{formatCurrency(displayRate)}</div>
                  <div className="text-xs text-muted-foreground">{getVatLabel(order.vatMode)}</div>
                </td>
                <td className="py-3 pr-3 text-xs">
                  <div>{formatRatePerKm(displayRate, km)}</div>
                  <div className="text-muted-foreground">{adrLabel}</div>
                </td>
                {showShipper && <td className="py-3 pr-3">{order.shipperCompany?.companyName || "—"}</td>}
                {!hideStatus && (
                  <td className="py-3" title={statusHint} onClick={(e) => e.stopPropagation()}>
                    {showCarrierActions ? (
                      <AcceptOrderButton orderId={order.id} compact label="Взять в работу" />
                    ) : (
                      <Badge status={order.status} label={ORDER_STATUS_LABELS[order.status] || order.status} />
                    )}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
