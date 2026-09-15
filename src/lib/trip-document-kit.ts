import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";

export const PLATFORM_REQUIRED_DOC_TYPES = ["transport_note", "empty_return_doc", "power_of_attorney"] as const;

const KIT_ALLOWED_TYPES = new Set([
  "order_request",
  "transport_note",
  "ttn",
  "cmr",
  "empty_pickup_doc",
  "empty_return_doc",
  "vgm",
  "container_inspection_act",
  "waybill",
  "power_of_attorney",
  "other",
  "bill_of_lading",
  "pod",
  "eir",
]);

export const TRIP_KIT_STATUSES = [
  "not_uploaded",
  "incomplete",
  "under_review",
  "needs_correction",
  "confirmed",
] as const;

export type TripKitStatus = (typeof TRIP_KIT_STATUSES)[number];

export const TRIP_KIT_STATUS_LABELS: Record<TripKitStatus, string> = {
  not_uploaded: "Документы не загружены",
  incomplete: "Комплект неполный",
  under_review: "На проверке",
  needs_correction: "Требуется исправление",
  confirmed: "Комплект подтверждён",
};

export const DOC_SLOT_STATUS_LABELS: Record<string, string> = {
  awaiting_upload: "Ожидает загрузки",
  under_review: "На проверке",
  uploaded: "На проверке",
  approved: "Подтверждён",
  rejected: "Отклонён",
  replacement_required: "Требуется исправление",
  not_required: "Не требуется",
  missing: "Ожидает загрузки",
};

export const ORIGINAL_STATUS_OPTIONS = [
  { value: "scan_received", label: "Скан получен" },
  { value: "original_sent", label: "Оригинал отправлен" },
  { value: "original_received", label: "Оригинал получен" },
] as const;

export const DOC_TYPE_FILE_CODES: Record<string, string> = {
  ttn: "TTN",
  transport_note: "TN",
  empty_return_doc: "EMPTY_TTN",
  empty_pickup_doc: "EMPTY_PICKUP",
  cmr: "CMR",
  bill_of_lading: "BOL",
  power_of_attorney: "POA",
  waybill: "WAYBILL",
  vgm: "VGM",
  container_inspection_act: "INSPECT",
  order_request: "ORDER",
  pod: "POD",
  eir: "EIR",
  other: "EXTRA",
};

export type KitOrderInput = {
  orderSource?: string | null;
  linkedPlatformOrderId?: string | null;
  requiredDocumentTypes?: string[] | null;
  optionalDocumentTypes?: string[] | null;
  orderDirection?: string | null;
  pickupType?: string | null;
  returnContainerRequired?: boolean | null;
  specialRequirements?: string | null;
  customsRegime?: string | null;
};

export type DocumentKit = {
  required: string[];
  optional: string[];
};

export const FINANCIAL_READINESS = ["not_ready", "ready_for_invoice", "invoice_created", "upd_created"] as const;
export type FinancialReadiness = (typeof FINANCIAL_READINESS)[number];

export const FINANCIAL_READINESS_LABELS: Record<FinancialReadiness, string> = {
  not_ready: "Не готов",
  ready_for_invoice: "Готов к счёту/УПД",
  invoice_created: "Счёт создан",
  upd_created: "УПД создан",
};

export const ORIGINAL_STATE_OPTIONS = [
  { value: "not_required", label: "Не требуется" },
  { value: "required", label: "Требуется" },
  { value: "original_sent", label: "Отправлен" },
  { value: "original_received", label: "Получен" },
] as const;

export type OriginalState = (typeof ORIGINAL_STATE_OPTIONS)[number]["value"];

const ORIGINAL_BY_DEFAULT = new Set(["ttn", "cmr", "transport_note"]);

export type KitDoc = {
  id?: string;
  documentType: string;
  verificationStatus?: string | null;
  documentNumber?: string | null;
  title?: string | null;
  fileName?: string | null;
  reviewComment?: string | null;
  uploadedAt?: string | Date | null;
  version?: number | null;
  originalStatus?: string | null;
  copyKind?: string | null;
  originalRequired?: boolean | null;
  superseded?: boolean;
  markedForDeletion?: boolean | null;
};

export type KitSlot = {
  type: string;
  label: string;
  required: boolean;
  originalRequired: boolean;
  status: string;
  statusLabel: string;
  doc: KitDoc | null;
  versions: KitDoc[];
};

export type TripNextAction = {
  label: string;
  dueAt: Date | string | null;
  dueLabel: string | null;
  overdueLabel: string | null;
  owner: string;
};

export type TripKitSummary = {
  required: string[];
  optional: string[];
  ready: number;
  total: number;
  kitStatus: TripKitStatus;
  kitStatusLabel: string;
  completeness: string;
  kitCount: string;
  confirmedAt?: string | Date | null;
  slots: KitSlot[];
  overdueHours: number;
  overdueLabel: string | null;
  attention: boolean;
  financeReady: boolean;
  originalState: OriginalState;
  nextAction: TripNextAction;
};

function unique(types: string[]) {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const type of types) {
    if (!type || seen.has(type) || !KIT_ALLOWED_TYPES.has(type)) continue;
    seen.add(type);
    result.push(type);
  }
  return result;
}

export function archiveTypeLabel(value: string) {
  return DOCUMENT_TYPE_LABELS[value] || value;
}

/** Автокомплект по типу перевозки, направлению, таре и требованиям заказчика. */
export function autoDocumentKit(order: KitOrderInput): DocumentKit {
  const required: string[] = [];
  const optional: string[] = [];
  const platform = order.orderSource === "platform" || Boolean(order.linkedPlatformOrderId);
  const isExport = order.orderDirection === "export_backhaul";

  if (isExport) {
    required.push("cmr");
    optional.push("ttn");
  } else {
    required.push("ttn");
    optional.push("cmr");
  }

  if (platform) {
    for (const type of PLATFORM_REQUIRED_DOC_TYPES) {
      if (!required.includes(type)) required.push(type);
    }
  }

  if (order.returnContainerRequired) {
    if (!required.includes("empty_return_doc")) required.push("empty_return_doc");
  } else {
    optional.push("empty_return_doc");
  }

  if (order.pickupType === "terminal" || order.pickupType === "port") {
    optional.push("empty_pickup_doc", "eir");
  }

  optional.push("bill_of_lading", "vgm", "container_inspection_act", "waybill");

  if (order.specialRequirements?.trim()) {
    required.push("other");
  } else {
    optional.push("other");
  }

  const req = unique(required);
  const opt = unique(optional).filter((t) => !req.includes(t));
  return { required: req, optional: opt };
}

export function resolveDocumentKit(order: KitOrderInput): DocumentKit {
  const auto = autoDocumentKit(order);
  const assigned = unique(order.requiredDocumentTypes || []);
  const storedOptional = unique(order.optionalDocumentTypes || []);
  // Snapshot on Order.requiredDocumentTypes: global rules must not rewrite a stored kit.
  if (assigned.length) {
    return {
      required: assigned,
      optional: unique([...storedOptional, ...auto.optional]).filter((t) => !assigned.includes(t)),
    };
  }
  if (storedOptional.length) {
    return { required: auto.required, optional: storedOptional.filter((t) => !auto.required.includes(t)) };
  }
  return auto;
}

export function completenessLabel(ready: number, total: number) {
  if (!total) return "Нет обязательных";
  return `${ready} из ${total}`;
}

export function kitCountLabel(ready: number, total: number) {
  if (!total) return "—";
  return `${ready} из ${total}`;
}

export function originalRequiredForType(type: string, copyKind?: string | null) {
  if (copyKind === "edo" || copyKind === "scan") return false;
  if (copyKind === "original") return true;
  return ORIGINAL_BY_DEFAULT.has(type);
}

export function computeFinancialReadiness(input: {
  kitStatus: TripKitStatus;
  invoices?: Array<{ documentKind?: string | null; updNumber?: string | null }>;
}): FinancialReadiness {
  const invoices = input.invoices || [];
  const hasUpd = invoices.some((i) => i.documentKind === "upd" || Boolean(i.updNumber));
  const hasInvoice = invoices.some((i) => i.documentKind === "invoice" || (i.documentKind !== "upd" && i.documentKind !== "act"));
  if (hasUpd) return "upd_created";
  if (hasInvoice) return "invoice_created";
  if (input.kitStatus === "confirmed") return "ready_for_invoice";
  return "not_ready";
}

export function shortPersonName(full?: string | null) {
  const parts = (full || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  if (parts.length === 1) return parts[0];
  const initials = parts.slice(1).map((p) => `${p[0]?.toUpperCase() || ""}.`).join("");
  return `${parts[0]} ${initials}`.trim();
}

export function slotStatusForDoc(doc: KitDoc | null | undefined, required: boolean): string {
  if (!doc) return required ? "awaiting_upload" : "not_required";
  if (doc.verificationStatus === "rejected" || doc.verificationStatus === "replacement_required") {
    return doc.verificationStatus;
  }
  if (doc.verificationStatus === "approved") return "approved";
  if (doc.verificationStatus === "under_review" || doc.verificationStatus === "uploaded") return "under_review";
  return doc.verificationStatus || "under_review";
}

export function computeTripKitStatus(docs: KitDoc[], required: string[]): TripKitStatus {
  if (!required.length) {
    if (!docs.length) return "not_uploaded";
    if (docs.some((d) => d.verificationStatus === "rejected" || d.verificationStatus === "replacement_required")) {
      return "needs_correction";
    }
    if (docs.every((d) => d.verificationStatus === "approved")) return "confirmed";
    return "under_review";
  }

  const active = docs.filter((d) => !d.markedForDeletion && !d.superseded);
  const byType = new Map<string, KitDoc[]>();
  for (const doc of active) {
    const list = byType.get(doc.documentType) || [];
    list.push(doc);
    byType.set(doc.documentType, list);
  }

  const latest = (type: string) => {
    const list = byType.get(type) || [];
    return list.sort((a, b) => (b.version || 1) - (a.version || 1))[0];
  };

  const slots = required.map((type) => latest(type));
  const uploaded = slots.filter(Boolean).length;
  if (uploaded === 0) return "not_uploaded";
  if (slots.some((d) => d && (d.verificationStatus === "rejected" || d.verificationStatus === "replacement_required"))) {
    return "needs_correction";
  }
  if (uploaded < required.length) return "incomplete";
  if (slots.every((d) => d && d.verificationStatus === "approved")) return "confirmed";
  return "under_review";
}

export function overdueLabel(overdueHours: number) {
  if (overdueHours <= 0) return null;
  const days = Math.floor(overdueHours / 24);
  const hours = overdueHours % 24;
  if (days >= 1) return `Просрочено на ${days} ${days === 1 ? "день" : days < 5 ? "дня" : "дней"}`;
  return `Просрочено на ${hours} ч`;
}

export function computeTripKit(input: {
  order: KitOrderInput;
  documents: KitDoc[];
  completedAt?: string | Date | null;
  deadlineHours?: number | null;
  now?: Date;
}): TripKitSummary {
  const kit = resolveDocumentKit(input.order);
  const active = input.documents.filter((d) => !d.markedForDeletion && !d.superseded);
  const byType = new Map<string, KitDoc[]>();
  for (const doc of active) {
    const list = byType.get(doc.documentType) || [];
    list.push(doc);
    byType.set(doc.documentType, list);
  }

  const types = unique([...kit.required, ...kit.optional, ...active.map((d) => d.documentType)]);
  const slots: KitSlot[] = types.map((type) => {
    const versions = (byType.get(type) || []).sort((a, b) => (b.version || 1) - (a.version || 1));
    const doc = versions[0] || null;
    const required = kit.required.includes(type);
    const status = slotStatusForDoc(doc, required);
    const originalRequired =
      doc?.originalRequired != null ? Boolean(doc.originalRequired) : required && originalRequiredForType(type, doc?.copyKind);
    return {
      type,
      label: archiveTypeLabel(type),
      required,
      originalRequired,
      status,
      statusLabel: DOC_SLOT_STATUS_LABELS[status] || status,
      doc,
      versions,
    };
  });

  const requiredSlots = slots.filter((s) => s.required);
  const ready = requiredSlots.filter((s) => s.doc && s.doc.verificationStatus !== "rejected" && s.doc.verificationStatus !== "replacement_required").length;
  const kitStatus = computeTripKitStatus(active, kit.required);
  const confirmedAt =
    kitStatus === "confirmed"
      ? requiredSlots
          .map((s) => s.doc?.uploadedAt)
          .filter(Boolean)
          .sort()
          .at(-1) || null
      : null;

  const deadlineHours = input.deadlineHours != null && input.deadlineHours > 0 ? input.deadlineHours : 0;
  let overdueHours = 0;
  if (input.completedAt && kitStatus !== "confirmed" && deadlineHours > 0) {
    const due = new Date(input.completedAt).getTime() + deadlineHours * 3600_000;
    overdueHours = Math.max(0, Math.floor(( (input.now || new Date()).getTime() - due) / 3600_000));
  }

  const originalSlots = slots.filter((s) => s.originalRequired);
  let originalState: OriginalState = "not_required";
  if (originalSlots.length) {
    if (originalSlots.every((s) => s.doc?.originalStatus === "original_received")) originalState = "original_received";
    else if (originalSlots.some((s) => s.doc?.originalStatus === "original_sent")) originalState = "original_sent";
    else originalState = "required";
  }

  const nextAction = computeTripNextAction({
    kitStatus,
    slots,
    overdueLabel: overdueLabel(overdueHours),
    completedAt: input.completedAt,
    deadlineHours,
  });

  return {
    required: kit.required,
    optional: kit.optional,
    ready,
    total: kit.required.length,
    kitStatus,
    kitStatusLabel: TRIP_KIT_STATUS_LABELS[kitStatus],
    completeness: completenessLabel(ready, kit.required.length),
    kitCount: kitCountLabel(ready, kit.required.length),
    confirmedAt,
    slots,
    overdueHours,
    overdueLabel: overdueLabel(overdueHours),
    attention: kitStatus === "needs_correction" || overdueHours > 0,
    financeReady: kitStatus === "confirmed" && kit.required.length > 0,
    originalState,
    nextAction,
  };
}

export function computeTripNextAction(input: {
  kitStatus: TripKitStatus;
  slots: KitSlot[];
  overdueLabel: string | null;
  completedAt?: string | Date | null;
  deadlineHours: number;
  ownerDriver?: string | null;
  finance?: FinancialReadiness;
}): TripNextAction {
  const dueAt =
    input.completedAt && input.deadlineHours > 0
      ? new Date(new Date(input.completedAt).getTime() + input.deadlineHours * 3600_000)
      : null;
  const dueLabel = dueAt
    ? dueAt.getTime() < Date.now()
      ? input.overdueLabel
      : `до ${dueAt.toLocaleDateString("ru-RU")}`
    : null;
  const missing = input.slots.find((s) => s.required && !s.doc);
  const rejected = input.slots.find((s) => s.status === "rejected" || s.status === "replacement_required");
  const originalPending = input.slots.find(
    (s) => s.originalRequired && s.doc && s.doc.originalStatus !== "original_received"
  );

  if (rejected) {
    return {
      label: `Исправить ${rejected.label}`,
      dueAt,
      dueLabel,
      overdueLabel: input.overdueLabel,
      owner: input.ownerDriver || "Перевозчик",
    };
  }
  if (missing) {
    return {
      label: `Загрузить ${missing.label}`,
      dueAt,
      dueLabel,
      overdueLabel: input.overdueLabel,
      owner: input.ownerDriver || "Водитель",
    };
  }
  if (input.kitStatus === "incomplete" || input.kitStatus === "not_uploaded") {
    return {
      label: "Загрузить документ",
      dueAt,
      dueLabel,
      overdueLabel: input.overdueLabel,
      owner: input.ownerDriver || "Водитель",
    };
  }
  if (input.kitStatus === "under_review") {
    return {
      label: "Проверить комплект",
      dueAt,
      dueLabel,
      overdueLabel: input.overdueLabel,
      owner: "РУСИНВЕСТ",
    };
  }
  if (originalPending && input.kitStatus === "confirmed") {
    return {
      label: "Отправить оригиналы",
      dueAt,
      dueLabel,
      overdueLabel: input.overdueLabel,
      owner: "Перевозчик",
    };
  }
  if (input.finance === "upd_created") {
    return { label: "Перейти во Взаиморасчёты", dueAt: null, dueLabel: null, overdueLabel: null, owner: "Перевозчик" };
  }
  if (input.finance === "invoice_created") {
    return { label: "Создать УПД", dueAt: null, dueLabel: null, overdueLabel: null, owner: "Перевозчик" };
  }
  if (input.kitStatus === "confirmed") {
    return { label: "Создать счёт и УПД", dueAt: null, dueLabel: null, overdueLabel: null, owner: "Перевозчик" };
  }
  return {
    label: "Загрузить документ",
    dueAt,
    dueLabel,
    overdueLabel: input.overdueLabel,
    owner: input.ownerDriver || "Водитель",
  };
}

export function canonicalDocumentFileName(input: {
  orderNumber: string;
  documentType: string;
  version?: number;
  ext: string;
}) {
  const code = DOC_TYPE_FILE_CODES[input.documentType] || input.documentType.replace(/[^\w]/g, "").toUpperCase() || "DOC";
  const num = String(input.orderNumber || "RI").replace(/[^\w.-]/g, "");
  const ver = Math.max(1, input.version || 1);
  const ext = input.ext.startsWith(".") ? input.ext.toLowerCase() : `.${input.ext.toLowerCase()}`;
  return `${num}_${code}_v${ver}${ext}`;
}

export function customerNameFromOrder(order: {
  externalCustomerName?: string | null;
  carrierCustomer?: { name?: string | null } | null;
  shipperCompany?: { companyName?: string | null } | null;
}) {
  return order.externalCustomerName?.trim() || order.carrierCustomer?.name?.trim() || order.shipperCompany?.companyName?.trim() || "";
}
