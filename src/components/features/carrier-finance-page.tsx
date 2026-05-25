"use client";

import { useEffect, useState } from "react";
import { Card, Badge, LoadingSpinner } from "@/components/ui";
import { PAYMENT_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { formatOrderRoute } from "@/lib/order-options";

export function CarrierFinancePage() {
  const [records, setRecords] = useState<Array<{
    id: string;
    revenueAmount: unknown;
    paymentStatus: string;
    trip?: {
      order: {
        orderNumber: string;
        pickupCity: string;
        dropoffCity: string;
        portCode?: string | null;
        customsRegime?: string | null;
        customsAddress?: string | null;
        orderDirection?: string | null;
      };
      assignedDriver?: { fullName: string } | null;
    };
  }> | null>(null);

  useEffect(() => {
    fetch("/api/finance").then((r) => r.json()).then((d) => setRecords(d.financeRecords || []));
  }, []);

  if (!records) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Взаиморасчёты</h1>
      <Card title="Выполненные заявки">
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[800px]">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-left">
                <th className="pb-3 pr-4">Номер заявки</th>
                <th className="pb-3 pr-4">Маршрут</th>
                <th className="pb-3 pr-4">Водитель</th>
                <th className="pb-3 pr-4">Сумма</th>
                <th className="pb-3">Статус оплаты</th>
              </tr>
            </thead>
            <tbody>
              {records.map((r) => (
                <tr key={r.id} className="border-b border-border/50">
                  <td className="py-3 pr-4 font-medium">{r.trip?.order.orderNumber || "—"}</td>
                  <td className="py-3 pr-4">{r.trip?.order ? formatOrderRoute(r.trip.order) : "—"}</td>
                  <td className="py-3 pr-4">{r.trip?.assignedDriver?.fullName || "—"}</td>
                  <td className="py-3 pr-4">{formatCurrency(Number(r.revenueAmount))}</td>
                  <td className="py-3">
                    <Badge status={r.paymentStatus} label={PAYMENT_STATUS_LABELS[r.paymentStatus] || r.paymentStatus} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!records.length && <p className="text-muted-foreground py-8 text-center">Нет завершённых заявок</p>}
        </div>
      </Card>
    </div>
  );
}
