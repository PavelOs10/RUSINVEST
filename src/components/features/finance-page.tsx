"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Card, Badge, LoadingSpinner, Input, Button } from "@/components/ui";
import { INVOICE_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/utils";

export function FinancePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [data, setData] = useState<{
    invoices: Array<{
      id: string;
      invoiceNumber: string;
      updNumber?: string | null;
      amount: unknown;
      paidAmount: unknown;
      status: string;
      dueDate: string;
      edoDeadline?: string | null;
      trip?: { order: { orderNumber: string; pickupCity: string; dropoffCity: string } };
    }>;
    summary: { totalDebt: number; totalPaid: number };
  } | null>(null);
  const [search, setSearch] = useState(searchParams.get("q") || "");

  useEffect(() => {
    fetch("/api/finance").then((r) => r.json()).then(setData);
  }, []);

  const invoices = useMemo(() => {
    if (!data?.invoices) return [];
    const q = search.trim().toLowerCase();
    if (!q) return data.invoices;
    return data.invoices.filter((inv) =>
      [inv.invoiceNumber, inv.updNumber, inv.trip?.order.orderNumber, inv.trip?.order.pickupCity, inv.trip?.order.dropoffCity]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [data, search]);

  async function markPaid(id: string) {
    await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "mark_paid" }),
    });
    const res = await fetch("/api/finance");
    setData(await res.json());
  }

  async function unmarkPaid(id: string) {
    await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "unmark_paid" }),
    });
    const res = await fetch("/api/finance");
    setData(await res.json());
  }

  if (!data) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Взаиморасчёты</h1>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-muted-foreground">Задолженность</p>
          <p className="text-2xl font-bold text-red-400">{formatCurrency(data.summary.totalDebt)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Оплачено</p>
          <p className="text-2xl font-bold text-emerald-400">{formatCurrency(data.summary.totalPaid)}</p>
        </Card>
      </div>

      <Card title="Счета и документы">
        <div className="mb-4 flex gap-3">
          <Input
            placeholder="Поиск по № счёта, УПД, рейсу, маршруту..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />
          <Button variant="secondary" onClick={() => { setSearch(""); router.push("/shipper/finance"); }}>
            Сбросить
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[900px]">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-left">
                <th className="pb-3 pr-4">№ счёта / УПД</th>
                <th className="pb-3 pr-4">Рейс и маршрут</th>
                <th className="pb-3 pr-4">Сумма</th>
                <th className="pb-3 pr-4">Срок в ЭДО</th>
                <th className="pb-3 pr-4">Статус оплаты</th>
                <th className="pb-3">Действие</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => (
                <tr key={inv.id} className="border-b border-border/50">
                  <td className="py-3 pr-4">
                    <div className="font-medium">{inv.invoiceNumber}</div>
                    {inv.updNumber && <div className="text-xs text-muted-foreground">УПД: {inv.updNumber}</div>}
                  </td>
                  <td className="py-3 pr-4">
                    <div>{inv.trip?.order.orderNumber || "—"}</div>
                    {inv.trip?.order && (
                      <div className="text-xs text-muted-foreground">
                        {inv.trip.order.pickupCity} → {inv.trip.order.dropoffCity}
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-4">{formatCurrency(Number(inv.amount))}</td>
                  <td className="py-3 pr-4">{formatDate(inv.edoDeadline || inv.dueDate)}</td>
                  <td className="py-3 pr-4">
                    <Badge status={inv.status} label={INVOICE_STATUS_LABELS[inv.status]} />
                  </td>
                  <td className="py-3">
                    <div className="flex flex-wrap gap-2">
                      {inv.status !== "paid" && (
                        <Button size="sm" variant="outline" onClick={() => markPaid(inv.id)}>
                          Отметить оплату
                        </Button>
                      )}
                      {inv.status === "paid" && (
                        <Button size="sm" variant="secondary" onClick={() => unmarkPaid(inv.id)}>
                          Отменить оплату
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
