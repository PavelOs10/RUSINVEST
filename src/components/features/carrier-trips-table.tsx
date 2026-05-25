"use client";

import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui";
import { TRIP_STATUS_LABELS, PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { formatOrderRoute, formatPickupDateRange } from "@/lib/order-options";

export type CarrierTripRow = {
  id: string;
  status: string;
  order: {
    orderNumber: string;
    readyDate: string | Date;
    pickupTimeWindowTo?: string | Date | null;
    pickupCity: string;
    dropoffCity: string;
    portCode?: string | null;
    customsRegime?: string | null;
    customsAddress?: string | null;
    orderDirection?: string | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: { truckNumber: string; displayName?: string | null } | null;
  dispatcher?: { fullName: string } | null;
  financeRecord?: { paymentStatus: string } | null;
  invoices: Array<{ amount: unknown; paidAmount: unknown; status: string }>;
};

export function CarrierTripsTable({ trips }: { trips: CarrierTripRow[] }) {
  const router = useRouter();

  if (!trips.length) {
    return <p className="text-muted-foreground py-8 text-center">Пока нет принятых заявок</p>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm min-w-[1000px]">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th className="pb-3 pr-3 font-medium">Статус</th>
            <th className="pb-3 pr-3 font-medium">Погрузка</th>
            <th className="pb-3 pr-3 font-medium">Организация №</th>
            <th className="pb-3 pr-3 font-medium">Водитель</th>
            <th className="pb-3 pr-3 font-medium">Транспорт</th>
            <th className="pb-3 pr-3 font-medium">Маршрут</th>
            <th className="pb-3 pr-3 font-medium">Менеджер</th>
            <th className="pb-3 pr-3 font-medium">Долг заказчика</th>
            <th className="pb-3 font-medium">Статус оплаты</th>
          </tr>
        </thead>
        <tbody>
          {trips.map((trip) => {
            const debt = trip.invoices.reduce(
              (sum, inv) => sum + Number(inv.amount) - Number(inv.paidAmount),
              0
            );
            const paymentStatus = trip.financeRecord?.paymentStatus || trip.invoices[0]?.status || "pending";

            return (
              <tr
                key={trip.id}
                className="border-b border-border/50 hover:bg-surface-hover/70 align-top cursor-pointer transition-colors"
                onClick={() => router.push(`/carrier/trips/${trip.id}`)}
              >
                <td className="py-3 pr-3">
                  <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status] || trip.status} />
                </td>
                <td className="py-3 pr-3 whitespace-nowrap">
                  {formatPickupDateRange(trip.order.readyDate, trip.order.pickupTimeWindowTo)}
                </td>
                <td className="py-3 pr-3 text-brand font-medium">{trip.order.orderNumber}</td>
                <td className="py-3 pr-3">{trip.assignedDriver?.fullName || "—"}</td>
                <td className="py-3 pr-3">{trip.assignedVehicle?.displayName || trip.assignedVehicle?.truckNumber || "—"}</td>
                <td className="py-3 pr-3">{formatOrderRoute(trip.order)}</td>
                <td className="py-3 pr-3">{trip.dispatcher?.fullName || "—"}</td>
                <td className="py-3 pr-3">{debt > 0 ? formatCurrency(debt) : "—"}</td>
                <td className="py-3">
                  <Badge status={paymentStatus} label={PAYMENT_STATUS_LABELS[paymentStatus] || paymentStatus} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
