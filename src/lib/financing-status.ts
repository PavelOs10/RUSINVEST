/**
 * Статусы финансовых заявок.
 *
 * FINANCING_STATUS_LABELS — подписи для системных значений FinancingApplication.status
 * (active | in_review | needs_data | terms_received | approved | rejected | completed |
 * cancelled | archive).
 *
 * FINANCING_STAGE_LABELS — расширенный набор этапов, который хранится в
 * payloadJson.stage и уточняет подпись, не ломая enum-комментарий в схеме.
 */

export const FINANCING_STATUS_LABELS: Record<string, string> = {
  active: "Новая",
  pending: "Новая",
  in_review: "Проверка РУСИНВЕСТ",
  needs_data: "Требуются данные",
  terms_received: "Предложение получено",
  approved: "Одобрена",
  rejected: "Отказана",
  completed: "Средства предоставлены",
  done: "Закрыта",
  cancelled: "Отозвана",
  archive: "Закрыта",
};

export const FINANCING_STAGE_LABELS: Record<string, string> = {
  new: "Новая",
  rusinvest_review: "Проверка РУСИНВЕСТ",
  needs_data: "Требуются данные",
  sent_to_partner: "Передана партнёру",
  partner_review: "На рассмотрении",
  offer_received: "Предложение получено",
  approved: "Одобрена",
  rejected: "Отказана",
  contract_signed: "Договор подписан",
  funds_disbursed: "Средства предоставлены",
  closed: "Закрыта",
  withdrawn: "Отозвана",
};

export function financingStatusLabel(status: string): string {
  return FINANCING_STATUS_LABELS[status] ?? status;
}

/**
 * Подпись этапа заявки: если в payloadJson задан известный stage — он точнее,
 * иначе берём подпись системного статуса.
 */
export function financingStageLabel(status: string, stage?: string | null): string {
  if (stage && FINANCING_STAGE_LABELS[stage]) return FINANCING_STAGE_LABELS[stage];
  return financingStatusLabel(status);
}

export type FinancingStageTone = "new" | "progress" | "success" | "danger" | "muted";

/** Тон бейджа этапа: нейтральный для новой, бордовый для работы, зелёный/красный для итога */
export function financingStageTone(status: string, stage?: string | null): FinancingStageTone {
  const key = stage && FINANCING_STAGE_LABELS[stage] ? stage : status;
  switch (key) {
    case "active":
    case "pending":
    case "new":
      return "new";
    case "approved":
    case "completed":
    case "funds_disbursed":
    case "contract_signed":
      return "success";
    case "rejected":
      return "danger";
    case "cancelled":
    case "withdrawn":
    case "closed":
    case "done":
    case "archive":
      return "muted";
    default:
      return "progress";
  }
}

/** Активные = в работе (включая запрос данных и полученное предложение) */
export const FINANCING_ACTIVE_STATUSES = [
  "active",
  "pending",
  "in_review",
  "needs_data",
  "terms_received",
];

export function financingKindPath(kind: string): string {
  switch (kind) {
    case "express":
      return "/carrier/financing/express";
    case "leasing":
      return "/carrier/financing/leasing-apps";
    case "fleet":
      return "/carrier/financing/leasing";
    case "working_capital":
    case "taxes":
    case "cash_gap":
    case "fuel_repair":
    // kind'ы прошлых версий модуля — ведут на ту же страницу
    case "credit_line":
    case "payroll_gap":
    case "fleet_development":
      return "/carrier/financing/business";
    default:
      return "/carrier/financing";
  }
}
