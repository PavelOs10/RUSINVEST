"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronDown, Download, Mail, Plus, Printer, Ban, RotateCcw } from "lucide-react";
import { Button, Card, Input, Select, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { BrandDatePicker } from "@/components/ui/brand-date-picker";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatCurrency, formatDate } from "@/lib/utils";
import { extractVatAmount, paymentFormVatLabel } from "@/lib/carrier-own-order-options";
import { DeletionBanner } from "@/components/features/trash-page";

/** Документы, которые можно выписать по заявке (окно «Сформировать документы»). */
const OUTGOING_DOCUMENT_KINDS = [
  { value: "invoice", label: "Счёт на оплату", vatOnly: false },
  { value: "act", label: "Акт оказания услуг", vatOnly: false },
  { value: "upd", label: "УПД", vatOnly: true },
  { value: "factura", label: "Счёт-фактуру на основании акта", vatOnly: true },
  { value: "carrier_invoice", label: "Счёт на оплату перевозчику", vatOnly: false },
] as const;

const CREATE_MENU_KINDS = [
  { value: "invoice", label: "Счёт на оплату", vatOnly: false },
  { value: "act", label: "Акт", vatOnly: false },
  { value: "factura", label: "Счёт-фактура", vatOnly: true },
  { value: "carrier_invoice", label: "Счёт на оплату перевозчику", vatOnly: false },
] as const;

const DOCUMENT_KIND_LABELS: Record<string, string> = {
  invoice: "Счёт на оплату",
  act: "Акт оказания услуг",
  upd: "УПД",
  factura: "Счёт-фактура",
  attorney: "Доверенность",
  carrier_invoice: "Счёт на оплату перевозчику",
};

const EDO_OPTIONS = [
  { value: "draft", label: "Сформирован" },
  { value: "sent", label: "Отправлен" },
  { value: "delivered", label: "Доставлен" },
  { value: "signed", label: "Подписан" },
  { value: "rejected", label: "Отклонён" },
  { value: "send_error", label: "Ошибка отправки" },
];

const PAYMENT_METHOD_OPTIONS = [
  { value: "bank_transfer", label: "Безналичная" },
  { value: "cash", label: "Наличная" },
  { value: "offset", label: "Зачёт" },
  { value: "adjustment", label: "Корректировка" },
];

/** Комплект для кнопки «Создать» — счёт + акт (+ счёт-фактура при НДС). */
const QUICK_KIT_VAT = ["invoice", "act", "factura"];
const QUICK_KIT_NO_VAT = ["invoice", "act"];

const TOOLBAR_BTN =
  "inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-surface px-3 text-sm font-medium text-foreground shadow-sm transition-colors hover:border-brand/35 hover:bg-brand/[0.04] disabled:pointer-events-none disabled:opacity-45";

type OutgoingDoc = {
  id: string;
  invoiceNumber: string;
  updNumber?: string | null;
  amount: number;
  paidAmount: number;
  vatRate: number | null;
  vatAmount: number;
  status: string;
  documentDate: string;
  dueDate: string;
  paidAt?: string | null;
  documentKind?: string;
  edoStatus?: string;
  description?: string | null;
  comment?: string | null;
  counterpartyName?: string | null;
  customTitle?: string | null;
  containerNumber?: string | null;
  markedForDeletion?: boolean;
};

type PaymentRow = {
  id: string;
  amountKopecks: number;
  method: string;
  paidAt: string;
  payerName?: string | null;
  documentNumber?: string | null;
  comment?: string | null;
  fileName?: string | null;
  createdBy?: { fullName: string } | null;
  changes?: Array<{
    id: string;
    action: string;
    payload?: string | null;
    createdAt: string;
    actor?: { fullName: string };
  }>;
};

const PAYMENT_STATE_TONES: Record<string, string> = {
  unpaid: "text-amber-700",
  partial: "text-orange-700",
  paid: "text-emerald-700",
  overdue: "text-red-600",
  overpaid: "text-sky-700",
};

const PAYMENT_STATE_LABELS: Record<string, string> = {
  unpaid: "Не оплачен",
  partial: "Частично",
  paid: "Оплачен",
  overdue: "Просрочен",
  overpaid: "Переплата",
};

/** Счёт и акт открывают окно «Создание документа», а не создаются сразу. */
const EDITOR_DOCUMENT_KINDS = new Set(["invoice", "act", "factura", "upd"]);

const VAT_RATE_OPTIONS = [
  { value: "", label: "Без НДС" },
  { value: "0", label: "0%" },
  { value: "5", label: "5%" },
  { value: "7", label: "7%" },
  { value: "22", label: "22%" },
];

type DocumentForm = {
  documentKind: string;
  title: string;
  documentNumber: string;
  documentDate: string;
  dueDate: string;
  customerName: string;
  customerInn: string;
  customerKpp: string;
  customerAddress: string;
  contractBasis: string;
  serviceName: string;
  route: string;
  vehicle: string;
  driver: string;
  containerNumber: string;
  quantity: string;
  unit: string;
  price: string;
  amount: string;
  vatRate: string;
  vatAmount: string;
  total: string;
  comment: string;
  bankName: string;
  bik: string;
  correspondentAccount: string;
  account: string;
  paymentRecipient: string;
  paymentPurpose: string;
  servicePeriod: string;
  workContent: string;
};

function parseFormNumber(value: string) {
  const n = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function asText(value: unknown, fallback = "") {
  if (value == null) return fallback;
  return String(value);
}

function asMoney(value: unknown, fallback = "0") {
  if (value == null || value === "") return fallback;
  const n = typeof value === "number" ? value : Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? String(n) : fallback;
}

function asDate(value: unknown, fallback = "") {
  const text = asText(value, fallback);
  return text ? text.slice(0, 10) : fallback;
}

function bankFromUnknown(value: unknown) {
  const src = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  return {
    bankName: asText(src.bankName),
    bik: asText(src.bik),
    correspondentAccount: asText(src.correspondentAccount),
    account: asText(src.account),
  };
}

function snapshotToForm(data: Record<string, unknown>, fallbackKind: string): DocumentForm {
  return {
    documentKind: asText(data.documentKind, fallbackKind),
    title: asText(data.title, DOCUMENT_KIND_LABELS[fallbackKind] || ""),
    documentNumber: asText(data.documentNumber),
    documentDate: asDate(data.documentDate, new Date().toISOString().slice(0, 10)),
    dueDate: asDate(data.dueDate),
    customerName: asText(data.customerName),
    customerInn: asText(data.customerInn),
    customerKpp: asText(data.customerKpp),
    customerAddress: asText(data.customerAddress),
    contractBasis: asText(data.contractBasis),
    serviceName: asText(data.serviceName),
    route: asText(data.route),
    vehicle: asText(data.vehicle),
    driver: asText(data.driver),
    containerNumber: asText(data.containerNumber),
    quantity: asMoney(data.quantity, "1"),
    unit: asText(data.unit, "усл."),
    price: asMoney(data.price),
    amount: asMoney(data.amount),
    vatRate: data.vatRate == null || data.vatRate === "" ? "" : String(data.vatRate),
    vatAmount: asMoney(data.vatAmount),
    total: asMoney(data.total ?? data.amount),
    comment: asText(data.comment),
    ...bankFromUnknown(data.bank),
    paymentRecipient: asText(data.paymentRecipient),
    paymentPurpose: asText(data.paymentPurpose),
    servicePeriod: asText(data.servicePeriod),
    workContent: asText(data.workContent),
  };
}

function patchDocumentForm(form: DocumentForm, patch: Partial<DocumentForm>): DocumentForm {
  const next = { ...form, ...patch };
  const qty = parseFormNumber(next.quantity);
  const vatRate = next.vatRate === "" ? null : Number(next.vatRate);
  const vatKey = vatRate == null || Number.isNaN(vatRate) ? null : vatRate;

  if (patch.quantity != null || patch.price != null) {
    const amount = roundMoney(parseFormNumber(next.price) * (qty || 1));
    next.amount = String(amount);
    next.total = String(amount);
    next.vatAmount = String(extractVatAmount(amount, vatKey));
  } else if (patch.amount != null) {
    const amount = parseFormNumber(next.amount);
    next.total = String(amount);
    next.vatAmount = String(extractVatAmount(amount, vatKey));
    if (qty > 0) next.price = String(roundMoney(amount / qty));
  } else if (patch.total != null) {
    const total = parseFormNumber(next.total);
    next.amount = String(total);
    next.vatAmount = String(extractVatAmount(total, vatKey));
    if (qty > 0) next.price = String(roundMoney(total / qty));
  } else if (patch.vatRate != null) {
    next.vatAmount = String(extractVatAmount(parseFormNumber(next.amount), vatKey));
  }
  return next;
}

function documentRequestBody(form: DocumentForm, extra: Record<string, unknown> = {}) {
  const vatRate = form.vatRate === "" ? null : Number(form.vatRate);
  return {
    documentKind: form.documentKind,
    customTitle: form.title.trim() || undefined,
    invoiceNumber: form.documentNumber.trim() || undefined,
    date: form.documentDate || undefined,
    dueDate: form.dueDate || undefined,
    counterpartyName: form.customerName,
    customerInn: form.customerInn,
    customerKpp: form.customerKpp,
    customerAddress: form.customerAddress,
    contractBasis: form.contractBasis,
    serviceName: form.serviceName,
    route: form.route,
    vehicle: form.vehicle,
    driver: form.driver,
    containerNumber: form.containerNumber,
    quantity: parseFormNumber(form.quantity) || 1,
    unit: form.unit,
    price: parseFormNumber(form.price),
    amount: parseFormNumber(form.amount),
    vatRate,
    vatAmount: parseFormNumber(form.vatAmount),
    total: parseFormNumber(form.total),
    comment: form.comment,
    servicePeriod: form.servicePeriod,
    workContent: form.workContent,
    ...extra,
  };
}

function isActKind(kind: string) {
  return kind === "act" || kind === "upd";
}

function overdueDays(due?: string | null) {
  if (!due) return 0;
  const dueTime = new Date(due).getTime();
  if (Number.isNaN(dueTime) || dueTime >= Date.now()) return 0;
  return Math.max(1, Math.ceil((Date.now() - dueTime) / 86400000));
}

/** Статус оплаты: Не оплачен / Частично / Оплачен / Просрочен. */
function paymentState(accrued: number, paid: number, due?: string | null) {
  if (accrued > 0 && paid > accrued + 0.009) return "overpaid";
  if (Math.abs(paid - accrued) <= 0.009 && accrued > 0) return "paid";
  if (accrued > 0 && overdueDays(due) > 0) return "overdue";
  if (paid > 0.009) return "partial";
  return "unpaid";
}

export function OwnOrderSettlements({
  tripId,
  rateAmount,
  customerName,
  customerEmail,
  clientDueDate,
  clientPaidAt,
  paymentForm,
  containerNumber,
  source = "carrier_own",
  onDueDateChange,
  onPaidAtChange,
}: {
  tripId?: string;
  rateAmount: number;
  customerName: string;
  customerEmail?: string;
  clientDueDate: string;
  clientPaidAt: string;
  paymentForm?: string;
  containerNumber?: string;
  source?: "carrier_own" | "platform";
  onDueDateChange: (value: string) => void;
  onPaidAtChange: (value: string) => void;
}) {
  const [invoices, setInvoices] = useState<OutgoingDoc[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [serviceDescription, setServiceDescription] = useState("");
  const [serviceWarnings, setServiceWarnings] = useState<string[]>([]);
  const [vatRate, setVatRate] = useState<number | null>(null);
  const [autoExport1c, setAutoExport1c] = useState(false);
  const [error, setError] = useState("");
  const [docOpen, setDocOpen] = useState(false);
  const [payOpen, setPayOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [canManageFinance, setCanManageFinance] = useState(true);
  const [canHardDelete, setCanHardDelete] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const createRef = useRef<HTMLDivElement>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showMarked, setShowMarked] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [payFile, setPayFile] = useState<File | null>(null);
  const [selectedKinds, setSelectedKinds] = useState<string[]>(["invoice"]);
  const [docEditorOpen, setDocEditorOpen] = useState(false);
  const [docEditorLoading, setDocEditorLoading] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docEditorForm, setDocEditorForm] = useState<DocumentForm | null>(null);
  const [docEditorWarnings, setDocEditorWarnings] = useState<string[]>([]);
  const [pendingKit, setPendingKit] = useState<string[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const previewUrlRef = useRef<string | null>(null);
  const [docForm, setDocForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    dueDate: "",
    amount: "",
    comment: "",
    invoiceNumber: "",
    customTitle: "",
  });
  const [payForm, setPayForm] = useState({
    paidAt: new Date().toISOString().slice(0, 10),
    amount: "",
    method: "bank_transfer",
    documentNumber: "",
    comment: "",
    payerName: customerName,
  });

  const load = useCallback(async () => {
    if (!tripId) return;
    const res = await fetch(`/api/finance?tripId=${encodeURIComponent(tripId)}`);
    const data = await res.json();
    if (!res.ok) return;
    setInvoices(data.invoices || []);
    setPayments(data.payments || []);
    setServiceDescription(data.serviceDescription || "");
    setServiceWarnings(data.serviceWarnings || []);
    setVatRate(data.vatRate ?? null);
    if (typeof data.canManageFinance === "boolean") setCanManageFinance(data.canManageFinance);
    if (typeof data.canHardDelete === "boolean") setCanHardDelete(data.canHardDelete);
    if (typeof data.autoExport1c === "boolean") setAutoExport1c(data.autoExport1c);
    if (data.fullyPaidAt && !clientPaidAt) onPaidAtChange(String(data.fullyPaidAt).slice(0, 10));
  }, [tripId, clientPaidAt, onPaidAtChange]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!createRef.current?.contains(e.target as Node)) setCreateOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    setPayForm((p) => ({ ...p, payerName: customerName || p.payerName }));
    setDocForm((p) => ({
      ...p,
      amount: rateAmount ? String(rateAmount) : p.amount,
      dueDate: p.dueDate || clientDueDate || "",
    }));
  }, [customerName, rateAmount, clientDueDate]);

  const paid = payments.reduce((s, p) => s + p.amountKopecks / 100, 0);
  const accrued = Number(rateAmount) || 0;
  const balance = accrued - paid;
  const issued = invoices
    .filter((inv) => inv.status !== "cancelled" && inv.documentKind === "invoice")
    .reduce((s, inv) => s + inv.amount, 0);
  const daysOverdue = balance > 0.009 ? overdueDays(clientDueDate) : 0;
  const orderState = paymentState(accrued, paid, clientDueDate);
  const hasVat = vatRate != null;

  const visibleInvoices = useMemo(
    () => (showMarked ? invoices : invoices.filter((inv) => !inv.markedForDeletion)),
    [invoices, showMarked]
  );
  const markedCount = invoices.filter((inv) => inv.markedForDeletion).length;
  const printableIds = useMemo(
    () =>
      visibleInvoices
        .filter((inv) => inv.status !== "cancelled" && !inv.markedForDeletion)
        .map((inv) => inv.id),
    [visibleInvoices]
  );
  const selectedDocs = visibleInvoices.filter((inv) => selectedIds.includes(inv.id));
  const actionIds = selectedIds.length ? selectedIds : printableIds;
  const selectedAllMarked = selectedDocs.length > 0 && selectedDocs.every((inv) => inv.markedForDeletion);

  async function createDocs(kinds: string[]) {
    if (!tripId || !kinds.length) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/generate-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentKinds: kinds,
          amount: Number(docForm.amount || rateAmount),
          comment: docForm.comment,
          date: docForm.date,
          dueDate: docForm.dueDate || clientDueDate || undefined,
          counterpartyName: customerName,
          paymentForm,
          containerNumber: containerNumber || undefined,
          invoiceNumber: docForm.invoiceNumber.trim() || undefined,
          customTitle: docForm.customTitle.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось создать документы");
      setDocOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setSaving(false);
    }
  }

  async function addPayment() {
    if (!tripId) return;
    const amount = Number(payForm.amount.replace(",", "."));
    if (!payForm.paidAt || !(amount > 0)) {
      setError("Укажите дату и сумму поступления больше нуля");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("action", editingId ? "update_payment" : "add_payment");
      fd.append("tripId", tripId);
      if (editingId) fd.append("paymentId", editingId);
      fd.append("amountRub", String(amount));
      fd.append("method", payForm.method);
      fd.append("paidAt", payForm.paidAt);
      fd.append("payerName", payForm.payerName);
      fd.append("documentNumber", payForm.documentNumber);
      fd.append("comment", payForm.comment);
      if (payFile) fd.append("file", payFile);
      const res = await fetch("/api/finance", { method: "PATCH", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось сохранить поступление");
      setPayOpen(false);
      setEditingId(null);
      setPayFile(null);
      setPayForm((p) => ({ ...p, amount: "", documentNumber: "", comment: "" }));
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setSaving(false);
    }
  }

  function openNewPayment() {
    setEditingId(null);
    setPayFile(null);
    setPayForm((p) => ({
      ...p,
      paidAt: new Date().toISOString().slice(0, 10),
      amount: balance > 0 ? String(Math.round(balance * 100) / 100) : String(rateAmount || ""),
      payerName: customerName,
      documentNumber: "",
      comment: "",
    }));
    setPayOpen(true);
  }

  function openPayment(p: PaymentRow) {
    setEditingId(p.id);
    setSelectedPaymentId(p.id);
    setPayForm({
      paidAt: String(p.paidAt).slice(0, 10),
      amount: String(p.amountKopecks / 100),
      method: p.method,
      documentNumber: p.documentNumber || "",
      comment: p.comment || "",
      payerName: p.payerName || customerName,
    });
    setPayFile(null);
    setPayOpen(true);
  }

  async function removePayment(id: string) {
    if (!confirm("Удалить оплату от Заказчика? Сальдо будет пересчитано.")) return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "delete_payment", paymentId: id, tripId }),
    });
    if (res.ok) {
      if (selectedPaymentId === id) setSelectedPaymentId(null);
      await load();
    }
  }

  async function cancelInvoice(id: string) {
    if (!confirm("Аннулировать документ?")) return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, status: "cancelled" }),
    });
    if (res.ok) await load();
  }

  async function markInvoiceDeletion(id: string) {
    if (!confirm("Пометить документ на удаление? Физически удалить его сможет только директор платформы.")) return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "mark_invoice_deletion", tripId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Не удалось пометить документ");
      return;
    }
    await load();
  }

  async function unmarkInvoiceDeletion(id: string) {
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "unmark_invoice_deletion", tripId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Не удалось снять пометку");
      return;
    }
    await load();
  }

  async function toggleSelectedDeletion() {
    const targets = selectedDocs.length ? selectedDocs : [];
    if (!targets.length) {
      setError("Выберите документы в списке");
      return;
    }
    setError("");
    if (selectedAllMarked) {
      for (const inv of targets) await unmarkInvoiceDeletion(inv.id);
      return;
    }
    if (!confirm("Пометить выбранные документы на удаление? Физически удалить сможет только директор платформы.")) {
      return;
    }
    for (const inv of targets.filter((d) => !d.markedForDeletion)) {
      const res = await fetch("/api/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: inv.id, action: "mark_invoice_deletion", tripId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Не удалось пометить документ");
        return;
      }
    }
    setSelectedIds([]);
    await load();
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleSelectAll() {
    const ids = visibleInvoices.map((inv) => inv.id);
    const allOn = ids.length > 0 && ids.every((id) => selectedIds.includes(id));
    setSelectedIds(allOn ? [] : ids);
  }

  async function deleteInvoice(id: string) {
    if (!confirm("Удалить документ безвозвратно?")) return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "delete_invoice", tripId }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Не удалось удалить документ");
      return;
    }
    await load();
  }

  async function saveInvoiceMeta(id: string, patch: { invoiceNumber?: string; customTitle?: string }) {
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "update_invoice", tripId, ...patch }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setError(data.error || "Не удалось сохранить документ");
      return;
    }
    await load();
  }

  function persistDueDate(value: string) {
    onDueDateChange(value);
    if (!tripId) return;
    const url = `/api/carrier-own-orders/${tripId}`;
    fetch(url, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientDueDate: value || null }),
    }).catch(() => undefined);
  }

  function printInvoice(id: string) {
    const w = window.open(`/api/finance/invoices/${id}/pdf?inline=1`, "_blank");
    w?.addEventListener("load", () => w.print());
  }

  function printAll() {
    const ids = actionIds;
    if (!ids.length) {
      setError("Сначала выпишите документы — печатать пока нечего");
      return;
    }
    setError("");
    ids.forEach((id) => window.open(`/api/finance/invoices/${id}/pdf?inline=1`, "_blank"));
  }

  function savePdfs() {
    const ids = actionIds;
    if (!ids.length) {
      setError("Сначала выпишите документы — сохранять пока нечего");
      return;
    }
    setError("");
    ids.forEach((id) => {
      const a = document.createElement("a");
      a.href = `/api/finance/invoices/${id}/pdf`;
      a.download = "";
      a.click();
    });
  }

  function mailAll() {
    if (!printableIds.length) {
      setError("Сначала выпишите документы — отправлять пока нечего");
      return;
    }
    setError("");
    const docs = invoices.filter((inv) => inv.status !== "cancelled" && !inv.markedForDeletion);
    const subject = `Документы по заявке: ${docs
      .map((d) => `${DOCUMENT_KIND_LABELS[d.documentKind || "invoice"]} ${d.invoiceNumber}`)
      .join(", ")}`;
    const body = docs
      .map(
        (d) =>
          `${DOCUMENT_KIND_LABELS[d.documentKind || "invoice"]} ${d.invoiceNumber} от ${formatDate(d.documentDate)} на ${formatCurrency(d.amount)}`
      )
      .join("\n");
    window.location.href = `mailto:${customerEmail || ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  function openDocModal(kinds: string[]) {
    setSelectedKinds(kinds.filter((k) => hasVat || !OUTGOING_DOCUMENT_KINDS.find((o) => o.value === k)?.vatOnly));
    setDocOpen(true);
  }

  function localDocumentForm(kind: string): DocumentForm {
    const due =
      clientDueDate ||
      (() => {
        const d = new Date();
        d.setDate(d.getDate() + 14);
        return d.toISOString().slice(0, 10);
      })();
    const amount = Number(rateAmount) || 0;
    return {
      documentKind: kind,
      title: DOCUMENT_KIND_LABELS[kind] || "",
      documentNumber: "",
      documentDate: new Date().toISOString().slice(0, 10),
      dueDate: due,
      customerName,
      customerInn: "",
      customerKpp: "",
      customerAddress: "",
      contractBasis: "",
      serviceName: serviceDescription,
      route: "",
      vehicle: "",
      driver: "",
      containerNumber: containerNumber || "",
      quantity: "1",
      unit: "усл.",
      price: amount ? String(amount) : "",
      amount: amount ? String(amount) : "",
      vatRate: vatRate == null ? "" : String(vatRate),
      vatAmount: String(extractVatAmount(amount, vatRate)),
      total: amount ? String(amount) : "",
      comment: "",
      bankName: "",
      bik: "",
      correspondentAccount: "",
      account: "",
      paymentRecipient: "",
      paymentPurpose: "",
      servicePeriod: "",
      workContent: serviceDescription,
    };
  }

  async function openCreateDocument(kind: string) {
    if (!tripId) return;
    setError("");
    setEditingDocId(null);
    setDocEditorWarnings(serviceWarnings);
    setDocEditorForm(localDocumentForm(kind));
    setDocEditorOpen(true);
    setDocEditorLoading(true);
    try {
      const res = await fetch(`/api/trips/${tripId}/generate-invoice?kind=${encodeURIComponent(kind)}`);
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(data.error || "Не удалось заполнить документ"));
      setDocEditorForm(snapshotToForm(data, kind));
      setDocEditorWarnings(Array.isArray(data.warnings) ? data.warnings.map(String) : []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось заполнить документ");
    } finally {
      setDocEditorLoading(false);
    }
  }

  async function openEditDocument(id: string) {
    setError("");
    setEditingDocId(id);
    setDocEditorWarnings([]);
    setDocEditorForm(null);
    setDocEditorOpen(true);
    setDocEditorLoading(true);
    try {
      const res = await fetch(`/api/finance/invoices/${id}`);
      const data = (await res.json()) as Record<string, unknown>;
      if (!res.ok) throw new Error(String(data.error || "Не удалось открыть документ"));
      const form = (data.form && typeof data.form === "object" ? data.form : data) as Record<string, unknown>;
      setDocEditorForm(snapshotToForm(form, String(data.documentKind || form.documentKind || "invoice")));
    } catch (e) {
      setDocEditorOpen(false);
      setError(e instanceof Error ? e.message : "Не удалось открыть документ");
    } finally {
      setDocEditorLoading(false);
    }
  }

  function closeDocumentEditor() {
    setDocEditorOpen(false);
    setEditingDocId(null);
    setPreviewing(false);
  }

  function startDocumentKit(kinds: string[]) {
    const list = kinds.filter((k) => hasVat || !OUTGOING_DOCUMENT_KINDS.find((o) => o.value === k)?.vatOnly);
    const editable = list.filter((k) => EDITOR_DOCUMENT_KINDS.has(k));
    if (!editable.length) {
      openDocModal(list);
      return;
    }
    setDocOpen(false);
    setPendingKit(editable.slice(1));
    void openCreateDocument(editable[0]);
  }

  async function previewDocument() {
    if (!tripId || !docEditorForm) return;
    setPreviewing(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/generate-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(documentRequestBody(docEditorForm, { preview: true, paymentForm })),
      });
      const contentType = res.headers.get("content-type") || "";
      if (!res.ok || !contentType.includes("pdf")) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Не удалось сформировать предпросмотр");
      }
      const blob = await res.blob();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      const url = URL.createObjectURL(blob);
      previewUrlRef.current = url;
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Не удалось сформировать предпросмотр");
    } finally {
      setPreviewing(false);
    }
  }

  async function saveDocumentEditor() {
    if (!tripId || !docEditorForm) return;
    if (!(parseFormNumber(docEditorForm.total || docEditorForm.amount) > 0)) {
      setError("Укажите сумму документа больше нуля");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const body = documentRequestBody(docEditorForm, { paymentForm });
      const res = editingDocId
        ? await fetch(`/api/finance/invoices/${editingDocId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await fetch(`/api/trips/${tripId}/generate-invoice`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Не удалось сохранить документ");
      const nextKinds = pendingKit;
      setPendingKit([]);
      closeDocumentEditor();
      await load();
      if (nextKinds.length) {
        const [next, ...rest] = nextKinds;
        setPendingKit(rest);
        await openCreateDocument(next);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setSaving(false);
    }
  }

  async function setEdo(id: string, edoStatus: string) {
    await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId: id, action: "set_edo_status", edoStatus }),
    });
    await load();
  }

  const methodLabel = useMemo(
    () => Object.fromEntries(PAYMENT_METHOD_OPTIONS.map((o) => [o.value, o.label])),
    []
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Сумма заявки</div>
          <div className="mt-1 text-lg font-semibold">{formatCurrency(accrued)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">{paymentFormVatLabel(paymentForm)}</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Выставлено</div>
          <div className="mt-1 text-lg font-semibold">{formatCurrency(issued)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">По счетам на оплату</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Оплачено</div>
          <div className="mt-1 text-lg font-semibold">{formatCurrency(paid)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">{payments.length} поступлений</div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">{balance >= 0 ? "Остаток" : "Переплата"}</div>
          <div
            className={`mt-1 text-lg font-semibold ${balance > 0 ? "text-red-600" : balance < 0 ? "text-sky-700" : ""}`}
          >
            {formatCurrency(Math.abs(balance))}
          </div>
          <div className={`mt-1 text-[11px] font-medium ${PAYMENT_STATE_TONES[orderState]}`}>
            {PAYMENT_STATE_LABELS[orderState]}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Срок оплаты</div>
          <div className="mt-1 text-lg font-semibold">{clientDueDate ? formatDate(clientDueDate) : "—"}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {clientPaidAt ? `Оплачено ${formatDate(clientPaidAt)}` : "Полная оплата не отмечена"}
          </div>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <div className="text-xs text-muted-foreground">Просрочка</div>
          <div className={`mt-1 text-lg font-semibold ${daysOverdue ? "text-red-600" : ""}`}>
            {daysOverdue ? `${daysOverdue} дн.` : "—"}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {daysOverdue ? "Срок оплаты нарушен" : "В пределах срока"}
          </div>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!tripId && (
        <p className="text-xs text-muted-foreground">Сохраните заявку, чтобы выписывать документы и вносить оплаты.</p>
      )}

      <Card title="Выписанные документы контрагентам">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="relative" ref={createRef}>
            <button
              type="button"
              className={TOOLBAR_BTN}
              disabled={!tripId}
              onClick={() => setCreateOpen((v) => !v)}
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Plus size={12} strokeWidth={3} />
              </span>
              Создать
              <ChevronDown size={14} className="text-muted-foreground" />
            </button>
            {createOpen && (
              <div className="absolute left-0 z-20 mt-1 min-w-[280px] rounded-xl border border-border bg-surface py-1 shadow-lg">
                {CREATE_MENU_KINDS.map((kind) => {
                  const blocked = Boolean(kind.vatOnly && !hasVat);
                  return (
                    <button
                      key={kind.value}
                      type="button"
                      disabled={blocked}
                      className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover disabled:cursor-not-allowed disabled:text-muted-foreground"
                      onClick={() => {
                        setCreateOpen(false);
                        if (EDITOR_DOCUMENT_KINDS.has(kind.value)) {
                          openCreateDocument(kind.value);
                        } else {
                          openDocModal([kind.value]);
                        }
                      }}
                    >
                      {kind.label}
                      {blocked ? " — только при НДС" : ""}
                    </button>
                  );
                })}
                <div className="my-1 border-t border-border" />
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover"
                  onClick={() => {
                    setCreateOpen(false);
                    startDocumentKit(hasVat ? QUICK_KIT_VAT : QUICK_KIT_NO_VAT);
                  }}
                >
                  Комплект: счёт, акт{hasVat ? ", счёт-фактура" : ""}
                </button>
              </div>
            )}
          </div>
          <button type="button" className={TOOLBAR_BTN} onClick={printAll} disabled={!actionIds.length}>
            <Printer size={15} className="text-sky-700" />
            Печать
          </button>
          <button type="button" className={TOOLBAR_BTN} onClick={savePdfs} disabled={!actionIds.length}>
            <Download size={15} className="text-brand" />
            Сохранить
          </button>
          <button
            type="button"
            className={TOOLBAR_BTN}
            onClick={toggleSelectedDeletion}
            disabled={!selectedDocs.length}
            title="Пометить выбранные на удаление или снять пометку"
          >
            {selectedAllMarked ? (
              <RotateCcw size={15} className="text-emerald-700" />
            ) : (
              <Ban size={15} className="text-red-600" />
            )}
            {selectedAllMarked ? "Снять пометку" : "Пометить на удаление"}
          </button>
          <button type="button" className={TOOLBAR_BTN} onClick={mailAll} disabled={!printableIds.length}>
            <Mail size={15} className="text-brand" />
            E-mail
          </button>
          <label className="ml-auto inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium">
            <input
              type="checkbox"
              className="h-3.5 w-3.5 accent-brand"
              checked={showMarked}
              onChange={(e) => setShowMarked(e.target.checked)}
            />
            Показать помеченные на удаление
            {markedCount > 0 && (
              <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-semibold text-red-700">
                {markedCount}
              </span>
            )}
          </label>
        </div>
        {showMarked && <div className="mb-3"><DeletionBanner /></div>}
        <p className="mb-3 text-[11px] text-muted-foreground">
          {paymentForm
            ? hasVat
              ? `Форма оплаты с НДС ${vatRate}% — доступны счёт, акт, УПД и счёт-фактура`
              : "Форма оплаты без НДС — выписываются счёт и акт"
            : "Сначала выберите форму оплаты на вкладке «Основное» — от неё зависит ставка НДС и состав комплекта"}
        </p>

        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-hover px-3 py-2 text-xs">
          <span className="font-medium">1С: Бухгалтерия</span>
          <span className="rounded-full border border-border bg-surface px-2 py-0.5">
            {autoExport1c ? "Автовыгрузка включена в настройках организации" : "Не выгружено"}
          </span>
          <button
            type="button"
            className="cursor-not-allowed rounded-lg border border-border px-2 py-1 text-muted-foreground"
            disabled
            title="Интеграция с 1С включается в настройках организации"
          >
            Повторить выгрузку
          </button>
          <span className="text-muted-foreground">
            Обмен с 1С включается один раз в настройках организации, а не по каждой заявке.
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-2 py-2">
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-brand"
                    checked={visibleInvoices.length > 0 && visibleInvoices.every((inv) => selectedIds.includes(inv.id))}
                    onChange={toggleSelectAll}
                    aria-label="Выбрать все документы"
                  />
                </th>
                <th className="px-2 py-2">Дата</th>
                <th className="px-2 py-2">Номер</th>
                <th className="px-2 py-2">Документ</th>
                <th className="px-2 py-2">Заказчик</th>
                <th className="px-2 py-2">Сумма</th>
                <th className="px-2 py-2">НДС</th>
                <th className="px-2 py-2">Срок оплаты</th>
                <th className="px-2 py-2">Оплата</th>
                <th className="px-2 py-2">ЭДО</th>
                <th className="px-2 py-2">1С</th>
                <th className="px-2 py-2">Действия</th>
              </tr>
            </thead>
            <tbody>
              {visibleInvoices.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-2 py-4 text-muted-foreground">
                    {invoices.length === 0
                      ? "Документов пока нет"
                      : markedCount
                        ? "Помеченные на удаление скрыты — включите «Показать помеченные на удаление»"
                        : "Документов пока нет"}
                  </td>
                </tr>
              ) : (
                visibleInvoices.map((inv) => {
                  const rowState =
                    inv.status === "cancelled"
                      ? null
                      : paymentState(inv.amount, Math.min(paid, inv.amount), inv.dueDate);
                  return (
                    <tr
                      key={inv.id}
                      className={`border-b border-border/60 align-top ${inv.markedForDeletion ? "bg-red-50/40" : ""}`}
                    >
                      <td className="px-2 py-2">
                        <input
                          type="checkbox"
                          className="h-3.5 w-3.5 accent-brand"
                          checked={selectedIds.includes(inv.id)}
                          onChange={() => toggleSelect(inv.id)}
                          aria-label={`Выбрать ${inv.invoiceNumber}`}
                        />
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">{formatDate(inv.documentDate)}</td>
                      <td className="px-2 py-2">
                        <input
                          className="w-[110px] rounded-lg border border-border bg-surface px-1.5 py-1 text-xs"
                          defaultValue={
                            inv.documentKind === "upd" ? inv.updNumber || inv.invoiceNumber : inv.invoiceNumber
                          }
                          onBlur={(e) => {
                            const next = e.target.value.trim();
                            if (next && next !== inv.invoiceNumber) saveInvoiceMeta(inv.id, { invoiceNumber: next });
                          }}
                          title="Номер документа"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className="mb-1 w-full min-w-[160px] rounded-lg border border-border bg-surface px-1.5 py-1 text-xs font-medium"
                          defaultValue={
                            inv.customTitle || DOCUMENT_KIND_LABELS[inv.documentKind || "invoice"] || inv.documentKind
                          }
                          onBlur={(e) => {
                            const next = e.target.value.trim();
                            const prev =
                              inv.customTitle ||
                              DOCUMENT_KIND_LABELS[inv.documentKind || "invoice"] ||
                              inv.documentKind ||
                              "";
                            if (next && next !== prev) saveInvoiceMeta(inv.id, { customTitle: next });
                          }}
                          title="Название документа"
                        />
                        {inv.status === "cancelled" && <div className="text-xs text-red-600">Аннулирован</div>}
                        {inv.markedForDeletion && (
                          <div className="text-xs font-medium text-red-600">Помечен на удаление</div>
                        )}
                        {inv.description && (
                          <div className="max-w-[280px] text-[11px] text-muted-foreground">{inv.description}</div>
                        )}
                      </td>
                      <td className="px-2 py-2">{inv.counterpartyName || customerName || "—"}</td>
                      <td className="px-2 py-2 whitespace-nowrap">{formatCurrency(inv.amount)}</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {inv.vatRate == null ? (
                          <span className="text-muted-foreground">Без НДС</span>
                        ) : (
                          <>
                            {formatCurrency(inv.vatAmount)}
                            <div className="text-[11px] text-muted-foreground">в т.ч. {inv.vatRate}%</div>
                          </>
                        )}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">{formatDate(inv.dueDate)}</td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {rowState ? (
                          <span className={`font-medium ${PAYMENT_STATE_TONES[rowState]}`}>
                            {PAYMENT_STATE_LABELS[rowState]}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        <select
                          className="rounded-lg border border-border bg-surface px-1.5 py-1 text-xs"
                          value={inv.edoStatus || "draft"}
                          onChange={(e) => setEdo(inv.id, e.target.value)}
                        >
                          {EDO_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-muted-foreground">Не выгружено</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap gap-1">
                          <a
                            href={`/api/finance/invoices/${inv.id}/pdf?inline=1`}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-lg border border-border px-2 py-1 text-xs"
                          >
                            Открыть
                          </a>
                          <button
                            type="button"
                            className="rounded-lg border border-border px-2 py-1 text-xs"
                            onClick={() => openEditDocument(inv.id)}
                          >
                            Редактировать
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-border px-2 py-1 text-xs"
                            onClick={() => printInvoice(inv.id)}
                          >
                            Печать
                          </button>
                          <a
                            href={`mailto:${customerEmail || ""}?subject=${encodeURIComponent(
                              `${DOCUMENT_KIND_LABELS[inv.documentKind || "invoice"]} ${inv.invoiceNumber}`
                            )}&body=${encodeURIComponent(
                              `${DOCUMENT_KIND_LABELS[inv.documentKind || "invoice"]} ${inv.invoiceNumber} на ${formatCurrency(inv.amount)}`
                            )}`}
                            className="rounded-lg border border-border px-2 py-1 text-xs"
                          >
                            e-mail
                          </a>
                          {inv.status !== "cancelled" && (
                            <button
                              type="button"
                              className="rounded-lg border border-red-300 px-2 py-1 text-xs text-red-600"
                              onClick={() => cancelInvoice(inv.id)}
                            >
                              Аннулировать
                            </button>
                          )}
                          {inv.status !== "cancelled" && !inv.markedForDeletion && (
                            <button
                              type="button"
                              className="rounded-lg border border-red-300 px-2 py-1 text-xs text-red-600"
                              onClick={() => markInvoiceDeletion(inv.id)}
                            >
                              Пометить на удаление
                            </button>
                          )}
                          {inv.markedForDeletion && (
                            <button
                              type="button"
                              className="rounded-lg border border-emerald-300 px-2 py-1 text-xs text-emerald-700"
                              onClick={() => unmarkInvoiceDeletion(inv.id)}
                            >
                              Снять пометку
                            </button>
                          )}
                          {canHardDelete && (
                            <button
                              type="button"
                              className="rounded-lg border border-red-300 px-2 py-1 text-xs text-red-600"
                              onClick={() => deleteInvoice(inv.id)}
                            >
                              Удалить
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <DialogModal open={docOpen} onClose={() => setDocOpen(false)} title="Сформировать документы по заявке" width={560}>
        <div className="space-y-3">
          <div>
            <div className="mb-1.5 text-sm font-medium text-foreground/80">Что выписать?</div>
            <div className="space-y-1.5">
              {OUTGOING_DOCUMENT_KINDS.map((kind) => {
                const blocked = kind.vatOnly && !hasVat;
                return (
                  <label
                    key={kind.value}
                    className={`flex items-center gap-2 text-sm ${blocked ? "text-muted-foreground" : ""}`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedKinds.includes(kind.value)}
                      disabled={blocked}
                      onChange={(e) =>
                        setSelectedKinds((prev) =>
                          e.target.checked ? [...prev, kind.value] : prev.filter((v) => v !== kind.value)
                        )
                      }
                    />
                    {kind.label}
                    {blocked && <span className="text-[11px]">— только для формы оплаты с НДС</span>}
                  </label>
                );
              })}
            </div>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              Можно выписать один документ или сразу комплект. Связка: заявка → счёт → акт → УПД / счёт-фактура, данные
              берутся из заявки.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground/80">Дата документов</label>
              <BrandDatePicker value={docForm.date} onChange={(v) => setDocForm((p) => ({ ...p, date: v }))} />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground/80">Срок оплаты</label>
              <BrandDatePicker value={docForm.dueDate} onChange={(v) => setDocForm((p) => ({ ...p, dueDate: v }))} />
            </div>
            <Input label="Заказчик" value={customerName} readOnly />
            <Input
              label="Сумма"
              value={docForm.amount}
              onChange={(e) => setDocForm((p) => ({ ...p, amount: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }))}
            />
            <Input
              label="Номер документа"
              placeholder="Автоматически"
              value={docForm.invoiceNumber}
              onChange={(e) => setDocForm((p) => ({ ...p, invoiceNumber: e.target.value }))}
            />
            <Input
              label="Название"
              placeholder="По типу документа"
              value={docForm.customTitle}
              onChange={(e) => setDocForm((p) => ({ ...p, customTitle: e.target.value }))}
            />
          </div>

          <div className="rounded-xl border border-border bg-surface-hover p-3 text-xs">
            <div className="font-medium">Наименование услуги</div>
            <p className="mt-1 break-words">
              {serviceDescription || "Появится после сохранения заявки"}
            </p>
            <div className="mt-2 text-muted-foreground">
              {vatRate == null
                ? "Без НДС — ставка взята из формы оплаты заявки"
                : `НДС ${vatRate}% в том числе: ${formatCurrency(extractVatAmount(Number(docForm.amount || rateAmount) || 0, vatRate))}`}
            </div>
            <p className="mt-1 text-muted-foreground">
              Одна и та же строка попадёт в счёт, акт, УПД, счёт-фактуру и печатную форму.
            </p>
          </div>

          {serviceWarnings.length > 0 && (
            <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <ul className="space-y-1">
                {serviceWarnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
                <li className="font-medium">Заполните данные на вкладке «Основное» и сохраните заявку.</li>
              </ul>
            </div>
          )}

          <Textarea
            label="Комментарий к документам"
            rows={2}
            value={docForm.comment}
            onChange={(e) => setDocForm((p) => ({ ...p, comment: e.target.value }))}
          />

          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={saving || !selectedKinds.length || !tripId}
              onClick={() => startDocumentKit(selectedKinds)}
            >
              {saving ? "Формирование…" : "Сформировать"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDocOpen(false)}>
              Отмена
            </Button>
          </div>
        </div>
      </DialogModal>

      <DialogModal
        open={docEditorOpen}
        onClose={() => { setPendingKit([]); closeDocumentEditor(); }}
        title={editingDocId ? "Редактирование документа" : "Создание документа"}
        width={880}
        footer={
          <>
            <Button type="button" size="sm" variant="ghost" onClick={() => { setPendingKit([]); closeDocumentEditor(); }}>
              Отмена
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={!tripId || !docEditorForm || previewing || saving || docEditorLoading}
              onClick={previewDocument}
            >
              {previewing ? "Предпросмотр…" : "Предпросмотр"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!tripId || !docEditorForm || saving || previewing || docEditorLoading}
              onClick={saveDocumentEditor}
            >
              {saving ? "Сохранение…" : editingDocId ? "Сохранить" : "Создать документ"}
            </Button>
          </>
        }
      >
        {!docEditorForm ? (
          <p className="text-sm text-muted-foreground">Загрузка полей документа…</p>
        ) : (
          <div className="space-y-2">
            {error && <p className="text-sm text-red-600">{error}</p>}
            {docEditorLoading && (
              <p className="text-xs text-muted-foreground">Обновляем данные из заявки…</p>
            )}
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground/80">Дата документа</label>
                <BrandDatePicker
                  value={docEditorForm.documentDate}
                  onChange={(v) => setDocEditorForm((p) => (p ? { ...p, documentDate: v } : p))}
                />
              </div>
              <Input
                label="Номер"
                placeholder="Автоматически"
                className="px-3 py-1.5"
                value={docEditorForm.documentNumber}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, documentNumber: e.target.value } : p))}
              />
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground/80">Срок оплаты</label>
                <BrandDatePicker
                  value={docEditorForm.dueDate}
                  onChange={(v) => setDocEditorForm((p) => (p ? { ...p, dueDate: v } : p))}
                />
              </div>
              <Input
                label="Заказчик"
                className="px-3 py-1.5"
                value={docEditorForm.customerName}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, customerName: e.target.value } : p))}
              />
              <Input
                label="ИНН заказчика"
                className="px-3 py-1.5"
                value={docEditorForm.customerInn}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, customerInn: e.target.value } : p))}
              />
              <Input
                label="КПП заказчика"
                className="px-3 py-1.5"
                value={docEditorForm.customerKpp}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, customerKpp: e.target.value } : p))}
              />
              <Input
                label="Договор / основание"
                className="px-3 py-1.5"
                value={docEditorForm.contractBasis}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, contractBasis: e.target.value } : p))}
              />
              <div className="sm:col-span-2">
                <Input
                  label="Адрес заказчика"
                  className="px-3 py-1.5"
                  value={docEditorForm.customerAddress}
                  onChange={(e) => setDocEditorForm((p) => (p ? { ...p, customerAddress: e.target.value } : p))}
                />
              </div>
            </div>
            <Textarea
              label="Наименование услуги"
              rows={2}
              className="min-h-[48px] px-3 py-1.5"
              value={docEditorForm.serviceName}
              onChange={(e) => setDocEditorForm((p) => (p ? { ...p, serviceName: e.target.value } : p))}
            />
            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                label="Маршрут"
                className="px-3 py-1.5"
                value={docEditorForm.route}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, route: e.target.value } : p))}
              />
              <Input
                label="Автомобиль"
                className="px-3 py-1.5"
                value={docEditorForm.vehicle}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, vehicle: e.target.value } : p))}
              />
              <Input
                label="Водитель"
                className="px-3 py-1.5"
                value={docEditorForm.driver}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, driver: e.target.value } : p))}
              />
              <Input
                label="Контейнер"
                className="px-3 py-1.5"
                value={docEditorForm.containerNumber}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, containerNumber: e.target.value } : p))}
              />
              <Input
                label="Количество"
                className="px-3 py-1.5"
                value={docEditorForm.quantity}
                onChange={(e) =>
                  setDocEditorForm((p) =>
                    p ? patchDocumentForm(p, { quantity: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }) : p
                  )
                }
              />
              <Input
                label="Единица измерения"
                className="px-3 py-1.5"
                value={docEditorForm.unit}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, unit: e.target.value } : p))}
              />
              <Input
                label="Цена"
                className="px-3 py-1.5"
                value={docEditorForm.price}
                onChange={(e) =>
                  setDocEditorForm((p) =>
                    p ? patchDocumentForm(p, { price: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }) : p
                  )
                }
              />
              <Input
                label="Сумма"
                className="px-3 py-1.5"
                value={docEditorForm.amount}
                onChange={(e) =>
                  setDocEditorForm((p) =>
                    p ? patchDocumentForm(p, { amount: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }) : p
                  )
                }
              />
              <Select
                label="Ставка НДС"
                options={VAT_RATE_OPTIONS}
                value={docEditorForm.vatRate}
                onChange={(e) => setDocEditorForm((p) => (p ? patchDocumentForm(p, { vatRate: e.target.value }) : p))}
              />
              <Input
                label="Сумма НДС"
                className="px-3 py-1.5"
                value={docEditorForm.vatAmount}
                onChange={(e) =>
                  setDocEditorForm((p) =>
                    p ? { ...p, vatAmount: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") } : p
                  )
                }
              />
              <Input
                label="Итого"
                className="px-3 py-1.5"
                value={docEditorForm.total}
                onChange={(e) =>
                  setDocEditorForm((p) =>
                    p ? patchDocumentForm(p, { total: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }) : p
                  )
                }
              />
              <Input
                label="Комментарий"
                className="px-3 py-1.5"
                value={docEditorForm.comment}
                onChange={(e) => setDocEditorForm((p) => (p ? { ...p, comment: e.target.value } : p))}
              />
            </div>

            {isActKind(docEditorForm.documentKind) && (
              <div className="grid gap-2 sm:grid-cols-2">
                <Input
                  label="Период оказания услуг"
                  className="px-3 py-1.5"
                  value={docEditorForm.servicePeriod}
                  onChange={(e) => setDocEditorForm((p) => (p ? { ...p, servicePeriod: e.target.value } : p))}
                />
                <Input
                  label="Содержание работ"
                  className="px-3 py-1.5"
                  value={docEditorForm.workContent}
                  onChange={(e) => setDocEditorForm((p) => (p ? { ...p, workContent: e.target.value } : p))}
                />
              </div>
            )}

            {docEditorWarnings.length > 0 && (
              <div className="flex gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
                <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                <ul className="space-y-1">
                  {docEditorWarnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </DialogModal>

      <Card title="Взаиморасчёты">
        <div className="mb-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground/80">Оплатить до *</label>
            <BrandDatePicker
              value={clientDueDate}
              onChange={persistDueDate}
              className="w-full"
              inputClassName="w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
            />
          </div>
          <div>
            <div className="text-xs text-muted-foreground">Дата полной оплаты</div>
            <div className="mt-1 text-sm font-medium">{clientPaidAt ? formatDate(clientPaidAt) : "—"}</div>
          </div>
        </div>
        {canManageFinance && (
          <div className="mb-3 flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={!tripId} onClick={openNewPayment}>
              Создать оплату от Заказчика
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              disabled={!selectedPaymentId}
              onClick={() => selectedPaymentId && removePayment(selectedPaymentId)}
            >
              Удалить оплату от Заказчика
            </Button>
          </div>
        )}
        <DialogModal
          open={payOpen && canManageFinance}
          onClose={() => {
            setPayOpen(false);
            setEditingId(null);
            setPayFile(null);
          }}
          title={editingId ? "Изменить оплату от Заказчика" : "Создать оплату от Заказчика"}
          width={440}
        >
          <div className="space-y-3">
            <DateInput
              label="Дата оплаты *"
              value={payForm.paidAt}
              onChange={(e) => setPayForm((p) => ({ ...p, paidAt: e.target.value }))}
            />
            <Input
              label="Сумма *"
              value={payForm.amount}
              onChange={(e) => setPayForm((p) => ({ ...p, amount: e.target.value.replace(/[^\d.,]/g, "").replace(",", ".") }))}
            />
            <p className="text-xs text-muted-foreground">
              Сумма подставляется автоматически (остаток долга). Можно исправить, если оплатили частично.
            </p>
            <Select
              label="Форма оплаты"
              options={PAYMENT_METHOD_OPTIONS}
              value={payForm.method}
              onChange={(e) => setPayForm((p) => ({ ...p, method: e.target.value }))}
            />
            <Input
              label="Плательщик"
              value={payForm.payerName}
              onChange={(e) => setPayForm((p) => ({ ...p, payerName: e.target.value }))}
            />
            <p className="text-xs text-muted-foreground">
              В системе фиксируется дата и сотрудник, который проставил оплату.
            </p>
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={saving} onClick={addPayment}>
                Сохранить
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  setPayOpen(false);
                  setEditingId(null);
                  setPayFile(null);
                }}
              >
                Отмена
              </Button>
            </div>
          </div>
        </DialogModal>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-2 py-2">№</th>
                <th className="px-2 py-2">Дата</th>
                <th className="px-2 py-2">Плательщик</th>
                <th className="px-2 py-2">Сумма</th>
                <th className="px-2 py-2">Форма</th>
                <th className="px-2 py-2">Кто проставил</th>
                <th className="px-2 py-2">Действия</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-2 py-4 text-muted-foreground">
                    Поступлений пока нет
                  </td>
                </tr>
              ) : (
                payments.map((p, idx) => (
                  <tr
                    key={p.id}
                    className={`border-b border-border/60 cursor-pointer ${selectedPaymentId === p.id ? "bg-brand/10" : ""}`}
                    onClick={() => setSelectedPaymentId(p.id)}
                  >
                    <td className="px-2 py-2 font-medium">{p.documentNumber || idx + 1}</td>
                    <td className="px-2 py-2">{formatDate(p.paidAt)}</td>
                    <td className="px-2 py-2">{p.payerName || customerName || "—"}</td>
                    <td className="px-2 py-2">{formatCurrency(p.amountKopecks / 100)}</td>
                    <td className="px-2 py-2">{methodLabel[p.method] || p.method}</td>
                    <td className="px-2 py-2">{p.createdBy?.fullName || p.changes?.[0]?.actor?.fullName || "—"}</td>
                    <td className="px-2 py-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="text-xs text-brand"
                          onClick={() => setHistoryId(historyId === p.id ? null : p.id)}
                        >
                          Открыть
                        </button>
                        {canManageFinance && (
                          <button type="button" className="text-xs text-brand" onClick={() => openPayment(p)}>
                            Изменить
                          </button>
                        )}
                        {p.fileName && (
                          <a
                            href={`/api/finance/payments/${p.id}/file`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs text-brand"
                          >
                            Файл
                          </a>
                        )}
                        {canManageFinance && (
                          <button type="button" className="text-xs text-red-600" onClick={() => removePayment(p.id)}>
                            Удалить
                          </button>
                        )}
                      </div>
                      {historyId === p.id && (
                        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {(p.changes || []).map((c) => (
                            <li key={c.id}>
                              {new Date(c.createdAt).toLocaleString("ru-RU")} · {c.actor?.fullName || "—"} · {c.action}
                            </li>
                          ))}
                          {!p.changes?.length && <li>История пуста</li>}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
