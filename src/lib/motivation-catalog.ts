export const MOTIVATION_PROGRAM_VERSION = "draft-2026-09";
export const MOTIVATION_TZ = "Europe/Moscow";

export const GOAL_CATEGORIES = [
  { id: "all", label: "Все" },
  { id: "container", label: "Контейнерные перевозки" },
  { id: "services", label: "Сервисы" },
  { id: "quality", label: "Качество" },
] as const;

export type GoalCategory = Exclude<(typeof GOAL_CATEGORIES)[number]["id"], "all">;

export const GOAL_STATUS_FILTERS = [
  { id: "active", label: "Активные" },
  { id: "review", label: "На проверке" },
  { id: "done", label: "Выполненные" },
  { id: "expired", label: "Завершённые без выполнения" },
] as const;

export type MotivationLevelId = "base" | "bronze" | "silver" | "gold";

export type GoalMetricKind = "count" | "share" | "volume" | "checklist" | "streak";

export type CatalogGoal = {
  id: string;
  code: string;
  title: string;
  action: string;
  category: GoalCategory;
  metricKind: GoalMetricKind;
  unit: string;
  /** Демопорог до публикации коммерческих параметров. Не из макетов. */
  threshold: number;
  href: string;
  hrefLabel: string;
  rewardTitle: string;
  rewardNote: string;
  source: string;
  path?: "shipments" | "services" | "network";
  /** Цель не публикуется, пока нет подтверждающего события в платформе. */
  requiresEvent?: string;
};

export const LEVELS: Array<{
  id: MotivationLevelId;
  title: string;
  order: number;
  benefit: string;
  minPlatformTrips: number;
}> = [
  { id: "base", title: "Базовый", order: 0, benefit: "Доступ к площадке и стандартным сервисам", minPlatformTrips: 0 },
  { id: "bronze", title: "Бронзовый", order: 1, benefit: "Черновик: льготные условия комиссии на ограниченный срок", minPlatformTrips: 3 },
  { id: "silver", title: "Серебряный", order: 2, benefit: "Черновик: расширенный пакет сервисов и приоритет в подборе", minPlatformTrips: 8 },
  { id: "gold", title: "Золотой", order: 3, benefit: "Черновик: максимальный пакет преимуществ программы", minPlatformTrips: 15 },
];

export const MANDATORY_CONDITIONS = [
  { id: "profile", title: "Проверенный профиль компании", href: "/carrier/company" },
  { id: "fleet_docs", title: "Актуальные сведения ТС, прицепов и водителей", href: "/carrier/fleet" },
  { id: "no_overdue", title: "Нет подтверждённой просрочки перед платформой", href: "/carrier/finance" },
  { id: "maintenance", title: "Ведение ТО по участвующему парку", href: "/carrier/fleet/service-reminders" },
] as const;

export const LEVEL_PATHS = [
  {
    id: "shipments" as const,
    title: "Перевозки",
    hint: "Подтверждённые рейсы через РУСИНВЕСТ и закрытие документов",
    goalIds: ["G01", "G11"],
  },
  {
    id: "services" as const,
    title: "Сервисы",
    hint: "Пропуска, топливная программа и обслуживание через платформу",
    goalIds: ["G08", "G10", "G07"],
  },
  {
    id: "network" as const,
    title: "Развитие сети",
    hint: "Приглашение перевозчиков — когда сервис атрибуции будет доступен",
    goalIds: ["G19"],
  },
];

export const CATALOG_GOALS: CatalogGoal[] = [
  {
    id: "G01",
    code: "G01",
    title: "Рейсы через РУСИНВЕСТ",
    action: "Завершите подтверждённые контейнерные рейсы, полученные на площадке",
    category: "container",
    metricKind: "count",
    unit: "рейс.",
    threshold: 5,
    href: "/carrier",
    hrefLabel: "Найти груз",
    rewardTitle: "Скидка на комиссию",
    rewardNote: "Размер и срок задаются при публикации программы",
    source: "Рейсы · статус «Завершён» · источник заявки — платформа",
    path: "shipments",
  },
  {
    id: "G02",
    code: "G02",
    title: "Мои заявки",
    action: "Закройте собственные заявки с выполненным рейсом и комплектом документов",
    category: "container",
    metricKind: "count",
    unit: "заяв.",
    threshold: 3,
    href: "/carrier/trips",
    hrefLabel: "Мои заявки",
    rewardTitle: "Бонус на оформление документов",
    rewardNote: "Не входит в G01 — собственные заказы учитываются отдельно",
    source: "Мои заявки · выполненная перевозка · комплект документов",
  },
  {
    id: "G03",
    code: "G03",
    title: "Регулярность",
    action: "Работайте несколько периодов подряд с минимумом квалифицирующих рейсов",
    category: "quality",
    metricKind: "streak",
    unit: "мес.",
    threshold: 2,
    href: "/carrier/trips",
    hrefLabel: "Мои заявки",
    rewardTitle: "Сохранение уровня на следующий период",
    rewardNote: "Пропущенный месяц без минимума рейсов разрывает серию",
    source: "Завершённые платформенные рейсы по календарным месяцам",
  },
  {
    id: "G04",
    code: "G04",
    title: "Профиль компании",
    action: "Заполните обязательные поля и документы компании",
    category: "quality",
    metricKind: "checklist",
    unit: "пунктов",
    threshold: 6,
    href: "/carrier/company",
    hrefLabel: "Профиль",
    rewardTitle: "Разовая отметка готовности",
    rewardNote: "Необязательные поля не входят в расчёт",
    source: "Профиль компании · обязательные реквизиты",
  },
  {
    id: "G05",
    code: "G05",
    title: "Подключение парка",
    action: "Добавьте ТС с карточкой и выполните на нём первый подтверждённый рейс",
    category: "services",
    metricKind: "count",
    unit: "ТС",
    threshold: 1,
    href: "/carrier/fleet?tab=fleet",
    hrefLabel: "Техника",
    rewardTitle: "Стартовый бонус парка",
    rewardNote: "Повторное добавление того же ТС не засчитывается",
    source: "Автопарк + первый завершённый рейс на ТС",
  },
  {
    id: "G06",
    code: "G06",
    title: "Учёт ТО",
    action: "Задайте график ТО и подтверждайте выполнения по участвующему парку",
    category: "quality",
    metricKind: "share",
    unit: "%",
    threshold: 80,
    href: "/carrier/fleet/service-reminders",
    hrefLabel: "Плановое обслуживание",
    rewardTitle: "Отметка качества сопровождения",
    rewardNote: "Настроенный график сам по себе не закрывает регулярное ТО",
    source: "Плановое обслуживание · график и факты выполнения",
  },
  {
    id: "G07",
    code: "G07",
    title: "Заказ обслуживания",
    action: "Завершите заказ ТО или ремонта через платформу",
    category: "services",
    metricKind: "count",
    unit: "зак.",
    threshold: 1,
    href: "/carrier/fleet/maintenance",
    hrefLabel: "Проблемы и ремонт",
    rewardTitle: "Бонус на обслуживание",
    rewardNote: "Отмены не учитываются",
    source: "Заказ-наряды со статусом «Выполнен»",
    path: "services",
  },
  {
    id: "G08",
    code: "G08",
    title: "Пропуска",
    action: "Оформите исполненные заказы пропусков через платформу",
    category: "services",
    metricKind: "count",
    unit: "проп.",
    threshold: 2,
    href: "/carrier/fleet/port-pass",
    hrefLabel: "Пропуска",
    rewardTitle: "Скидка на оформление пропуска",
    rewardNote: "Исправление ошибки сервиса новым достижением не является",
    source: "Пропуска · статус «Готов»",
    path: "services",
  },
  {
    id: "G09",
    code: "G09",
    title: "Банк РУСИНВЕСТ",
    action: "Совершите разрешённые операции номинального счёта",
    category: "services",
    metricKind: "count",
    unit: "опер.",
    threshold: 1,
    href: "/carrier/bank",
    hrefLabel: "Номинальный счёт",
    rewardTitle: "Доступ к специальным условиям сервиса",
    rewardNote: "Не обещает автоматическое одобрение финансирования",
    source: "Номинальный счёт · подтверждённые операции",
  },
  {
    id: "G10",
    code: "G10",
    title: "Топливная программа",
    action: "Заправьтесь через программу РУСИНВЕСТ подтверждёнными литрами",
    category: "services",
    metricKind: "volume",
    unit: "л",
    threshold: 500,
    href: "/carrier/fleet/fuel",
    hrefLabel: "Контроль топлива",
    rewardTitle: "Топливный бонус",
    rewardNote: "Ручной расход топлива не засчитывается",
    source: "Журнал заправок · источник rusinvest_finance, без возвратов",
    path: "services",
  },
  {
    id: "G11",
    code: "G11",
    title: "Документы вовремя",
    action: "Закрывайте рейсы полным проверенным комплектом в срок",
    category: "quality",
    metricKind: "share",
    unit: "%",
    threshold: 70,
    href: "/carrier/documents",
    hrefLabel: "Документы по рейсам",
    rewardTitle: "Приоритет выплаты",
    rewardNote: "При нуле применимых рейсов — «Нет данных», не 0%",
    source: "Документы по рейсам · подтверждённый комплект",
    path: "shipments",
  },
  {
    id: "G12",
    code: "G12",
    title: "Осмотры",
    action: "Проводите осмотры в срок и подтверждайте устранение замечаний",
    category: "quality",
    metricKind: "share",
    unit: "%",
    threshold: 80,
    href: "/carrier/fleet/driver-inspections",
    hrefLabel: "Осмотры",
    rewardTitle: "Отметка качества безопасности",
    rewardNote: "Сообщение о проблеме само по себе не ухудшает награду",
    source: "Осмотры водителями · выполненные задания периода",
  },
  {
    id: "G13",
    code: "G13",
    title: "Полный цикл контейнерного рейса",
    action: "Доведите заявку: получение, доставка, возврат порожнего при необходимости и документы",
    category: "container",
    metricKind: "count",
    unit: "рейс.",
    threshold: 2,
    href: "/carrier/trips",
    hrefLabel: "Мои заявки",
    rewardTitle: "Скидка на комиссию цикла",
    rewardNote: "Несколько контейнеров в одном рейсе считаются одним рейсом",
    source: "Рейсы платформы · возврат тары если требуется · комплект документов",
  },
  {
    id: "G14",
    code: "G14",
    title: "Возврат порожнего вовремя",
    action: "Сдайте порожний контейнер в согласованный срок",
    category: "container",
    metricKind: "share",
    unit: "%",
    threshold: 75,
    href: "/carrier/trips",
    hrefLabel: "Мои заявки",
    rewardTitle: "Бонус за дисциплину возврата",
    rewardNote: "Смена адреса сдачи уходит на проверку",
    source: "Рейсы с обязательным возвратом · факт сдачи vs план",
  },
  {
    id: "G15",
    code: "G15",
    title: "Готовность к терминалу",
    action: "Заполните данные ТС, водителя, контейнера и пропуска до подачи",
    category: "container",
    metricKind: "share",
    unit: "%",
    threshold: 80,
    href: "/carrier/trips",
    hrefLabel: "Мои заявки",
    rewardTitle: "Ускоренный допуск к терминалу",
    rewardNote: "Считаются рейсы с назначенными ТС и водителем",
    source: "Назначение ТС/водителя + пропуска по рейсу",
  },
  {
    id: "G16",
    code: "G16",
    title: "Фотофиксация",
    action: "Загрузите проверенный комплект фото по этапу рейса",
    category: "container",
    metricKind: "count",
    unit: "рейс.",
    threshold: 3,
    href: "/carrier/documents",
    hrefLabel: "Документы",
    rewardTitle: "Отметка качества фиксации",
    rewardNote: "Повторная загрузка одного комплекта не увеличивает счётчик",
    source: "Документы типа «Фото контейнера» по уникальным рейсам",
  },
  {
    id: "G17",
    code: "G17",
    title: "Обратный рейс",
    action: "Завершите обратный рейс, подобранный через платформу",
    category: "container",
    metricKind: "count",
    unit: "рейс.",
    threshold: 1,
    href: "/carrier",
    hrefLabel: "Поиск груза",
    rewardTitle: "Бонус за обратную загрузку",
    rewardNote: "Связь с предыдущим маршрутом обязательна",
    source: "Платформенные рейсы направления export_backhaul / обратка",
  },
  {
    id: "G18",
    code: "G18",
    title: "Свободный контейнеровоз",
    action: "Предложение свободного ТС, которое привело к подтверждённому рейсу",
    category: "container",
    metricKind: "count",
    unit: "рейс.",
    threshold: 1,
    href: "/carrier",
    hrefLabel: "Поиск груза",
    rewardTitle: "Бонус за загрузку свободного парка",
    rewardNote: "Публикация доступности сама по себе не награждается",
    source: "Завершённые рейсы площадки за период",
  },
  {
    id: "G19",
    code: "G19",
    title: "Приглашение перевозчика",
    action: "Пригласите компанию, которая выполнит порог реальных рейсов",
    category: "services",
    metricKind: "count",
    unit: "комп.",
    threshold: 1,
    href: "/carrier/employees",
    hrefLabel: "Сотрудники",
    rewardTitle: "Бонус за развитие сети",
    rewardNote: "Самоприглашения и дубли компаний исключаются",
    source: "Атрибуция приглашения — сервис ещё не запущен",
    path: "network",
    requiresEvent: "carrier_invite_qualified",
  },
];

export function catalogById(id: string) {
  return CATALOG_GOALS.find((g) => g.id === id) || null;
}
