/** Контроль оплаты заказчиком: долг, срок, просрочка. */

export type ClientPaymentStatus = "not_issued" | "awaiting" | "partial" | "paid" | "overdue";

export type ClientPaymentView = {
  cost: number;
  paid: number;
  debt: number;
  overdueAmount: number;
  overdueDays: number;
  dueDate: string | null;
  status: ClientPaymentStatus;
  label: string;
};

function toDate(value?: string | Date | null) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function computeClientPayment(input: {
  cost: number;
  paid: number;
  dueDate?: string | Date | null;
  hasInvoice?: boolean;
  now?: Date;
}): ClientPaymentView {
  const cost = Math.max(0, Number(input.cost) || 0);
  const paid = Math.max(0, Number(input.paid) || 0);
  const debt = Math.max(0, Math.round((cost - paid) * 100) / 100);
  const due = toDate(input.dueDate);
  const dueStr = due ? due.toISOString().slice(0, 10) : null;
  const obligation = Boolean(input.hasInvoice) || Boolean(due);
  const now = input.now || new Date();

  if (!obligation && paid <= 0.009) {
    return {
      cost,
      paid,
      debt: cost,
      overdueAmount: 0,
      overdueDays: 0,
      dueDate: dueStr,
      status: "not_issued",
      label: "Не выставлено",
    };
  }

  if (debt <= 0.009) {
    return {
      cost,
      paid,
      debt: 0,
      overdueAmount: 0,
      overdueDays: 0,
      dueDate: dueStr,
      status: "paid",
      label: "Оплачено",
    };
  }

  if (due && due.getTime() < now.getTime()) {
    const days = Math.max(1, Math.ceil((now.getTime() - due.getTime()) / 86400000));
    return {
      cost,
      paid,
      debt,
      overdueAmount: debt,
      overdueDays: days,
      dueDate: dueStr,
      status: "overdue",
      label: `Просрочено ${days} дн.`,
    };
  }

  if (paid > 0.009) {
    return {
      cost,
      paid,
      debt,
      overdueAmount: 0,
      overdueDays: 0,
      dueDate: dueStr,
      status: "partial",
      label: "Частично оплачен",
    };
  }

  return {
    cost,
    paid,
    debt,
    overdueAmount: 0,
    overdueDays: 0,
    dueDate: dueStr,
    status: "awaiting",
    label: "В ожидании оплаты",
  };
}

export function formatDueDate(value?: string | Date | null) {
  const d = toDate(value);
  if (!d) return "—";
  return d.toLocaleDateString("ru-RU");
}
