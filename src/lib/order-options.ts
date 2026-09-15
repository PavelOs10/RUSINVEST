import { ContainerType } from "@prisma/client";
import { formatDate } from "@/lib/utils";

export const NOVOROSSIYSK_PORTS = {
  NUTEP: {
    label: "НУТЭП",
    city: "Новороссийск",
    address: "ул. Сухумское шоссе, 17А",
  },
  NLE: {
    label: "НЛЭ",
    city: "Новороссийск",
    address: "ул. Портовая, д. 2А",
  },
  NMTP: {
    label: "НМТП",
    city: "Новороссийск",
    address: "ул. Портовая, д. 14",
  },
} as const;

export type PortCode = keyof typeof NOVOROSSIYSK_PORTS;

export const PORT_SELECT_OPTIONS = [
  { value: "", label: "Все порты" },
  ...Object.entries(NOVOROSSIYSK_PORTS).map(([k, v]) => ({ value: k, label: v.label })),
];

export function getPortCity(code?: string | null) {
  if (!code) return null;
  return NOVOROSSIYSK_PORTS[code as PortCode]?.city || null;
}

/** Города начала и конца маршрута для расчёта пробега */
export function getOrderRouteCities(order: {
  portCode?: string | null;
  pickupCity?: string | null;
  dropoffCity?: string | null;
  orderDirection?: string | null;
}) {
  const portCity = getPortCity(order.portCode);
  if (order.orderDirection === "import_route") {
    return { from: portCity || order.pickupCity || "", to: order.dropoffCity || "" };
  }
  return { from: order.pickupCity || "", to: portCity || order.dropoffCity || "" };
}

export const ORDER_DIRECTION_OPTIONS = [
  { value: "", label: "Все направления" },
  { value: "import_route", label: "Импорт" },
  { value: "export_backhaul", label: "Экспорт / Обратный груз" },
] as const;

export const CONTAINER_TYPES_DETAILED = [
  { value: "20DC", label: "20' DC — Стандартный сухогрузный (Dry Cube)", tareKg: 2370 },
  { value: "20HC", label: "20' HC — Высокий сухогрузный (High Cube)", tareKg: 2340 },
  { value: "40DC", label: "40' DC — Стандартный сухогрузный (Dry Van)", tareKg: 4000 },
  { value: "40HC", label: "40' HC — Высокий сухогрузный (High Cube)", tareKg: 4200 },
  { value: "40HCPW", label: "40' HC PW — Высокий широкий (High Cube Pallet Wide)", tareKg: 4400 },
  { value: "45HCPW91", label: "45' HC PW 9'1\" (2,75 м) — Высокий широкий", tareKg: 4180 },
  { value: "45HCPW96", label: "45' HC PW 9'6\" (2,90 м) — Высокий широкий", tareKg: 5080 },
  { value: "45HC", label: "45' HC — Сухогрузный увеличенного объёма", tareKg: 4180 },
  { value: "40RF", label: "40' RF — Рефрижераторный", tareKg: 4200 },
  { value: "20RF", label: "20' RF — Рефрижераторный", tareKg: 2370 },
  { value: "45RF", label: "45' RF — Рефрижераторный", tareKg: 4180 },
  { value: "20OT", label: "20' OT — Open Top", tareKg: 2370 },
  { value: "40OT", label: "40' OT — Open Top", tareKg: 4000 },
  { value: "TC20", label: "TC 20 — Танк-контейнер", tareKg: 2370 },
  { value: "FR20", label: "FR 20 — Контейнер-платформа", tareKg: 2370 },
  { value: "FR40", label: "FR 40 — Контейнер-платформа", tareKg: 4000 },
  { value: "FR45", label: "FR 45 — Контейнер-платформа", tareKg: 4180 },
] as const;

export const SHIPPING_LINES = [
  "Адмирал",
  "АВТОВЭЙ ЭКСПРЕСС",
  "АККОН РУС",
  "АРКАС РАША",
  "ВИМЭКС ГРУПП",
  "ЕВРАЗИЯ ЛАЙН ЭДЖЕНСИ",
  "ЛЕМИАН",
  "ЛИДЕР ЛАЙН",
  "М-ЛАЙН",
  "МА ФРЕГАТ",
  "МАНГУСТ",
  "МЕДИТЕРРАНЕАН ШИППИНГ КОМПАНИ",
  "РУСЬМОДУЛЬ",
  "МШК",
  "НЕО ЛАЙН ЭДЖЕНСИ",
  "НМКК",
  "НОВАПОРТ ЭДЖЕНСИ",
  "НОВАСТАР",
  "РУСКОН",
  "РУСКОН-БРОКЕР",
  "СИ КОНТ ШИППИНГ",
  "СМАРТ",
  "ТК АГЕНСТВО",
  "ТК ВЕРИМ",
  "ТК-СИНОКОР",
  "ТРАНСКОНТЙЕНЕР",
  "ХАБ ШИПИНГ",
  "ЮНАЙТЕД ШИППИНГ ЭЙДЖЕНСИ",
  "ЮНЭТИ",
] as const;

export const VAT_MODE_OPTIONS = [
  { value: "no_vat", label: "Без НДС" },
  { value: "vat_0", label: "с НДС 0%" },
  { value: "vat_5", label: "с НДС 5%" },
  { value: "vat_7", label: "с НДС 7%" },
  { value: "vat_10", label: "с НДС 10%" },
  { value: "vat_22", label: "с НДС 22%" },
] as const;

export const VAT_RATES: Record<string, number> = {
  no_vat: 0,
  vat_0: 0,
  vat_5: 0.05,
  vat_7: 0.07,
  vat_10: 0.1,
  vat_22: 0.22,
};

export const CUSTOMS_REGIME_OPTIONS = [
  { value: "GTD", label: "ГТД" },
  { value: "TT", label: "ТТ" },
] as const;

export const PACKAGING_OPTIONS = [
  "Палетный груз",
  "Мешки",
  "Коробки",
  "Навалом",
  "Биг-бег",
] as const;

/**
 * Условия оплаты — Ремарки 2.0: только варианты со скрина, без лишнего.
 * «по факту» → «по факту выгрузки».
 */
export const PAYMENT_TERMS_OPTIONS = [
  { value: "", label: "— выберите —" },
  { value: "prepay_100", label: "Предоплата 100%" },
  { value: "prepay_50", label: "Предоплата 50% / 50% по факту выгрузки" },
  { value: "defer_7", label: "Отсрочка 7 дней" },
  { value: "defer_14", label: "Отсрочка 14 дней" },
  { value: "defer_30", label: "Отсрочка 30 дней" },
] as const;

export function getPaymentTermsLabel(value?: string | null) {
  if (!value) return "—";
  return PAYMENT_TERMS_OPTIONS.find((o) => o.value === value)?.label || value;
}

/** Единица ставки. «за рейс» убрано по Помаркам. */
export const RATE_UNIT_OPTIONS = [
  { value: "total", label: "₽" },
  { value: "per_ton", label: "₽ / тонна" },
] as const;

export function getRateUnitLabel(value?: string | null) {
  return RATE_UNIT_OPTIONS.find((o) => o.value === value)?.label || "₽";
}

/** Морские линии с опцией «Любая». Правка 6.4 */
export const LINE_SELECT_OPTIONS = [
  { value: "", label: "Любая линия" },
  ...SHIPPING_LINES.map((l) => ({ value: l, label: l })),
];

export const CARGO_SEARCH_PACKAGING_OPTIONS = [
  { value: "", label: "Любая" },
  ...PACKAGING_OPTIONS.map((p) => ({ value: p, label: p })),
];

export const READY_DATE_PLUS_DAYS_OPTIONS = Array.from({ length: 31 }, (_, i) => ({
  value: String(i),
  label: i === 0 ? "0 дн." : `+${i} дн.`,
}));

/** Импорт — фирменный цвет (brand/красный оттенок бренда), экспорт/обратная загрузка — зелёный (emerald). */
export const DIRECTION_TAB_STYLES = {
  import_route: {
    active: "bg-brand text-white shadow-sm",
    inactive: "bg-brand/10 text-brand dark:text-brand-light hover:bg-brand/20",
  },
  export_backhaul: {
    active: "bg-emerald-600 text-white shadow-sm",
    inactive: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20",
  },
} as const;

/** Ориентировочная грузоподъёмность одной машины-контейнеровоза (т) — для подсказки о разбивке партии. */
export const AVERAGE_VEHICLE_CAPACITY_TONS = 22;

/** Подсказка о числе машин под объём партии (P1-light «мастер-заявка» для крупных партий). */
export function estimateVehiclesNeeded(totalWeightTons?: number | null): number | null {
  if (!totalWeightTons || totalWeightTons <= 0) return null;
  return Math.max(1, Math.ceil(totalWeightTons / AVERAGE_VEHICLE_CAPACITY_TONS));
}

/** Чек-лист документов, которые нужно приложить/подготовить к заявке — UI-подсказка (не отдельная таблица в БД). */
export const ORDER_REQUIRED_DOC_OPTIONS = [
  { value: "invoice", label: "Счёт" },
  { value: "transport_note", label: "ТТН / ТН" },
  { value: "cmr", label: "CMR" },
  { value: "contract_order", label: "Договор-заявка" },
  { value: "gtd", label: "ГТД" },
  { value: "eir", label: "EIR (сдача контейнера)" },
  { value: "container_photo", label: "Фото контейнера" },
] as const;

export const ADR_CLASS_OPTIONS = Array.from({ length: 9 }, (_, i) => ({
  value: String(i + 1),
  label: `Класс ${i + 1}`,
}));

export const CONTAINER_CARRY_MODES = [
  { value: "center_platform", label: "По середине (с защитой площадкой)" },
  { value: "trailer_edge", label: "На краю прицепа" },
  { value: "twin", label: "Можно в спарку" },
] as const;

export const DROPOFF_RADIUS_OPTIONS = [
  { value: "0", label: "Без радиуса" },
  { value: "25", label: "25 км" },
  { value: "50", label: "50 км" },
  { value: "100", label: "100 км" },
  { value: "150", label: "150 км" },
] as const;

export const SHIPPER_STATUS_GROUPS = {
  active: { label: "Активные", statuses: ["new", "verified", "published"] },
  in_progress: { label: "В работе", statuses: ["assigned", "in_progress"] },
  waiting: { label: "В ожидании", statuses: ["draft", "awaiting_financial_decision"] },
  // 7.7 Доставленные заявки (в т.ч. ожидающие документы/оплату) — в «Завершённых»,
  // чтобы у клиента доставленный груз не висел в «В работе».
  completed: { label: "Завершённые", statuses: ["completed", "closed", "docs_pending", "dispute"] },
  cancelled: { label: "Отменённые", statuses: ["cancelled"] },
} as const;

export const PLATFORM_ORDER_STATUSES = ["published"];
export const MARKETPLACE_ORDER_STATUSES = ["published"];

export function is20ftContainer(code?: string | null) {
  return !!code && (code.startsWith("20") || code === "TC20" || code === "FR20");
}

export function getCarryModeLabel(mode?: string | null) {
  return CONTAINER_CARRY_MODES.find((m) => m.value === mode)?.label || mode || "—";
}

export function formatAdrClasses(classes?: number[] | null) {
  if (!classes?.length) return "—";
  return classes.map((c) => `кл. ${c}`).join(", ");
}

export function getPortLabel(code?: string | null) {
  if (!code) return null;
  return NOVOROSSIYSK_PORTS[code as PortCode]?.label || code;
}

export function getCustomsLabel(code?: string | null) {
  return CUSTOMS_REGIME_OPTIONS.find((c) => c.value === code)?.label || code || "—";
}

export function formatOrderRoute(order: {
  portCode?: string | null;
  pickupCity: string;
  dropoffCity: string;
  customsRegime?: string | null;
  customsAddress?: string | null;
  orderDirection?: string | null;
}) {
  const port = getPortLabel(order.portCode);
  const parts: string[] = [];

  if (order.orderDirection === "import_route" && port) {
    parts.push(port);
    if (order.customsRegime === "TT" && order.customsAddress) {
      parts.push(`Т/П ${order.customsAddress}`);
    }
    parts.push(order.dropoffCity);
  } else {
    parts.push(order.pickupCity);
    if (order.customsRegime === "TT" && order.customsAddress) {
      parts.push(`Т/П ${order.customsAddress}`);
    }
    parts.push(order.dropoffCity);
  }

  return parts.join(" → ");
}

export function mapDetailedContainerToLegacy(code: string): ContainerType {
  if (code.includes("20")) return "ft20";
  if (code.includes("RF") || code.includes("rf")) return "reefer";
  if (code.includes("HC") || code.includes("hc")) return "high_cube";
  return "ft40";
}

export function getContainerLabel(code?: string | null) {
  if (!code) return "—";
  return CONTAINER_TYPES_DETAILED.find((c) => c.value === code)?.label || code;
}

export function getContainerShortLabel(order: {
  containerTypeDetailed?: string | null;
  containerType?: string | null;
}) {
  const detailed = order.containerTypeDetailed ? getContainerLabel(order.containerTypeDetailed) : "";
  if (detailed && detailed !== "—" && detailed !== order.containerTypeDetailed) {
    return detailed.split("—")[0]?.trim() || detailed;
  }
  const aliases: Record<string, string> = {
    high_cube: "40' HC",
    ft20: "20'",
    ft40: "40'",
    ft45: "45'",
    refrigerated: "Реф.",
  };
  return aliases[order.containerType || ""] || order.containerType || "";
}

export function getVatLabel(mode?: string | null) {
  return VAT_MODE_OPTIONS.find((v) => v.value === mode)?.label || "—";
}

export function getContainerTareKg(containerTypeDetailed?: string | null) {
  const match = CONTAINER_TYPES_DETAILED.find((c) => c.value === containerTypeDetailed);
  return match?.tareKg ?? 2200;
}

export function estimateTotalWeight(
  cargoWeight?: number | null,
  containerTypeDetailed?: string | null
) {
  if (!cargoWeight) return null;
  return Math.round(cargoWeight + getContainerTareKg(containerTypeDetailed));
}

export function getOrderDistanceKm(order: {
  distanceKm?: number | null;
  pickupCity?: string | null;
  dropoffCity?: string | null;
  portCode?: string | null;
  orderDirection?: string | null;
  trips?: Array<{ loadedMiles?: number | null }>;
}) {
  // Сначала сохранённый пробег заявки (Яндекс / при создании), затем факт рейса, затем оценка.
  if (order.distanceKm && Number(order.distanceKm) > 0) return Math.round(Number(order.distanceKm));
  const tripMiles = order.trips?.find((t) => t.loadedMiles && t.loadedMiles > 0)?.loadedMiles;
  if (tripMiles && tripMiles > 0) return Math.round(tripMiles);
  return null;
}

export function parsePaymentTermsDays(terms?: string | null) {
  if (!terms) return 14;
  const m = terms.match(/(\d+)/);
  return m ? Number(m[1]) : 14;
}

export function calcPaymentDueDate(edoDate: Date | string | null | undefined, paymentTerms?: string | null) {
  if (!edoDate) return null;
  const d = new Date(edoDate);
  if (Number.isNaN(d.getTime())) return null;
  d.setDate(d.getDate() + parsePaymentTermsDays(paymentTerms));
  return d;
}

export function formatVehiclePlate(
  vehicle?: {
    truckNumber?: string;
    displayName?: string | null;
    makeModel?: string | null;
  } | null
) {
  if (!vehicle) return "Не назначен";
  return vehicle.truckNumber || vehicle.displayName || vehicle.makeModel || "Не назначен";
}

export function formatTrailerPlate(
  vehicle?: {
    assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null; displayName?: string | null } | null;
  } | null
) {
  const trailer = vehicle?.assignedTrailer;
  if (!trailer) return "Не назначен";
  return trailer.trailerNumber || trailer.truckNumber || trailer.displayName || "Не назначен";
}

/** Статус исполнения заявки для таблиц заказчика/перевозчика.
 * При активном рейсе показываем гранулярный TripStatus (как у перевозчика),
 * чтобы заказчик видел «В пути» / «На погрузке» и т.д., а не застывшее «В работе».
 */
export function getOrderExecutorStatus(
  order: { status: string },
  trip?: {
    status?: string;
    carrierCompanyId?: string | null;
    assignedDriver?: { fullName?: string } | null;
    assignedVehicle?: unknown;
  } | null
) {
  const tripStatus = trip?.status;
  if (order.status === "cancelled" || tripStatus === "cancelled") {
    return "Отменена";
  }
  if (order.status === "completed" || order.status === "closed" || tripStatus === "completed") {
    return "Завершена";
  }
  if (tripStatus === "awaiting_documents" || order.status === "docs_pending") {
    return "Ждёт документы";
  }
  if (tripStatus === "issue" || order.status === "dispute") {
    return "Проблема";
  }

  const progressTripStatuses = [
    "accepted",
    "en_route",
    "at_pickup",
    "loaded",
    "at_dropoff",
    "unloaded",
    "returned",
  ];
  if (tripStatus && progressTripStatuses.includes(tripStatus)) {
    const labels: Record<string, string> = {
      accepted: "Принята перевозчиком",
      en_route: "В пути",
      at_pickup: "На погрузке",
      loaded: "Загружен",
      at_dropoff: "На выгрузке",
      unloaded: "Выгружен",
      returned: "Тара сдана",
    };
    return labels[tripStatus] || "В работе";
  }

  if (order.status === "in_progress") {
    return "В работе";
  }

  // 10.4 «Машина назначена» только когда есть И водитель, И ТС.
  if (trip?.assignedDriver && trip?.assignedVehicle) {
    return "Машина назначена";
  }
  // Перевозчик выбран, но экипаж ещё не назначен полностью.
  if (trip?.carrierCompanyId || trip?.assignedDriver || trip?.assignedVehicle || tripStatus === "assigned") {
    return "Перевозчик назначен, ждёт машину";
  }
  if (["published", "verified", "new", "assigned", "draft"].includes(order.status)) {
    return "В поиске машины";
  }
  return "В поиске машины";
}

export function formatDriverVehicleLine(
  driver?: { fullName?: string } | null,
  vehicle?: {
    displayName?: string | null;
    truckNumber?: string;
    makeModel?: string | null;
    assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null; displayName?: string | null } | null;
  } | null
) {
  if (!driver?.fullName && !vehicle) return "—";
  const truckPlate = vehicle?.truckNumber || "";
  const trailerPlate =
    vehicle?.assignedTrailer?.trailerNumber ||
    vehicle?.assignedTrailer?.truckNumber ||
    "";
  const truckName = vehicle?.makeModel || vehicle?.displayName || "ТС";
  const plates = trailerPlate ? `${truckPlate}/${trailerPlate}` : truckPlate;
  return `${driver?.fullName || "—"} · ${truckName}${plates ? ` (${plates})` : ""}`;
}

export function formatExecutorSearchStatus(
  order: { status: string },
  trip?: { carrierCompanyId?: string | null; assignedDriver?: { fullName?: string } | null; assignedVehicle?: unknown } | null
) {
  if (trip?.assignedDriver?.fullName && trip?.assignedVehicle) {
    return formatDriverVehicleLine(
      trip.assignedDriver,
      trip.assignedVehicle as Parameters<typeof formatDriverVehicleLine>[1]
    );
  }
  if (trip?.carrierCompanyId || trip?.assignedDriver || trip?.assignedVehicle) return "🔍 Поиск машины";
  if (["published", "verified", "new", "assigned"].includes(order.status)) {
    return "🔍 Поиск машины";
  }
  return "Нет исполнителя";
}

export const TRANSPORT_TYPE_LABEL = "Контейнеровоз";

export function formatPickupDateRange(
  from?: Date | string | null,
  to?: Date | string | null
) {
  if (!from) return "—";
  const fromStr = formatDate(from);
  if (!to) return fromStr;
  const toStr = formatDate(to);
  if (fromStr === toStr) return fromStr;
  return `${fromStr} — ${toStr}`;
}

export function formatRatePerKm(rate: number, km?: number | null) {
  if (!km || km <= 0) return "—";
  return `${Math.round(rate / km).toLocaleString("ru-RU")} ₽/км`;
}

/** Вес хранится в БД в килограммах, но заказчикам показываем в тоннах — привычная единица для сборных партий. */
function formatTons(kg: number): string {
  return (kg / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 });
}

export function formatCargoWeightDisplay(order: {
  cargoWeight?: number | null;
  cargoWeightMin?: number | null;
  containerTypeDetailed?: string | null;
}) {
  const tareKg = getContainerTareKg(order.containerTypeDetailed);
  if (order.cargoWeightMin != null && order.cargoWeight != null) {
    return {
      cargo: `${formatTons(order.cargoWeightMin)}–${formatTons(order.cargoWeight)} т`,
      tare: `${formatTons(tareKg)} т`,
    };
  }
  if (order.cargoWeight != null) {
    return {
      cargo: `${formatTons(order.cargoWeight)} т`,
      tare: `${formatTons(tareKg)} т`,
    };
  }
  return { cargo: "—", tare: tareKg ? `${formatTons(tareKg)} т` : null };
}

export function adjustRateForVat(rate: number, orderVat: string | null | undefined, viewerVat: string | null | undefined) {
  const orderRate = VAT_RATES[orderVat || "no_vat"] ?? 0;
  const viewerRate = VAT_RATES[viewerVat || "no_vat"] ?? 0;
  if (orderRate === viewerRate) return rate;
  const net = rate / (1 + orderRate);
  return net * (1 + viewerRate);
}

export function buildOrderWhereFromParams(
  params: URLSearchParams,
  baseWhere: Record<string, unknown> = {}
) {
  const where: Record<string, unknown> = { ...baseWhere };
  const status = params.get("status");
  const group = params.get("group");
  const pickupCity = params.get("pickupCity")?.trim();
  const dropoffCity = params.get("dropoffCity")?.trim();
  const q = params.get("q")?.trim();
  const portCode = params.get("portCode")?.trim();
  const orderDirection = params.get("orderDirection")?.trim();
  const containerType = params.get("containerType")?.trim();
  const adrClass = params.get("adrClass")?.trim();
  const minWeight = params.get("minWeight");
  const maxWeight = params.get("maxWeight");
  const readyDateFrom = params.get("readyDateFrom")?.trim();
  const readyDateTo = params.get("readyDateTo")?.trim();
  const readyDatePlusDays = params.get("readyDatePlusDays")?.trim();
  const dropoffPortCode = params.get("dropoffPortCode")?.trim();
  const dropoffRadius = params.get("dropoffRadius")?.trim();
  const packaging = params.get("packaging")?.trim();

  if (status) where.status = status;
  if (group && group in SHIPPER_STATUS_GROUPS && group !== "active" && group !== "in_progress") {
    where.status = { in: SHIPPER_STATUS_GROUPS[group as keyof typeof SHIPPER_STATUS_GROUPS].statuses };
  }

  const and: Record<string, unknown>[] = [];
  if (pickupCity) and.push({ pickupCity: { contains: pickupCity, mode: "insensitive" } });
  if (dropoffCity) and.push({ dropoffCity: { contains: dropoffCity, mode: "insensitive" } });
  if (q) {
    and.push({
      OR: [
        { orderNumber: { contains: q, mode: "insensitive" } },
        { pickupCity: { contains: q, mode: "insensitive" } },
        { dropoffCity: { contains: q, mode: "insensitive" } },
        { pickupAddress: { contains: q, mode: "insensitive" } },
        { dropoffAddress: { contains: q, mode: "insensitive" } },
        { cargoName: { contains: q, mode: "insensitive" } },
        { cargoType: { contains: q, mode: "insensitive" } },
        { shippingLine: { contains: q, mode: "insensitive" } },
        { portCode: { contains: q, mode: "insensitive" } },
        { containerTypeDetailed: { contains: q, mode: "insensitive" } },
        { packaging: { contains: q, mode: "insensitive" } },
        { customsAddress: { contains: q, mode: "insensitive" } },
        { dropoffContact: { contains: q, mode: "insensitive" } },
        { pickupContact: { contains: q, mode: "insensitive" } },
        { status: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (portCode) and.push({ portCode });
  if (dropoffPortCode) and.push({ portCode: dropoffPortCode, orderDirection: "export_backhaul" });
  if (orderDirection) and.push({ orderDirection });
  if (containerType) and.push({ containerTypeDetailed: containerType });
  if (adrClass) and.push({ adrClasses: { has: Number(adrClass) } });
  if (minWeight) {
    and.push({
      OR: [
        { cargoWeight: { gte: Number(minWeight) } },
        { cargoWeightMin: { gte: Number(minWeight) } },
      ],
    });
  }
  if (maxWeight) and.push({ cargoWeight: { lte: Number(maxWeight) } });
  if (packaging) and.push({ packaging });
  if (dropoffRadius && dropoffRadius !== "0") {
    and.push({ dropoffRadiusKm: Number(dropoffRadius) });
  }
  const deliveryDate = params.get("deliveryDate")?.trim();
  if (deliveryDate) {
    and.push({ deliveryDate: { gte: new Date(deliveryDate), lte: new Date(`${deliveryDate}T23:59:59`) } });
  }
  if (readyDateFrom) {
    const from = new Date(readyDateFrom);
    const plusDays = readyDatePlusDays ? Number(readyDatePlusDays) : 0;
    if (plusDays > 0) {
      const to = new Date(from);
      to.setDate(to.getDate() + plusDays);
      to.setHours(23, 59, 59, 999);
      and.push({ readyDate: { gte: from, lte: to } });
    } else if (readyDateTo) {
      and.push({ readyDate: { gte: from, lte: new Date(`${readyDateTo}T23:59:59`) } });
    } else {
      and.push({ readyDate: { gte: from } });
    }
  } else if (readyDateTo) {
    and.push({ readyDate: { lte: new Date(`${readyDateTo}T23:59:59`) } });
  }
  if (and.length) where.AND = and;

  return where;
}

export function orderHasAssignedCarrier(
  trips?: Array<{ carrierCompanyId?: string | null }> | null,
  assignments?: Array<{ status?: string }> | null
) {
  if (assignments?.some((a) => a.status === "confirmed")) return true;
  return !!trips?.some((t) => t.carrierCompanyId);
}

export function isCarrierOwnOrder(order: { orderSource?: string | null }) {
  return order.orderSource === "carrier_own";
}

/* ------------------------------------------------------------------ */
/* Приватность заявки на площадке (P0)                                */
/* ------------------------------------------------------------------ */

/** Заглушка вместо скрытых до принятия полей. */
export const CARRIER_HIDDEN_FIELD = "Доступно после принятия заявки";

interface OrderPrivacyShape {
  pickupAddress?: string | null;
  pickupCoordinates?: string | null;
  pickupContact?: string | null;
  dropoffAddress?: string | null;
  dropoffCoordinates?: string | null;
  dropoffContact?: string | null;
  dropoffContactName?: string | null;
  customsAddress?: string | null;
  specialRequirements?: string | null;
  externalCustomerName?: string | null;
  externalCustomerPhone?: string | null;
  externalCustomerInn?: string | null;
  shipperCompany?: {
    companyName: string;
    [key: string]: unknown;
  } | null;
  [key: string]: unknown;
}

/**
 * Перевозчик до принятия перевозки видит заявку в «витринном» виде — маршрут только
 * по городам, без точных адресов, контактов и реквизитов заказчика. Полные данные
 * открываются, только когда за заказчиком компанией закреплён рейс (accepted = true).
 * Используется и в списках (площадка), и на странице деталей заявки.
 */
export function sanitizeOrderForCarrier<T extends OrderPrivacyShape>(
  order: T,
  { accepted }: { accepted: boolean }
): T {
  if (accepted) return order;

  const sanitized: OrderPrivacyShape = {
    ...order,
    pickupAddress: null,
    pickupCoordinates: null,
    pickupContact: null,
    dropoffAddress: null,
    dropoffCoordinates: null,
    dropoffContact: null,
    dropoffContactName: null,
    customsAddress: null,
    specialRequirements: null,
    externalCustomerName: null,
    externalCustomerPhone: null,
    externalCustomerInn: null,
  };

  if (order.shipperCompany) {
    sanitized.shipperCompany = { companyName: order.shipperCompany.companyName };
  }

  return sanitized as T;
}

export const CARRIER_TRIP_JOURNALS = {
  platform: {
    label: "Заявки RUSINVEST",
    description: "Заявки, принятые с платформы RUSINVEST",
  },
  own: {
    label: "Другие заявки",
    description: "Собственный журнал перевозчика — заявки вне платформы",
  },
} as const;

export type CarrierTripJournalId = keyof typeof CARRIER_TRIP_JOURNALS;
