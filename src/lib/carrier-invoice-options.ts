export const KIT_STATUSES = [
  "draft",
  "formed",
  "sent",
  "under_review",
  "needs_correction",
  "accepted",
  "cancelled",
] as const;

export type KitStatus = (typeof KIT_STATUSES)[number];

export const KIT_STATUS_LABELS: Record<KitStatus, string> = {
  draft: "Черновик",
  formed: "Сформирован",
  sent: "Отправлен",
  under_review: "На проверке",
  needs_correction: "Требуется исправление",
  accepted: "Принят",
  cancelled: "Аннулирован",
};

export const TRIP_FINANCE_STATUSES = [
  "ready_to_issue",
  "waiting_docs",
  "docs_under_review",
  "docs_needs_correction",
  "draft",
  "formed",
  "sent",
  "under_review",
  "needs_correction",
  "accepted",
  "cancelled",
  "archived",
] as const;

export type TripFinanceStatus = (typeof TRIP_FINANCE_STATUSES)[number];

export const TRIP_FINANCE_STATUS_LABELS: Record<TripFinanceStatus, string> = {
  ready_to_issue: "К оформлению",
  waiting_docs: "Ждёт документов",
  docs_under_review: "Документы на проверке",
  docs_needs_correction: "Требуется исправление",
  draft: "Черновик",
  formed: "Сформирован",
  sent: "Отправлен",
  under_review: "На проверке",
  needs_correction: "Требуется исправление",
  accepted: "Принят",
  cancelled: "Аннулирован",
  archived: "Архив",
};

export const REJECTION_CODES: Record<string, string> = {
  rate: "Неверная ставка",
  requisites: "Неверные реквизиты",
  date: "Неверная дата",
  trip_link: "Ошибка связи с рейсом",
  other: "Иная причина",
};

export const ACTIVE_KIT_STATUSES: KitStatus[] = [
  "draft",
  "formed",
  "sent",
  "under_review",
  "needs_correction",
  "accepted",
];

export function invoicePdfFileName(orderNumber: string, kind: string, documentNumber: string) {
  const order = String(orderNumber || "RI").replace(/[^\w.-]+/g, "") || "RI";
  const num =
    String(documentNumber || "")
      .replace(/^[^\d]*/, "")
      .replace(/[^\d]/g, "") || documentNumber.replace(/[^\w.-]+/g, "");
  const kindLabel = kind === "upd" ? "УПД" : kind === "act" ? "Акт" : "Счет";
  return `${order}_${kindLabel}_${num || "doc"}.pdf`;
}

export function contentDisposition(fileName: string, inline = false) {
  const ascii = fileName.replace(/[^\w.-]+/g, "_");
  const encoded = encodeURIComponent(fileName);
  return `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
