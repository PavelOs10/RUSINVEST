/**
 * Кабинет заявки на лизинг (ТЗ «Заявки на лизинг»).
 * Статусы, этапы, комплект документов и сериализация живут здесь,
 * чтобы UI и API не расходились.
 */

export const LEASING_APP_NUMBER_PREFIX = "ЛЗ";

export const LEASING_APP_STATUSES = [
  { value: "draft", label: "Черновик", tab: "active" as const, tone: "draft" },
  { value: "in_review", label: "На проверке", tab: "active" as const, tone: "under_review" },
  { value: "needs_docs", label: "Нужны документы", tab: "active" as const, tone: "docs_pending" },
  { value: "sent_to_partners", label: "Направлена партнёрам", tab: "active" as const, tone: "published" },
  { value: "offers_received", label: "Получены предложения", tab: "active" as const, tone: "accepted" },
  { value: "offer_selected", label: "Предложение выбрано", tab: "active" as const, tone: "assigned" },
  { value: "contract_in_progress", label: "Договор оформляется", tab: "active" as const, tone: "in_progress" },
  { value: "vehicle_preparing", label: "Техника готовится к выдаче", tab: "active" as const, tone: "verified" },
  { value: "completed", label: "Завершена", tab: "completed" as const, tone: "completed" },
  { value: "cancelled", label: "Отменена", tab: "cancelled" as const, tone: "cancelled" },
] as const;

export type LeasingAppStatus = (typeof LEASING_APP_STATUSES)[number]["value"];
export type LeasingAppTab = "active" | "completed" | "cancelled";

export const LEASING_APP_TABS: { id: LeasingAppTab; label: string }[] = [
  { id: "active", label: "Активные" },
  { id: "completed", label: "Завершённые" },
  { id: "cancelled", label: "Отменённые" },
];

export const LEASING_TIMELINE = [
  { id: "created", label: "Заявка создана" },
  { id: "docs_checked", label: "Документы проверены" },
  { id: "sent_to_partners", label: "Отправлена партнёрам" },
  { id: "offers_received", label: "Получены предложения" },
  { id: "offer_selected", label: "Предложение выбрано" },
  { id: "contract_signed", label: "Договор подписан" },
  { id: "vehicle_delivered", label: "Техника передана" },
] as const;

export type LeasingTimelineStage = (typeof LEASING_TIMELINE)[number]["id"];

export const LEASING_DOC_KIT = [
  { docType: "charter", title: "Устав / учредительные документы" },
  { docType: "inn_certificate", title: "Свидетельство ИНН / лист записи ЕГРЮЛ" },
  { docType: "bank_details", title: "Карточка предприятия и реквизиты" },
  { docType: "financials", title: "Бухгалтерская отчётность" },
  { docType: "ceo_passport", title: "Паспорт руководителя" },
  { docType: "pdn_consent", title: "Согласие на обработку персональных данных" },
] as const;

export const LEASING_DOC_STATUSES = [
  { value: "accepted", label: "Принято" },
  { value: "under_review", label: "На проверке" },
  { value: "uploaded", label: "Загружен" },
  { value: "required", label: "Нужно загрузить" },
] as const;

const STATUS_REACHED: Record<LeasingAppStatus, LeasingTimelineStage[]> = {
  draft: ["created"],
  in_review: ["created"],
  needs_docs: ["created"],
  sent_to_partners: ["created", "docs_checked", "sent_to_partners"],
  offers_received: ["created", "docs_checked", "sent_to_partners", "offers_received"],
  offer_selected: ["created", "docs_checked", "sent_to_partners", "offers_received", "offer_selected"],
  contract_in_progress: ["created", "docs_checked", "sent_to_partners", "offers_received", "offer_selected"],
  vehicle_preparing: [
    "created",
    "docs_checked",
    "sent_to_partners",
    "offers_received",
    "offer_selected",
    "contract_signed",
  ],
  completed: [
    "created",
    "docs_checked",
    "sent_to_partners",
    "offers_received",
    "offer_selected",
    "contract_signed",
    "vehicle_delivered",
  ],
  cancelled: ["created"],
};

const STATUS_CURRENT: Record<LeasingAppStatus, LeasingTimelineStage | null> = {
  draft: "created",
  in_review: "created",
  needs_docs: "created",
  sent_to_partners: "sent_to_partners",
  offers_received: "offers_received",
  offer_selected: "offer_selected",
  contract_in_progress: "contract_signed",
  vehicle_preparing: "vehicle_delivered",
  completed: "vehicle_delivered",
  cancelled: null,
};

export function isLeasingAppStatus(v: string): v is LeasingAppStatus {
  return LEASING_APP_STATUSES.some((s) => s.value === v);
}

export function leasingAppStatusMeta(status: string) {
  return LEASING_APP_STATUSES.find((s) => s.value === status) ?? LEASING_APP_STATUSES[1];
}

export function leasingAppStatusLabel(status: string) {
  return leasingAppStatusMeta(status).label;
}

export function leasingAppTab(status: string): LeasingAppTab {
  return leasingAppStatusMeta(status).tab;
}

export function formatLeasingAppNumber(seq: number) {
  return `${LEASING_APP_NUMBER_PREFIX}-${String(seq).padStart(3, "0")}`;
}

export function parseLeasingAppSeq(number: string) {
  const m = number.match(/^ЛЗ-(\d+)$/);
  return m ? Number(m[1]) : 0;
}

export type TimelineEvent = { stage: string; occurredAt: string | Date };

export type TimelineNode = {
  id: LeasingTimelineStage;
  label: string;
  state: "done" | "current" | "upcoming";
  occurredAt: string | null;
};

export function buildLeasingTimeline(status: string, events: TimelineEvent[]): TimelineNode[] {
  const st = isLeasingAppStatus(status) ? status : "in_review";
  const reached = new Set<string>(STATUS_REACHED[st]);
  for (const ev of events) reached.add(ev.stage);
  const current = STATUS_CURRENT[st];
  const byStage = new Map(events.map((e) => [e.stage, e.occurredAt]));

  return LEASING_TIMELINE.map((step) => {
    const raw = byStage.get(step.id);
    const occurredAt = raw ? (typeof raw === "string" ? raw : raw.toISOString()) : null;
    let state: TimelineNode["state"] = "upcoming";
    if (st === "completed" || reached.has(step.id)) state = "done";
    if (current === step.id && st !== "completed") state = "current";
    if (st === "cancelled" && !reached.has(step.id) && !byStage.has(step.id)) state = "upcoming";
    return { ...step, state, occurredAt };
  });
}

export function stagesImpliedByStatus(status: string): LeasingTimelineStage[] {
  const st = isLeasingAppStatus(status) ? status : "in_review";
  return [...STATUS_REACHED[st]];
}

export function leasingDocStatusLabel(status: string) {
  return LEASING_DOC_STATUSES.find((s) => s.value === status)?.label ?? status;
}

export const PROFILE_DOC_MAP: { docType: string; matchTypes: string[]; titleIncludes?: string[] }[] = [
  { docType: "ceo_passport", matchTypes: ["identity_scan"] },
  { docType: "financials", matchTypes: ["invoice", "act", "upd"] },
  { docType: "charter", matchTypes: ["other"], titleIncludes: ["устав", "учредит"] },
  { docType: "inn_certificate", matchTypes: ["other"], titleIncludes: ["инн", "егрюл", "огрн"] },
  { docType: "bank_details", matchTypes: ["other"], titleIncludes: ["реквизит", "карт"] },
];

export function matchProfileDocument(
  doc: { documentType: string; title?: string | null; verificationStatus?: string | null }
): string | null {
  const title = (doc.title || "").toLowerCase();
  for (const rule of PROFILE_DOC_MAP) {
    if (!rule.matchTypes.includes(doc.documentType)) continue;
    if (rule.titleIncludes?.length) {
      if (!title || !rule.titleIncludes.some((k) => title.includes(k))) continue;
    }
    return rule.docType;
  }
  return null;
}

export function isProfileDocFresh(status?: string | null) {
  return status === "approved" || status === "uploaded" || status === "under_review";
}

export type SerializedLeasingQuote = {
  id: string;
  sourceType: string;
  partnerId: string | null;
  partnerName: string;
  externalId: string | null;
  lastSyncedAt: string | null;
  advancePct: number;
  termMonths: number;
  monthlyPayment: number;
  totalPayments: number | null;
  appreciationPct: number | null;
  buyoutPayment: number | null;
  insuranceAnnual: number | null;
  commissions: number | null;
  guarantors: string | null;
  approvalDays: number | null;
  extraConditions: string | null;
  validUntil: string | null;
  isSelected: boolean;
  createdAt: string;
};

export type SerializedLeasingDocument = {
  id: string;
  docType: string;
  title: string;
  status: string;
  fileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  origin: string;
  requiredByPartner: boolean;
  requestedNote: string | null;
  uploadedAt: string | null;
  hasFile: boolean;
};

export type SerializedLeasingMessage = {
  id: string;
  authorRole: string;
  authorName: string;
  body: string;
  fileName: string | null;
  hasFile: boolean;
  createdAt: string;
};

export type SerializedLeasingApplication = {
  id: string;
  number: string;
  sourceKind: string;
  status: string;
  statusLabel: string;
  tab: LeasingAppTab;
  leasingOfferId: string | null;
  vehicleTitle: string;
  vehicleBrand: string | null;
  vehicleModel: string | null;
  vehicleYear: number | null;
  vehicleKind: string | null;
  vehicleSku: string | null;
  vehicleImageUrl: string | null;
  vehiclePrice: number | null;
  dealerName: string | null;
  hasDealerOffer: boolean;
  dealerOfferFileName: string | null;
  quantity: number;
  city: string | null;
  advancePct: number | null;
  termMonths: number | null;
  desiredPayment: number | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  selectedQuoteId: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  quotesCount: number;
  docsReady: number;
  docsTotal: number;
  missingDocs: { id: string; title: string; requestedNote: string | null }[];
  timeline: TimelineNode[];
  quotes: SerializedLeasingQuote[];
  documents: SerializedLeasingDocument[];
  messages: SerializedLeasingMessage[];
};

export const LEASING_COMPARE_FIELDS: {
  key: keyof SerializedLeasingQuote | "partnerName";
  label: string;
  kind: "money" | "pct" | "text" | "months" | "days";
}[] = [
  { key: "partnerName", label: "Лизинговая компания", kind: "text" },
  { key: "advancePct", label: "Аванс", kind: "pct" },
  { key: "termMonths", label: "Срок", kind: "months" },
  { key: "monthlyPayment", label: "Ежемесячный платёж", kind: "money" },
  { key: "totalPayments", label: "Общая сумма выплат", kind: "money" },
  { key: "appreciationPct", label: "Удорожание", kind: "pct" },
  { key: "buyoutPayment", label: "Выкупной платёж", kind: "money" },
  { key: "insuranceAnnual", label: "Страхование / год", kind: "money" },
  { key: "commissions", label: "Комиссии", kind: "money" },
  { key: "guarantors", label: "Поручители / обеспечение", kind: "text" },
  { key: "approvalDays", label: "Срок одобрения", kind: "days" },
];
