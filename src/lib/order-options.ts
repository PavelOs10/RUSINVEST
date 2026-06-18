import { ContainerType } from "@prisma/client";
import { formatDate } from "@/lib/utils";
import { estimateCityDistance } from "@/lib/distances";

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
  pickupCity?: string;
  dropoffCity?: string;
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
] as const;

export const CARGO_SEARCH_PACKAGING_OPTIONS = [
  { value: "", label: "Любая" },
  ...PACKAGING_OPTIONS.map((p) => ({ value: p, label: p })),
];

export const READY_DATE_PLUS_DAYS_OPTIONS = Array.from({ length: 31 }, (_, i) => ({
  value: String(i),
  label: i === 0 ? "0 дн." : `+${i} дн.`,
}));

export const DIRECTION_TAB_STYLES = {
  import_route: {
    active: "bg-emerald-600 text-white shadow-sm",
    inactive: "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20",
  },
  export_backhaul: {
    active: "bg-brand text-white shadow-sm",
    inactive: "bg-brand/10 text-brand dark:text-brand-light hover:bg-brand/20",
  },
} as const;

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
  in_progress: { label: "В работе", statuses: ["assigned", "in_progress", "docs_pending"] },
  waiting: { label: "В ожидании", statuses: ["draft"] },
  completed: { label: "Завершённые", statuses: ["completed", "closed", "dispute"] },
} as const;

export const PLATFORM_ORDER_STATUSES = ["verified", "published"];
export const MARKETPLACE_ORDER_STATUSES = ["published", "verified"];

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
  pickupCity?: string;
  dropoffCity?: string;
  portCode?: string | null;
  orderDirection?: string | null;
  trips?: Array<{ loadedMiles?: number | null }>;
}) {
  const tripMiles = order.trips?.find((t) => t.loadedMiles && t.loadedMiles > 0)?.loadedMiles;
  if (tripMiles && tripMiles > 0) return Math.round(tripMiles);
  const { from, to } = getOrderRouteCities(order);
  if (from && to) {
    const km = estimateCityDistance(from, to);
    if (km > 0) return km;
  }
  if (order.distanceKm && order.distanceKm > 0) return Math.round(order.distanceKm);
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

/** Статус исполнения заявки для таблиц заказчика/перевозчика */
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
  if (order.status === "completed" || order.status === "closed" || tripStatus === "completed") {
    return "Завершена";
  }
  const inWorkStatuses = [
    "in_progress", "accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned", "issue",
  ];
  if (inWorkStatuses.includes(order.status) || (tripStatus && inWorkStatuses.includes(tripStatus))) {
    return "В работе";
  }
  if (trip?.assignedDriver || trip?.assignedVehicle) {
    return "Машина назначена";
  }
  if (trip?.carrierCompanyId) {
    return "Машина назначена";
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
  if (trip?.assignedDriver?.fullName || trip?.assignedVehicle) {
    return formatDriverVehicleLine(
      trip.assignedDriver,
      trip.assignedVehicle as Parameters<typeof formatDriverVehicleLine>[1]
    );
  }
  if (trip?.carrierCompanyId) return "🔍 Поиск машины";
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

export function formatCargoWeightDisplay(order: {
  cargoWeight?: number | null;
  cargoWeightMin?: number | null;
  containerTypeDetailed?: string | null;
}) {
  const tare = getContainerTareKg(order.containerTypeDetailed);
  if (order.cargoWeightMin != null && order.cargoWeight != null) {
    return {
      cargo: `${order.cargoWeightMin.toLocaleString("ru-RU")}–${order.cargoWeight.toLocaleString("ru-RU")} кг`,
      tare: `+ тара ${tare.toLocaleString("ru-RU")} кг`,
    };
  }
  if (order.cargoWeight != null) {
    return {
      cargo: `${order.cargoWeight.toLocaleString("ru-RU")} кг`,
      tare: `+ тара ${tare.toLocaleString("ru-RU")} кг`,
    };
  }
  return { cargo: "—", tare: null };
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

export function orderHasAssignedCarrier(trips?: Array<{ carrierCompanyId?: string | null }> | null) {
  return !!trips?.some((t) => t.carrierCompanyId);
}

export function isCarrierOwnOrder(order: { orderSource?: string | null }) {
  return order.orderSource === "carrier_own";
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
