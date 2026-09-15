"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Input, Select } from "@/components/ui";
import { PAYMENT_STATUS_LABELS, PAYMENT_METHOD_LABELS } from "@/lib/constants";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { TRIP_MONEY_SETTLEMENT_METHOD } from "@/lib/trip-money";

export type PaymentHistoryEntry = {
  id: string;
  amountKopecks: number;
  method: string;
  paidAt: string | Date;
  createdBy?: { fullName: string } | null;
};

/**
 * Settlement-панель для карточки рейса (п.3 ТЗ): ставка / оплачено / долг +
 * история платежей + форма добавления платежа. Добавлять платёж могут только
 * менеджер (диспетчер), админ и владелец перевозчика — canManage выставляется
 * вызывающей стороной (см. requireSession в /api/finance).
 */
export function PaymentHistoryPanel({
  tripId,
  rateAmount,
  paymentStatus,
  payments,
  canManage,
}: {
  tripId: string;
  rateAmount: number;
  paymentStatus: string;
  payments: PaymentHistoryEntry[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("bank_transfer");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [open, setOpen] = useState(false);

  const paid = useMemo(
    () => payments.reduce((sum, p) => sum + p.amountKopecks / 100, 0),
    [payments]
  );
  const tripMoneyPaid = useMemo(
    () =>
      payments
        .filter((p) => p.method === TRIP_MONEY_SETTLEMENT_METHOD)
        .reduce((sum, p) => sum + p.amountKopecks / 100, 0),
    [payments]
  );
  const debt = Math.max(0, rateAmount - paid);

  async function addPayment() {
    const amountRub = Number(amount.replace(",", "."));
    if (!Number.isFinite(amountRub) || amountRub <= 0) {
      alert("Укажите сумму платежа");
      return;
    }
    setLoading(true);
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add_payment", tripId, amountRub, method, paidAt }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось внести платёж");
    } else {
      setAmount("");
      setOpen(false);
    }
    router.refresh();
    setLoading(false);
  }

  return (
    <div className="rounded-2xl border border-border bg-surface-elevated p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold text-sm">Финансовые расчёты</h3>
        <Badge status={paymentStatus} label={PAYMENT_STATUS_LABELS[paymentStatus] || paymentStatus} />
      </div>

      <div className="grid gap-3 sm:grid-cols-4 text-sm">
        <div>
          <p className="text-muted-foreground">Начислено за рейс</p>
          <p className="font-semibold text-brand">{formatCurrency(rateAmount)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Оплачено РУСИНВЕСТ по расходам</p>
          <p className="font-semibold text-emerald-600">{formatCurrency(tripMoneyPaid)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Прочие поступления</p>
          <p className="font-semibold">{formatCurrency(Math.max(0, paid - tripMoneyPaid))}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Итог к выплате / зачёту</p>
          <p className={`font-semibold ${debt > 0 ? "text-red-500" : "text-emerald-500"}`}>{formatCurrency(debt)}</p>
        </div>
      </div>

      {payments.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-1.5 pr-3">Дата</th>
                <th className="pb-1.5 pr-3">Сумма</th>
                <th className="pb-1.5 pr-3">Способ</th>
                <th className="pb-1.5 pr-3">Кто внёс</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-border/40">
                  <td className="py-1.5 pr-3 whitespace-nowrap">{formatDateTime(p.paidAt)}</td>
                  <td className="py-1.5 pr-3 whitespace-nowrap font-medium">{formatCurrency(p.amountKopecks / 100)}</td>
                  <td className="py-1.5 pr-3">{PAYMENT_METHOD_LABELS[p.method] || p.method}</td>
                  <td className="py-1.5 pr-3">{p.createdBy?.fullName || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {!payments.length && <p className="text-xs text-muted-foreground">Платежей пока не было</p>}

      {canManage && (
        <div>
          {!open ? (
            <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
              Внести платёж
            </Button>
          ) : (
            <div className="flex flex-wrap items-end gap-2 rounded-xl border border-border bg-surface p-3">
              <Input
                label="Сумма, ₽"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder={String(Math.round(debt) || rateAmount)}
                className="w-32"
              />
              <Select
                label="Способ оплаты"
                options={Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))}
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              />
              <Input
                type="date"
                label="Дата оплаты"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
              />
              <Button size="sm" onClick={addPayment} disabled={loading}>
                {loading ? "Сохранение..." : "Сохранить"}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setOpen(false)} disabled={loading}>
                Отмена
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
