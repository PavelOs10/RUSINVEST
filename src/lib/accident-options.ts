export const ACCIDENT_EVENT_TYPES = [
  { value: "accident", label: "ДТП", icon: "car" },
  { value: "theft", label: "Угон", icon: "lock" },
  { value: "fire", label: "Пожар", icon: "flame" },
  { value: "natural", label: "Стихийное бедствие", icon: "cloud" },
  { value: "loading_damage", label: "Повреждение при погрузке/выгрузке", icon: "crate" },
  { value: "parking_damage", label: "Повреждение на стоянке", icon: "parking" },
  { value: "vandalism", label: "Вандализм", icon: "slash" },
  { value: "other", label: "Другое", icon: "other" },
] as const;

export const ACCIDENT_STATUSES = [
  { value: "new", label: "Новое", kpi: "new" },
  { value: "reviewing", label: "На проверке", kpi: "reviewing" },
  { value: "needs_docs", label: "Требуются документы", kpi: "reviewing" },
  { value: "sent_to_insurer", label: "Передано в страховую", kpi: "sent_to_insurer" },
  { value: "assessment", label: "Осмотр / оценка", kpi: "repair" },
  { value: "agreement", label: "Согласование", kpi: "repair" },
  { value: "in_repair", label: "В ремонте", kpi: "repair" },
  { value: "payout", label: "Выплата", kpi: "repair" },
  { value: "ready_to_close", label: "Готово к закрытию", kpi: "repair" },
  { value: "closed", label: "Закрыто", kpi: "closed" },
  { value: "denied", label: "Отказ страховой", kpi: "denied" },
  { value: "cancelled", label: "Аннулировано", kpi: "closed" },
] as const;

/** Совместимость со старым статусом «Оценка / Ремонт». */
export const LEGACY_ACCIDENT_STATUS_MAP: Record<string, string> = {
  repair: "in_repair",
};

export const ACCIDENT_KPI = [
  { value: "new", label: "Новые", tone: "red" },
  { value: "reviewing", label: "На проверке", tone: "orange" },
  { value: "sent_to_insurer", label: "Передано в страховую", tone: "blue" },
  { value: "repair", label: "Оценка / ремонт", tone: "purple" },
  { value: "closed", label: "Закрыто", tone: "green" },
  { value: "denied", label: "Отказ в выплате", tone: "red" },
] as const;

export const ACCIDENT_TABS = [
  { value: "all", label: "Все" },
  { value: "open", label: "Открытые" },
  { value: "action", label: "Требуют действий" },
  { value: "in_repair", label: "В ремонте" },
  { value: "closed", label: "Закрытые" },
] as const;

export const OPEN_ACCIDENT_STATUSES = [
  "new",
  "reviewing",
  "needs_docs",
  "sent_to_insurer",
  "assessment",
  "agreement",
  "in_repair",
  "payout",
  "ready_to_close",
] as const;

export const CLOSED_ACCIDENT_STATUSES = ["closed", "denied", "cancelled"] as const;

export const VEHICLE_STATES = [
  { value: "on_line", label: "На линии" },
  { value: "unavailable", label: "Недоступно" },
  { value: "inspection", label: "На осмотре" },
  { value: "in_repair", label: "В ремонте" },
  { value: "ready", label: "Готово" },
] as const;

export const ACCIDENT_SEVERITIES = [
  { value: "minor", label: "Незначительное" },
  { value: "medium", label: "Среднее" },
  { value: "serious", label: "Серьёзное" },
  { value: "critical", label: "Критическое" },
] as const;

export const CAN_CONTINUE_OPTIONS = [
  { value: "yes", label: "Да" },
  { value: "no", label: "Нет" },
  { value: "needs_check", label: "Требуется проверка" },
] as const;

export const INJURED_OPTIONS = [
  { value: "no", label: "Нет" },
  { value: "yes", label: "Есть" },
  { value: "unknown", label: "Неизвестно" },
] as const;

export const REGISTRATION_METHODS = [
  { value: "gibdd", label: "ГИБДД" },
  { value: "europrotocol", label: "Европротокол" },
  { value: "other", label: "Другое" },
] as const;

export const ACCIDENT_FAULT_PARTIES = [
  { value: "not_established", label: "Ответственность не установлена" },
  { value: "driver", label: "Установлена вина водителя" },
  { value: "other", label: "Иная сторона / внешняя причина" },
] as const;

export const PHOTO_CATEGORIES = [
  { value: "scene_overview", label: "Общий вид места" },
  { value: "tractor_damage", label: "Повреждения тягача" },
  { value: "trailer_damage", label: "Повреждения прицепа" },
  { value: "other_vehicle", label: "Второе ТС" },
  { value: "road_situation", label: "Дорожная обстановка" },
  { value: "plates", label: "Номера ТС" },
  { value: "documents", label: "Документы" },
  { value: "other", label: "Прочее" },
] as const;

export const PHOTO_HINTS = [
  "Общий план места происшествия",
  "Положение машин относительно дороги и знаков",
  "Повреждения крупным планом",
  "Госномера всех участников",
  "Знаки, разметка, светофор",
  "Документы второго участника",
];

export const DOCUMENT_CATEGORIES = [
  { value: "protocol", label: "Протокол" },
  { value: "resolution", label: "Постановление" },
  { value: "scheme", label: "Схема ДТП" },
  { value: "europrotocol", label: "Европротокол" },
  { value: "driver_statement", label: "Объяснение водителя" },
  { value: "policy", label: "Полис" },
  { value: "sts", label: "СТС" },
  { value: "license", label: "Водительское удостоверение" },
  { value: "inspection_act", label: "Акт осмотра" },
  { value: "insurer_referral", label: "Направление страховой" },
  { value: "sto_docs", label: "Документы СТО" },
  { value: "invoices", label: "Счета" },
  { value: "other", label: "Другие" },
] as const;

export const ACCIDENT_EXPENSE_CATEGORIES = [
  { value: "evac", label: "Эвакуатор" },
  { value: "expert", label: "Эксперт" },
  { value: "sto", label: "СТО" },
  { value: "parts", label: "Запчасти" },
  { value: "parking", label: "Стоянка" },
  { value: "franchise", label: "Франшиза" },
  { value: "other", label: "Прочие расходы" },
] as const;

export const POLICY_TYPES = [
  { value: "osago", label: "ОСАГО" },
  { value: "kasko", label: "КАСКО" },
  { value: "other", label: "Другое" },
] as const;

export const EVACUATION_STATUSES = [
  { value: "requested", label: "Заказан" },
  { value: "en_route", label: "В пути" },
  { value: "done", label: "Выполнен" },
  { value: "cancelled", label: "Отменён" },
] as const;

export const MAX_FILE_SIZE = 50 * 1024 * 1024;
export const MAX_TOTAL_SIZE = 500 * 1024 * 1024;
export const ACCIDENT_ACCEPT =
  ".jpg,.jpeg,.png,.webp,.heic,.gif,.pdf,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,image/heic,application/pdf,video/mp4";

export type AccidentDocCheck = {
  key: string;
  label: string;
  ready: boolean;
  source: "file" | "platform" | "missing";
  detail: string;
};

export function requiredDocsForMethod(method?: string | null): Array<{ key: string; label: string }> {
  const always = [
    { key: "policy", label: "Полис" },
    { key: "sts", label: "СТС" },
    { key: "license", label: "Водительское удостоверение" },
    { key: "driver_statement", label: "Объяснение водителя" },
  ];
  if (method === "europrotocol") {
    return [{ key: "europrotocol", label: "Европротокол" }, ...always];
  }
  if (method === "gibdd") {
    return [
      { key: "protocol", label: "Протокол" },
      { key: "resolution", label: "Постановление" },
      { key: "scheme", label: "Схема ДТП" },
      ...always,
    ];
  }
  return always;
}

export function normalizeAccidentStatus(v?: string | null) {
  if (!v) return "new";
  return LEGACY_ACCIDENT_STATUS_MAP[v] || v;
}

export function getAccidentEventLabel(v?: string | null) {
  return ACCIDENT_EVENT_TYPES.find((o) => o.value === v)?.label || v || "—";
}

export function getAccidentStatusLabel(v?: string | null) {
  const n = normalizeAccidentStatus(v);
  return ACCIDENT_STATUSES.find((o) => o.value === n)?.label || v || "—";
}

export function getAccidentKpiGroup(v?: string | null) {
  const n = normalizeAccidentStatus(v);
  return ACCIDENT_STATUSES.find((o) => o.value === n)?.kpi || "new";
}

export function getVehicleStateLabel(v?: string | null) {
  return VEHICLE_STATES.find((o) => o.value === v)?.label || v || "—";
}

export function getAccidentEventColor(v?: string | null): string {
  switch (v) {
    case "accident":
      return "text-red-700 bg-red-50";
    case "theft":
      return "text-purple-700 bg-purple-50";
    case "fire":
      return "text-orange-700 bg-orange-50";
    case "natural":
      return "text-sky-700 bg-sky-50";
    case "loading_damage":
      return "text-amber-700 bg-amber-50";
    case "parking_damage":
      return "text-slate-700 bg-slate-100";
    case "vandalism":
      return "text-rose-700 bg-rose-50";
    default:
      return "text-muted-foreground bg-muted/30";
  }
}

export function getAccidentFaultLabel(v?: string | null) {
  return ACCIDENT_FAULT_PARTIES.find((o) => o.value === v)?.label || "Ответственность не установлена";
}

export function accidentFaultLabel(v?: string | null) {
  return getAccidentFaultLabel(v);
}

export function getAccidentStatusBadge(v?: string | null): string {
  switch (normalizeAccidentStatus(v)) {
    case "closed":
      return "paid";
    case "denied":
      return "rejected";
    case "cancelled":
      return "cancelled";
    case "sent_to_insurer":
      return "issued";
    case "assessment":
    case "agreement":
    case "in_repair":
    case "payout":
      return "maintenance";
    case "reviewing":
    case "needs_docs":
    case "ready_to_close":
      return "under_review";
    default:
      return "new";
  }
}

export function getVehicleStateBadge(v?: string | null): string {
  switch (v) {
    case "on_line":
    case "ready":
      return "free";
    case "unavailable":
      return "rejected";
    case "inspection":
      return "under_review";
    case "in_repair":
      return "maintenance";
    default:
      return "draft";
  }
}

export function getSeverityLabel(v?: string | null) {
  return ACCIDENT_SEVERITIES.find((o) => o.value === v)?.label || v || "—";
}

export function getCanContinueLabel(v?: string | null) {
  return CAN_CONTINUE_OPTIONS.find((o) => o.value === v)?.label || v || "—";
}

export function getInjuredLabel(v?: string | null) {
  return INJURED_OPTIONS.find((o) => o.value === v)?.label || v || "—";
}

export function getRegistrationLabel(v?: string | null) {
  return REGISTRATION_METHODS.find((o) => o.value === v)?.label || v || "—";
}

export function getPhotoCategoryLabel(v?: string | null) {
  return PHOTO_CATEGORIES.find((o) => o.value === v)?.label || DOCUMENT_CATEGORIES.find((o) => o.value === v)?.label || v || "—";
}

export function getExpenseCategoryLabel(v?: string | null) {
  return ACCIDENT_EXPENSE_CATEGORIES.find((o) => o.value === v)?.label || v || "—";
}

export function defaultNextAction(status: string): { action: string; dueHours: number } {
  switch (normalizeAccidentStatus(status)) {
    case "new":
      return { action: "Проверить материалы и комплект документов", dueHours: 24 };
    case "reviewing":
      return { action: "Завершить проверку и передать в страховую", dueHours: 48 };
    case "needs_docs":
      return { action: "Загрузить недостающие документы", dueHours: 24 };
    case "sent_to_insurer":
      return { action: "Ожидаем номер дела и ответ страховой", dueHours: 72 };
    case "assessment":
      return { action: "Провести осмотр / получить оценку ущерба", dueHours: 72 };
    case "agreement":
      return { action: "Согласовать сумму со страховой", dueHours: 72 };
    case "in_repair":
      return { action: "Контролировать ремонт на СТО", dueHours: 168 };
    case "payout":
      return { action: "Проконтролировать выплату страхового возмещения", dueHours: 120 };
    case "ready_to_close":
      return { action: "Вернуть ТС на линию и закрыть случай", dueHours: 24 };
    default:
      return { action: "", dueHours: 0 };
  }
}

export const SETTLEMENT_CHAIN = [
  { key: "accident", label: "ДТП", statuses: ["new"] },
  { key: "review", label: "Проверка", statuses: ["reviewing"] },
  { key: "docs", label: "Документы", statuses: ["needs_docs"] },
  { key: "sent", label: "Передано в страховую", statuses: ["sent_to_insurer"] },
  { key: "case", label: "Страховое дело", statuses: ["sent_to_insurer"] },
  { key: "assessment", label: "Осмотр / оценка", statuses: ["assessment"] },
  { key: "agreement", label: "Согласование", statuses: ["agreement"] },
  { key: "payout", label: "Выплата", statuses: ["payout"] },
  { key: "ready", label: "Готово к закрытию", statuses: ["ready_to_close"] },
  { key: "closed", label: "Закрыто", statuses: ["closed"] },
] as const;

export const REPAIR_CHAIN = [
  { key: "eval", label: "Оценка" },
  { key: "sto", label: "СТО" },
  { key: "in_repair", label: "В ремонте" },
  { key: "done", label: "Ремонт завершён" },
  { key: "returned", label: "Возврат ТС на линию" },
] as const;

export const PHOTO_SCENE_CATEGORIES = PHOTO_CATEGORIES.filter((c) => c.value !== "documents");

export function requiredPhotoCategories(input: {
  eventType?: string | null;
  hasTractor?: boolean;
  hasTrailer?: boolean;
  hasOtherParty?: boolean;
}): string[] {
  const event = input.eventType || "accident";
  const required = new Set<string>();
  const needsScene = ["accident", "parking_damage", "vandalism", "loading_damage", "fire", "natural", "other"].includes(event);
  if (needsScene || event === "theft") required.add("scene_overview");
  if (event === "accident") required.add("road_situation");
  if (input.hasTractor !== false && event !== "theft") required.add("tractor_damage");
  if (event !== "theft") required.add("plates");
  if (input.hasTrailer) required.add("trailer_damage");
  if (input.hasOtherParty) required.add("other_vehicle");
  return [...required];
}

export function isPhotoCategory(v?: string | null) {
  return PHOTO_CATEGORIES.some((c) => c.value === v);
}

export function isLegalDocCategory(v?: string | null) {
  return DOCUMENT_CATEGORIES.some((c) => c.value === v);
}

export function coveragePercent(
  paid: number | null | undefined,
  damage: number | null | undefined
): { value: number | null; label: string; preliminary: boolean } {
  if (damage == null && (paid == null || paid === 0)) {
    return { value: null, label: "Нет данных", preliminary: false };
  }
  if (damage == null) return { value: null, label: "Нет данных", preliminary: false };
  if (damage === 0) return { value: null, label: "—", preliminary: false };
  const got = paid == null ? 0 : paid;
  const pct = Math.round((got / damage) * 1000) / 10;
  return { value: pct, label: `${pct % 1 === 0 ? String(pct) : pct.toFixed(1).replace(".", ",")}%`, preliminary: paid == null };
}

export function settlementStepIndex(status: string, hasCaseNumber?: boolean): number {
  const st = normalizeAccidentStatus(status);
  if (st === "closed" || st === "denied" || st === "cancelled") return SETTLEMENT_CHAIN.length - 1;
  if (st === "new") return 0;
  if (st === "reviewing") return 1;
  if (st === "needs_docs") return 2;
  if (st === "sent_to_insurer") return hasCaseNumber ? 4 : 3;
  if (st === "assessment" || st === "in_repair") return 5;
  if (st === "agreement") return 6;
  if (st === "payout") return 7;
  if (st === "ready_to_close") return 8;
  return 0;
}

export function repairStepIndex(item: {
  vehicleState?: string | null;
  stoName?: string | null;
  vehicleHandedAt?: string | Date | null;
  repairActualEndAt?: string | Date | null;
  returnedToLineAt?: string | Date | null;
}): number {
  if (item.returnedToLineAt) return 4;
  if (item.repairActualEndAt) return 3;
  if (item.vehicleState === "in_repair" || item.vehicleHandedAt) return 2;
  if (item.stoName) return 1;
  if (item.vehicleState === "inspection") return 0;
  return -1;
}

export type CloseAccidentSnapshot = {
  status: string;
  docs?: Array<{ ready: boolean }>;
  paidAmount?: number | null;
  estimatedDamage?: number | null;
  expensesTotal?: number | null;
  repairActualEndAt?: string | Date | null;
  stoName?: string | null;
  vehicleState?: string | null;
  returnedToLineAt?: string | Date | null;
  canContinue?: string | null;
  nextAction?: string | null;
  overdue?: boolean;
};

export function closeAccidentBlockers(a: CloseAccidentSnapshot): string[] {
  const blockers: string[] = [];
  const st = normalizeAccidentStatus(a.status);
  const missingDocs = (a.docs || []).some((d) => !d.ready);
  if (missingDocs && st !== "denied") {
    blockers.push("Не собран комплект документов (либо официально зафиксируйте их отсутствие)");
  }
  const insuranceDone = st === "denied" || st === "cancelled" || (a.paidAmount != null && a.paidAmount > 0);
  if (!insuranceDone) {
    blockers.push("Не зафиксирован страховой результат (выплата получена или отказ)");
  }
  const financeFilled = a.estimatedDamage != null || (a.expensesTotal != null && a.expensesTotal > 0) || a.paidAmount != null;
  if (!financeFilled) blockers.push("Не заполнен финансовый итог случая");
  const repairNeeded = a.vehicleState === "in_repair" || Boolean(a.stoName) || a.canContinue === "no";
  if (repairNeeded && !a.repairActualEndAt && a.vehicleState !== "on_line" && a.vehicleState !== "ready") {
    blockers.push("Ремонт не завершён и не указано, что ремонт не требуется");
  }
  if (!a.vehicleState) blockers.push("Не определено состояние ТС");
  if (repairNeeded && !a.returnedToLineAt && a.vehicleState !== "on_line" && a.vehicleState !== "ready") {
    blockers.push("Не зафиксирован возврат ТС на линию или иной конечный исход");
  }
  if (a.overdue && a.nextAction) blockers.push(`Открыто обязательное действие: ${a.nextAction}`);
  return blockers;
}

export function suggestedProblemsForEvent(eventType: string): Array<{ category: string; title: string; priority: string }> {
  if (eventType === "fire") {
    return [{ category: "body", title: "Повреждения после пожара", priority: "critical" }];
  }
  if (eventType === "loading_damage") {
    return [{ category: "body", title: "Повреждение кузова / прицепа при погрузке", priority: "high" }];
  }
  if (eventType === "theft") {
    return [{ category: "other", title: "Угон / хищение ТС", priority: "critical" }];
  }
  return [
    { category: "body", title: "Повреждения кузова после происшествия", priority: "high" },
    { category: "chassis", title: "Проверить ходовую после ДТП", priority: "medium" },
  ];
}
