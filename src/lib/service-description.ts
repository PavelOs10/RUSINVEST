import { formatOrderRoute } from "@/lib/order-options";
import { formatDriverShortName } from "@/lib/epd-options";

/**
 * Наименование услуги для счёта, акта, УПД и счёта-фактуры. Шаблон задан
 * заказчиком:
 *
 *   Транспортные услуги, маршрут: {маршрут}, водитель: {водитель},
 *   авт.: {марка}, г/н: {номер}, п/п: {номер прицепа}
 *
 * Маршрут — та же строка, что в заявке (`formatOrderRoute`). Прицеп выводится
 * только если он есть. Отсутствующие данные не придумываются: сегмент
 * пропускается, а вызывающий код получает предупреждение.
 */
export type ServiceDescriptionInput = {
  pickupCity?: string | null;
  dropoffCity?: string | null;
  portCode?: string | null;
  customsRegime?: string | null;
  customsAddress?: string | null;
  orderDirection?: string | null;
  driverName?: string | null;
  truckMakeModel?: string | null;
  truckNumber?: string | null;
  trailerNumber?: string | null;
  containerNumber?: string | null;
};

export function formatContainerNumber(input?: string | string[] | null) {
  if (Array.isArray(input)) return input.map((v) => String(v || "").trim()).filter(Boolean).join(", ");
  return String(input || "").trim();
}

export type ServiceDescription = {
  text: string;
  route: string;
  warnings: string[];
};

export function buildServiceDescription(input: ServiceDescriptionInput): ServiceDescription {
  const route = formatOrderRoute({
    pickupCity: String(input.pickupCity || "").trim(),
    dropoffCity: String(input.dropoffCity || "").trim(),
    portCode: input.portCode,
    customsRegime: input.customsRegime,
    customsAddress: input.customsAddress,
    orderDirection: input.orderDirection,
  });
  // formatOrderRoute склеивает части через «→», поэтому у пустого маршрута
  // остаются только стрелки и пробелы.
  const hasRoute = route.replace(/[→\s]/g, "").length > 0;

  const driver = formatDriverShortName(input.driverName);
  const truck = String(input.truckMakeModel || "").trim();
  const plate = String(input.truckNumber || "").trim();
  const trailer = String(input.trailerNumber || "").trim();

  const parts = ["Транспортные услуги"];
  const warnings: string[] = [];

  if (hasRoute) parts.push(`маршрут: ${route}`);
  else warnings.push("Не заполнен маршрут — в наименовании услуги его не будет");

  if (driver) parts.push(`водитель: ${driver}`);
  else warnings.push("Не выбран водитель — в наименовании услуги его не будет");

  if (truck) parts.push(`авт.: ${truck}`);
  if (plate) parts.push(`г/н: ${plate}`);
  if (!truck && !plate) {
    warnings.push("Не выбран тягач — в наименовании услуги не будет марки и госномера");
  }

  if (trailer) parts.push(`п/п: ${trailer}`);

  const container = formatContainerNumber(input.containerNumber);
  if (container) parts.push(`контейнер: ${container}`);

  return { text: parts.join(", "), route, warnings };
}
