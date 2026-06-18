export const ORDER_STATUS_LABELS: Record<string, string> = {
  draft: "Черновик",
  new: "Новая",
  verified: "Проверена",
  published: "На площадке",
  assigned: "Назначена",
  in_progress: "В работе",
  completed: "Завершена",
  docs_pending: "Ожидание документов",
  closed: "Закрыта",
  dispute: "Спор",
};

export const ORDER_STATUS_DESCRIPTIONS: Record<string, string> = {
  draft: "Заявка сохранена, но ещё не отправлена на площадку",
  new: "Заявка создана и ожидает проверки диспетчером",
  verified: "Диспетчер проверил параметры заявки",
  published: "Заявка опубликована — перевозчики могут её увидеть и принять",
  assigned: "Перевозчик и ресурсы назначены на заявку",
  in_progress: "Рейс выполняется",
  completed: "Перевозка завершена",
  docs_pending: "Ожидаются или проверяются закрывающие документы",
  closed: "Заявка полностью закрыта",
  dispute: "Есть спорная ситуация, требуется разбор",
};

export const TRIP_STATUS_LABELS: Record<string, string> = {
  assigned: "Назначен",
  accepted: "Принят",
  en_route: "В пути",
  at_pickup: "На погрузке",
  loaded: "Загружен",
  at_dropoff: "На выгрузке",
  unloaded: "Выгружен",
  returned: "Тара сдана",
  completed: "Завершён",
  issue: "Проблема",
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

export const ROLE_LABELS: Record<string, string> = {
  admin: "Администратор",
  dispatcher: "Диспетчер",
  shipper: "Заказчик",
  carrier_owner: "Перевозчик",
  driver_light: "Водитель",
  shipping_line: "Морская линия",
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  order_request: "Заявка",
  transport_note: "ТТН",
  pod: "Подтверждение доставки",
  eir: "EIR / сдача контейнера",
  container_photo: "Фото контейнера",
  invoice: "Счёт",
  additional_charge_doc: "Доп. расходы",
};

export const VERIFICATION_STATUS_LABELS: Record<string, string> = {
  uploaded: "Загружен",
  under_review: "На проверке",
  approved: "Подтверждён",
  rejected: "Отклонён",
  missing: "Отсутствует",
};

export const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Ожидает оплаты",
  partial: "Частично оплачен",
  paid: "Оплачен",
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
  "completed",
];

export const DRIVER_NEXT_STATUS: Record<string, string> = {
  assigned: "accepted",
  accepted: "en_route",
  en_route: "at_pickup",
  at_pickup: "loaded",
  loaded: "at_dropoff",
  at_dropoff: "unloaded",
  unloaded: "returned",
  returned: "completed",
};

export const DRIVER_WORKFLOW_STEPS = [
  { status: "assigned", label: "Принять заказ", hint: "Подтвердите рейс и получите карточку погрузки" },
  { status: "accepted", label: "Принят", hint: "Построен маршрут до точки погрузки" },
  { status: "en_route", label: "В пути на погрузку", hint: "Отслеживание маршрута активно" },
  { status: "at_pickup", label: "Прибыл на погрузку", hint: "Фиксация в радиусе 3 км от точки" },
  { status: "loaded", label: "Погрузился", hint: "Фото контейнера с 3 сторон + маршрут до выгрузки" },
  { status: "at_dropoff", label: "На выгрузке", hint: "Фиксация в радиусе 5 км — заказчик видит груз" },
  { status: "unloaded", label: "Выгружен", hint: "Фото пустого контейнера" },
  { status: "returned", label: "Тара сдана / обратка", hint: "Получить инструкцию или новый заказ" },
  { status: "completed", label: "Завершён", hint: "Рейс закрыт" },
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
  issue: "bg-red-500/20 text-red-300",
  uploaded: "bg-slate-500/20 text-slate-300",
  under_review: "bg-amber-500/20 text-amber-300",
  approved: "bg-emerald-500/20 text-emerald-300",
  rejected: "bg-red-500/20 text-red-300",
  missing: "bg-red-500/20 text-red-300",
  pending: "bg-amber-500/20 text-amber-300",
  partial: "bg-orange-500/20 text-orange-300",
  paid: "bg-emerald-500/20 text-emerald-300",
  issued: "bg-blue-500/20 text-blue-300",
  overdue: "bg-red-500/20 text-red-300",
  cancelled: "bg-slate-500/20 text-slate-400",
  suggested: "bg-indigo-500/20 text-indigo-300",
  viewed: "bg-purple-500/20 text-purple-300",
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
