export const ORDER_STATUS_LABELS: Record<string, string> = {
  draft: "Черновик",
  new: "Новая",
  verified: "Проверена",
  published: "На площадке",
  awaiting_financial_decision: "Ожидает финансового решения",
  assigned: "Назначена",
  in_progress: "В работе",
  completed: "Завершена",
  docs_pending: "Ожидание документов",
  closed: "Закрыта",
  dispute: "Спор",
  cancelled: "Отменена",
};

export const ORDER_STATUS_DESCRIPTIONS: Record<string, string> = {
  draft: "Заявка сохранена, но ещё не отправлена на площадку",
  new: "Заявка создана и ожидает проверки диспетчером",
  verified: "Диспетчер проверил параметры заявки",
  published: "Заявка опубликована — перевозчики могут её увидеть и принять",
  awaiting_financial_decision: "Заявка ждёт решения по лимиту или постоплате и не видна перевозчикам",
  assigned: "Перевозчик и ресурсы назначены на заявку",
  in_progress: "Рейс выполняется",
  completed: "Перевозка завершена",
  docs_pending: "Ожидаются или проверяются закрывающие документы",
  closed: "Заявка полностью закрыта",
  dispute: "Есть спорная ситуация, требуется разбор",
  cancelled: "Заявка отменена с фиксацией причины",
};

export const TRIP_STATUS_LABELS: Record<string, string> = {
  assigned: "Назначен",
  accepted: "Принят",
  en_route: "В пути",
  at_pickup: "На погрузке",
  loaded: "Погрузилась",
  at_dropoff: "На разгрузке",
  unloaded: "Разгрузилась",
  returned: "Тара сдана",
  awaiting_documents: "Ждёт документы",
  completed: "Завершён",
  issue: "Проблема",
  cancelled: "Отменён",
};

export const TRIP_EVENT_LABELS: Record<string, string> = {
  accepted: "Рейс принят",
  departed: "Выезд",
  arrived_pickup: "Прибытие на погрузку",
  loaded: "Контейнер принят",
  departed_pickup: "Выезд с погрузки",
  arrived_dropoff: "Прибытие на выгрузку",
  unloaded: "Выгрузка завершена",
  returned_container: "Тара сдана",
  delayed: "Задержка",
  problem_reported: "Сообщена проблема",
  completed: "Рейс завершён",
  location_update: "Обновление геопозиции",
  cancelled: "Рейс отменён",
};

export const CONTAINER_TYPE_LABELS: Record<string, string> = {
  ft20: "20 ft",
  ft40: "40 ft",
  reefer: "Reefer",
  high_cube: "High Cube",
};

export const PICKUP_TYPE_LABELS: Record<string, string> = {
  terminal: "Терминал",
  warehouse: "Склад",
  port: "Порт",
};

export const COMPANY_STATUS_LABELS: Record<string, string> = {
  active: "Активна",
  archived: "Архив",
  pending_approval: "На проверке",
  rejected: "Отклонена",
};

export const USER_STATUS_LABELS: Record<string, string> = {
  active: "Активен",
  blocked: "Заблокирован",
  pending_approval: "На проверке",
};

export const ROLE_LABELS: Record<string, string> = {
  admin: "Администратор",
  dispatcher: "Диспетчер РУСИНВЕСТ",
  shipper: "Логист заказчика",
  carrier_owner: "Директор",
  driver_light: "Водитель",
  shipping_line: "Морская линия",
};

/** Подпись роли в шапке кабинета: должность + контур, без смешения «диспетчер». */
export function sessionRoleLabel(user: { role: string; staffRole?: string | null }) {
  if (user.role === "dispatcher") return "Диспетчер РУСИНВЕСТ";
  if (user.role === "admin") return "Администратор";
  if (user.role === "shipper") {
    if (user.staffRole === "director") return "Директор заказчика";
    if (user.staffRole === "administrator") return "Администратор заказчика";
    if (user.staffRole === "accountant") return "Бухгалтер";
    return "Логист заказчика";
  }
  if (user.role === "carrier_owner") {
    if (user.staffRole === "dispatcher") return "Диспетчер перевозчика";
    if (user.staffRole === "administrator") return "Администратор перевозчика";
    if (user.staffRole === "director") return "Директор";
  }
  return ROLE_LABELS[user.role] || user.role;
}

export function companyStaffRoleLabel(staffRole: string, userRole?: string | null) {
  if (staffRole === "dispatcher" && userRole === "shipper") return "Логист заказчика";
  if (staffRole === "dispatcher" && userRole === "carrier_owner") return "Диспетчер перевозчика";
  if (staffRole === "accountant") return "Бухгалтер";
  if (staffRole === "director") return "Директор";
  if (staffRole === "administrator") return "Администратор";
  if (staffRole === "driver") return "Водитель";
  return staffRole;
}

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  order_request: "Договор-заявка",
  waybill_copy: "Копия ТН, CMR",
  waybill_original: "Оригинал ТН, CMR",
  tn_cmr_copy: "Копия ТН, CMR",
  tn_cmr_original: "Оригинал ТН, CMR",
  transport_note: "Транспортная накладная",
  ttn: "Товарно-транспортная накладная (ТТН)",
  cmr: "CMR",
  bill_of_lading: "Коносамент",
  empty_pickup_doc: "Получение порожнего контейнера",
  empty_return_doc: "ТТН о сдаче порожнего оборудования",
  vgm: "VGM",
  container_inspection_act: "Акт осмотра или повреждения контейнера",
  trip_sheet: "Путевой лист",
  waybill: "Путевой лист",
  power_of_attorney: "Доверенность",
  financial_pack: "Финансовый документ (Счёт, АКТ, Счёт-фактура)",
  pod: "Сдача гружёного контейнера",
  eir: "EIR / сдача контейнера",
  container_photo: "Фото контейнера",
  invoice: "Счёт",
  act: "АКТ",
  upd: "УПД",
  invoice_vat: "Счёт-фактура",
  additional_charge_doc: "Доп. расходы",
  identity_scan: "Скан документа",
  vehicle_sts: "СТС",
  vehicle_pts: "ПТС",
  osago: "ОСАГО",
  diagnostic_card: "Диагностическая карта (ДК)",
  accident_photo: "Фото ДТП",
  port_pass_doc: "Документ пропуска",
  spare_part_photo: "Фото запчасти",
  other: "Дополнительный документ заказчика",
};

/** Типы документов по заявке/рейсу (Ремарки img5 + ПЛАН_НОВОЕ). */
export const ORDER_DOCUMENT_TYPE_OPTIONS = [
  { value: "tn_cmr_copy", label: "Копия ТН, CMR" },
  { value: "tn_cmr_original", label: "Оригинал ТН, CMR" },
  { value: "waybill", label: "Путевой лист" },
  { value: "power_of_attorney", label: "Доверенность" },
  { value: "transport_note", label: "ТТН" },
  { value: "empty_return_doc", label: "ТТН о сдаче порожнего оборудования" },
  { value: "container_photo", label: "Фото контейнера" },
  { value: "order_request", label: "Заявка" },
] as const;

/** Типы документов ТС (Ремарки img4). */
export const VEHICLE_DOCUMENT_TYPE_OPTIONS = [
  { value: "invoice", label: "Счёт" },
  { value: "additional_charge_doc", label: "Доп. расходы" },
  { value: "identity_scan", label: "Скан документа" },
  { value: "vehicle_sts", label: "СТС" },
  { value: "vehicle_pts", label: "ПТС" },
  { value: "osago", label: "ОСАГО" },
  { value: "diagnostic_card", label: "Диагностическая карта (ДК)" },
] as const;

export const VEHICLE_DOC_TYPES_WITH_EXPIRY = new Set(["osago", "diagnostic_card"]);

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  uploaded: "На проверке",
  under_review: "На проверке",
  approved: "Подтверждён",
  rejected: "Отклонён",
  missing: "Ожидает загрузки",
  awaiting_upload: "Ожидает загрузки",
  not_uploaded_driver: "Не загружено водителем",
  required_from_carrier: "Требуется от перевозчика",
  replacement_required: "Требуется исправление",
  not_required: "Не требуется",
  not_uploaded: "Документы не загружены",
  incomplete: "Комплект неполный",
  needs_correction: "Требуется исправление",
  confirmed: "Комплект подтверждён",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  not_issued: "Не выставлено",
  awaiting: "В ожидании оплаты",
  unpaid: "Не оплачен",
  partial: "Частично оплачен",
  paid: "Оплачен",
  overdue: "Просрочен",
  issued: "Выставлен",
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  bank_transfer: "Безналичный перевод",
  cash: "Наличные",
  card: "Карта",
  offset: "Зачёт взаимных требований",
  trip_money_expense: "Оплата расхода поставщику (зачёт по рейсу)",
  fast_payout_fee: "Услуга быстрой выплаты",
};

export const INVOICE_STATUS_LABELS: Record<string, string> = {
  issued: "Выставлен",
  paid: "Оплачен",
  overdue: "Просрочен",
  cancelled: "Отменён",
};

export const BACKHAUL_STATUS_LABELS: Record<string, string> = {
  suggested: "Предложен",
  viewed: "Просмотрен",
  accepted: "Принят",
  rejected: "Отклонён",
  expired: "Истёк",
};

export const TRIP_STATUS_FLOW: string[] = [
  "accepted",
  "en_route",
  "at_pickup",
  "loaded",
  "at_dropoff",
  "unloaded",
  "returned",
  "awaiting_documents",
  "completed",
];

// Водитель доводит рейс только до "awaiting_documents" (груз выгружен, ждём
// закрывающие документы) — переход в "completed" (после чего рейс уходит в
// оплату) выполняется автоматически при полном комплекте документов или
// вручную диспетчером/перевозчиком, см. /api/trips/[id] и checkTripDocumentsComplete().
export const DRIVER_NEXT_STATUS: Record<string, string> = {
  assigned: "accepted",
  accepted: "en_route",
  en_route: "at_pickup",
  at_pickup: "loaded",
  loaded: "at_dropoff",
  at_dropoff: "unloaded",
  unloaded: "returned",
  returned: "awaiting_documents",
};

export const DRIVER_WORKFLOW_STEPS = [
  { status: "assigned", label: "Принять заказ", hint: "Подтвердите рейс и получите карточку погрузки" },
  { status: "accepted", label: "Принят", hint: "Построен маршрут до точки погрузки" },
  { status: "en_route", label: "В пути на погрузку", hint: "Отслеживание маршрута активно" },
  { status: "at_pickup", label: "Прибыл на погрузку", hint: "Фиксация в радиусе 3 км от точки" },
  { status: "loaded", label: "Погрузилась", hint: "Фото контейнера с 3 сторон + маршрут до выгрузки" },
  { status: "at_dropoff", label: "На разгрузке", hint: "Фиксация в радиусе 5 км — заказчик видит груз" },
  { status: "unloaded", label: "Разгрузилась", hint: "Фото пустого контейнера" },
  { status: "returned", label: "Тара сдана / обратка", hint: "Получить инструкцию или новый заказ" },
  { status: "awaiting_documents", label: "Ждём документы", hint: "Загрузите комплект документов по рейсу" },
  { status: "completed", label: "Завершён", hint: "Рейс закрыт. Счёт и УПД — после подтверждения комплекта" },
] as const;

export const STATUS_COLORS: Record<string, string> = {
  draft: "bg-slate-500/20 text-slate-300",
  new: "bg-blue-500/20 text-blue-300",
  verified: "bg-cyan-500/20 text-cyan-300",
  published: "bg-indigo-500/20 text-indigo-300",
  assigned: "bg-purple-500/20 text-purple-300",
  in_progress: "bg-amber-500/20 text-amber-300",
  completed: "bg-emerald-500/20 text-emerald-300",
  docs_pending: "bg-orange-500/20 text-orange-300",
  closed: "bg-slate-500/20 text-slate-400",
  dispute: "bg-red-500/20 text-red-300",
  accepted: "bg-blue-500/20 text-blue-300",
  en_route: "bg-amber-500/20 text-amber-300",
  at_pickup: "bg-yellow-500/20 text-yellow-300",
  loaded: "bg-lime-500/20 text-lime-300",
  at_dropoff: "bg-orange-500/20 text-orange-300",
  unloaded: "bg-teal-500/20 text-teal-300",
  returned: "bg-cyan-500/20 text-cyan-300",
  awaiting_documents: "bg-amber-500/20 text-amber-300",
  issue: "bg-red-500/20 text-red-300",
  uploaded: "bg-slate-500/20 text-slate-300",
  under_review: "bg-amber-500/20 text-amber-300",
  approved: "bg-emerald-500/20 text-emerald-300",
  rejected: "bg-red-500/20 text-red-300",
  missing: "bg-red-500/20 text-red-300",
  unpaid: "bg-amber-500/20 text-amber-300",
  partial: "bg-orange-500/20 text-orange-300",
  paid: "bg-emerald-500/20 text-emerald-300",
  issued: "bg-blue-500/20 text-blue-300",
  overdue: "bg-red-500/20 text-red-300",
  cancelled: "bg-slate-500/20 text-slate-400",
  suggested: "bg-indigo-500/20 text-indigo-300",
  viewed: "bg-purple-500/20 text-purple-300",
  source_platform: "bg-brand/20 text-brand",
  source_own: "bg-indigo-500/20 text-indigo-300",
};

export function getDashboardPath(role: string) {
  switch (role) {
    case "admin":
      return "/admin";
    case "dispatcher":
      return "/dispatcher";
    case "shipper":
      return "/shipper";
    case "carrier_owner":
      return "/carrier/home";
    case "driver_light":
      return "/driver";
    case "shipping_line":
      return "/shipping-line";
    default:
      return "/login";
  }
}
