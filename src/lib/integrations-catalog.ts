export type IntegrationProvider =
  | "glonass"
  | "fuel_card"
  | "platon"
  | "avtodor"
  | "wialon"
  | "partner";

export type IntegrationCard = {
  provider: IntegrationProvider;
  name: string;
  type: string;
  description: string;
  targetHref: string;
  targetLabel: string;
};

export const INTEGRATION_CATALOG: IntegrationCard[] = [
  {
    provider: "glonass",
    name: "ГЛОНАСС / GPS",
    type: "Телематика",
    description: "Координаты, пробег и события ТС. Данные попадают в сводку по ТС, рейсы и контроль топлива.",
    targetHref: "/carrier/fleet/analytics",
    targetLabel: "Сводка по ТС",
  },
  {
    provider: "wialon",
    name: "Wialon / телематика",
    type: "Телематика",
    description: "Альтернативный источник треков и датчиков. Используется в карточке ТС и рейсах.",
    targetHref: "/carrier/fleet?tab=fleet",
    targetLabel: "Автопарк",
  },
  {
    provider: "fuel_card",
    name: "Топливные карты",
    type: "Топливо",
    description: "Заправки с карт попадают в контроль топлива и экономику рейса.",
    targetHref: "/carrier/fleet/fuel",
    targetLabel: "Контроль топлива",
  },
  {
    provider: "platon",
    name: "Платон",
    type: "Дорожный сервис",
    description: "Платон учитывается в расходах рейса и взаиморасчётах.",
    targetHref: "/carrier/finance",
    targetLabel: "Взаиморасчёты",
  },
  {
    provider: "avtodor",
    name: "Автодор",
    type: "Дорожный сервис",
    description: "Платные участки М-4 / М-11 и других трасс — в расходах и экономике рейса.",
    targetHref: "/carrier/finance",
    targetLabel: "Взаиморасчёты",
  },
];

/** Реализованные подключения заказчика — без телематики перевозчика. */
export const SHIPPER_IMPLEMENTED_CONNECTORS = [
  {
    provider: "rest_api",
    name: "REST API",
    type: "API",
    description:
      "Создание заявок с Idempotency-Key и externalId, статусы, ETA, подтверждённые документы и счета. Телефоны и внутренняя экономика не отдаются.",
    targetHref: "/shipper/settings/api",
    targetLabel: "Ключи API",
  },
  {
    provider: "webhooks",
    name: "Вебхуки",
    type: "События",
    description:
      "Исходящие уведомления о назначении, статусе рейса, проблеме, комплекте документов и счёте. Секрет показывается один раз, в журнал не пишется.",
    targetHref: "/shipper/settings/api",
    targetLabel: "Вебхуки и ключи",
  },
] as const;

export const API_SCOPE_OPTIONS = [
  { value: "orders.read", label: "Заявки: чтение" },
  { value: "orders.write", label: "Заявки: создание и изменение" },
  { value: "trips.read", label: "Рейсы: чтение" },
  { value: "trips.write", label: "Рейсы: статусы и события" },
  { value: "fleet.read", label: "Автопарк: чтение" },
  { value: "documents.read", label: "Документы: чтение" },
  { value: "documents.write", label: "Документы: загрузка" },
  { value: "finance.read", label: "Финансы: чтение" },
] as const;

export const SHIPPER_API_SCOPES = [
  "orders.read",
  "orders.write",
  "trips.read",
  "documents.read",
  "finance.read",
] as const;

export function integrationStatusLabel(status: string) {
  if (status === "connected") return "Подключено";
  if (status === "pending") return "Ожидает настройки";
  if (status === "error") return "Ошибка";
  return "Не подключено";
}
