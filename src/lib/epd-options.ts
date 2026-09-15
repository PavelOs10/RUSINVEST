/**
 * Электронные перевозочные документы (ЭПД).
 *
 * РУСИНВЕСТ не подключается к ГИС ЭПД напрямую: по требованию заказчика обмен
 * идёт только через аккредитованного оператора ИС ЭПД (Контур). Здесь лежат
 * справочники, безопасные для клиента; работа с ключом оператора — в
 * `src/lib/kontur-epd.ts`.
 */

/** Статусы документа ЭПД. `paper` — документ оформлен на бумаге, обмена не было. */
export const EPD_DOCUMENT_STATUSES = [
  "not_created",
  "draft",
  "sent_to_operator",
  "awaiting_signature",
  "signed",
  "completed",
  "revoked",
  "exchange_error",
  "paper",
] as const;

export type EpdDocumentStatus = (typeof EPD_DOCUMENT_STATUSES)[number];

export const EPD_DOCUMENT_STATUS_LABELS: Record<EpdDocumentStatus, string> = {
  not_created: "Не создан",
  draft: "Черновик",
  sent_to_operator: "Отправлен оператору",
  awaiting_signature: "Ожидает подписи",
  signed: "Подписан",
  completed: "Завершён",
  revoked: "Аннулирован",
  exchange_error: "Ошибка обмена",
  paper: "Бумажное оформление",
};

export const EPD_DOCUMENT_STATUS_TONES: Record<EpdDocumentStatus, string> = {
  not_created: "border-border bg-surface-hover text-muted-foreground",
  draft: "border-slate-300 bg-slate-100 text-slate-700",
  sent_to_operator: "border-sky-300 bg-sky-50 text-sky-700",
  awaiting_signature: "border-amber-300 bg-amber-50 text-amber-700",
  signed: "border-emerald-300 bg-emerald-50 text-emerald-700",
  completed: "border-emerald-400 bg-emerald-100 text-emerald-800",
  revoked: "border-slate-300 bg-slate-100 text-slate-500",
  exchange_error: "border-red-300 bg-red-50 text-red-700",
  paper: "border-indigo-300 bg-indigo-50 text-indigo-700",
};

/**
 * Комплект ЭПД по рейсу. `paperDocTypes` — типы из копий документов, наличие
 * которых означает, что документ оформлен на бумаге (а не через оператора).
 */
export const EPD_KIT_ITEMS = [
  {
    value: "e_order",
    label: "Электронная заявка",
    description: "Договор-заявка на перевозку в электронном виде",
    paperDocTypes: ["order_request"] as string[],
  },
  {
    value: "etrn",
    label: "Электронная транспортная накладная (ЭТрН)",
    description: "Титулы грузоотправителя, перевозчика и грузополучателя",
    paperDocTypes: ["transport_note", "ttn", "cmr"] as string[],
  },
  {
    value: "forwarder_order",
    label: "Поручение экспедитору",
    description: "Поручение экспедитору по договору транспортной экспедиции",
    paperDocTypes: [] as string[],
  },
  {
    value: "forwarder_receipt",
    label: "Экспедиторская расписка",
    description: "Расписка экспедитора при приёме груза во владение",
    paperDocTypes: [] as string[],
  },
  {
    value: "warehouse_receipt",
    label: "Складская расписка",
    description: "Складская расписка при хранении груза экспедитором",
    paperDocTypes: [] as string[],
  },
] as const;

export type EpdKitItemValue = (typeof EPD_KIT_ITEMS)[number]["value"];

export function asEpdDocumentStatus(value: string | null | undefined, fallback: EpdDocumentStatus = "not_created"): EpdDocumentStatus {
  if (value && (EPD_DOCUMENT_STATUSES as readonly string[]).includes(value)) return value as EpdDocumentStatus;
  return fallback;
}

export function normalizeEpdDocumentKind(kind: string): EpdKitItemValue | "forwarder" | string {
  if (kind === "forwarder") return "forwarder_order";
  return kind;
}

export const EPD_PARTICIPANT_ROLES = [
  { value: "consignor", label: "Грузоотправитель" },
  { value: "carrier", label: "Перевозчик" },
  { value: "consignee", label: "Грузополучатель" },
  { value: "forwarder", label: "Экспедитор" },
] as const;

export type EpdParticipantRole = (typeof EPD_PARTICIPANT_ROLES)[number]["value"];

/** Фамилия и инициалы: «Харитонов Николай Леонидович» → «Харитонов Н.Л.» */
export function formatDriverShortName(fullName?: string | null) {
  const parts = String(fullName || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "";
  const [last, ...rest] = parts;
  const initials = rest
    .map((p) => `${p[0].toUpperCase()}.`)
    .join("");
  return initials ? `${last} ${initials}` : last;
}
