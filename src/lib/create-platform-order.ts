import {
  OrderStatus,
  OrderDirection,
  CustomsRegime,
  VatMode,
  PickupType,
  ContainerType,
  OrderIntakeChannel,
} from "@prisma/client";
import prisma from "@/lib/prisma";
import { resolveRouteDistance } from "@/lib/distances";
import { geocode } from "@/lib/yandex";
import { getOrderRouteCities, mapDetailedContainerToLegacy } from "@/lib/order-options";
import { generateOrderNumber } from "@/lib/services";
import { isValidContainerNumber, normalizeContainerNumber } from "@/lib/formatters";
import { applyFinancialAdmission } from "@/lib/financial-admission";
import { parseDispatchPriority } from "@/lib/order-intake";

interface OrderGeo {
  pickupCoordinates: string | null;
  dropoffCoordinates: string | null;
  distanceKm: number;
}

async function resolveOrderGeo(body: Record<string, unknown>): Promise<OrderGeo> {
  const pickupCity = (body.pickupCity as string) || "";
  const dropoffCity = (body.dropoffCity as string) || "";
  const pickupAddress = (body.pickupAddress as string) || "";
  const dropoffAddress = (body.dropoffAddress as string) || "";

  const pickupQuery = [pickupCity, pickupAddress].filter(Boolean).join(", ");
  const dropoffQuery = [dropoffCity, dropoffAddress].filter(Boolean).join(", ");

  const { from, to } = getOrderRouteCities({
    pickupCity,
    dropoffCity,
    portCode: body.portCode as string,
    orderDirection: body.orderDirection as string,
  });

  const [pickupPoint, dropoffPoint, route] = await Promise.all([
    pickupQuery ? geocode(pickupQuery) : Promise.resolve(null),
    dropoffQuery ? geocode(dropoffQuery) : Promise.resolve(null),
    resolveRouteDistance(from, to, { mode: "truck" }),
  ]);

  return {
    pickupCoordinates:
      (body.pickupCoordinates as string) ||
      (pickupPoint ? `${pickupPoint.lat},${pickupPoint.lng}` : null),
    dropoffCoordinates:
      (body.dropoffCoordinates as string) ||
      (dropoffPoint ? `${dropoffPoint.lat},${dropoffPoint.lng}` : null),
    distanceKm: route.km,
  };
}

function buildOrderData(
  body: Record<string, unknown>,
  session: { id: string },
  shipperCompanyId: string,
  orderNumber: string,
  intakeChannel: OrderIntakeChannel,
  containerTypeOverride?: string,
  geo?: OrderGeo,
  cargoWeightOverrideKg?: number | null
) {
  const containerTypeDetailed = containerTypeOverride || (body.containerTypeDetailed as string) || null;
  const containerType =
    (body.containerType as string) ||
    (containerTypeDetailed ? mapDetailedContainerToLegacy(containerTypeDetailed) : "ft40");
  const pickupCity = body.pickupCity as string;
  const dropoffCity = body.dropoffCity as string;
  const adrClassesRaw = body.adrClasses as number[] | undefined;
  const cargoWeight =
    cargoWeightOverrideKg != null ? cargoWeightOverrideKg : (body.cargoWeight as number);
  const dispatchPriority =
    intakeChannel === "rusinvest_manual" ? parseDispatchPriority(body.dispatchPriority) : null;

  return {
    orderNumber,
    shipperCompanyId,
    createdByUserId: session.id,
    cargoName: body.cargoName as string,
    cargoType: body.cargoType as string,
    containerType: containerType as ContainerType,
    containerTypeDetailed,
    containerCount: 1,
    pickupType: ((body.pickupType as string) || "terminal") as PickupType,
    pickupPointName: body.pickupPointName as string,
    pickupAddress: body.pickupAddress as string,
    pickupCity,
    dropoffPointName: body.dropoffPointName as string,
    dropoffAddress: body.dropoffAddress as string,
    dropoffCity,
    dropoffContact: (body.dropoffContact as string) || null,
    dropoffContactName: (body.dropoffContactName as string) || null,
    acceptedVatModes: Array.isArray(body.acceptedVatModes)
      ? (body.acceptedVatModes as string[])
      : body.vatMode
        ? [body.vatMode as string]
        : [],
    dropoffCoordinates: geo?.dropoffCoordinates ?? (body.dropoffCoordinates as string) ?? null,
    pickupCoordinates: geo?.pickupCoordinates ?? (body.pickupCoordinates as string) ?? null,
    pickupContact: (body.pickupContact as string) || null,
    returnContainerRequired: (body.returnContainerRequired as boolean) ?? false,
    readyDate: new Date(body.readyDate as string),
    deliveryDate: body.deliveryDate ? new Date(body.deliveryDate as string) : null,
    deliveryTime: (body.deliveryTime as string) || null,
    pickupTimeWindowFrom: body.readyDate ? new Date(body.readyDate as string) : null,
    pickupTimeWindowTo: body.pickupTimeWindowTo ? new Date(body.pickupTimeWindowTo as string) : null,
    ratePrice: body.ratePrice as number,
    rateUnit: body.rateUnit === "per_ton" ? "per_ton" : "total",
    terminal: (body.terminal as string) || null,
    containerNumbers: Array.isArray(body.containerNumbers)
      ? (body.containerNumbers as string[]).filter(Boolean)
      : [],
    containerTypesList: Array.isArray(body.containerTypesList)
      ? (body.containerTypesList as string[]).filter(Boolean)
      : [],
    currency: (body.currency as string) || "RUB",
    paymentTerms: body.paymentTerms as string,
    specialRequirements: body.specialRequirements as string,
    status: ((body.status as string) || "published") as OrderStatus,
    orderDirection: body.orderDirection as OrderDirection,
    portCode: body.portCode as string,
    cargoWeight,
    cargoWeightMin: body.cargoWeightMin != null ? Number(body.cargoWeightMin) : null,
    totalWeightEstimate: body.totalWeightEstimate as number,
    customsRegime: body.customsRegime as CustomsRegime,
    customsAddress: body.customsAddress as string,
    shippingLine: body.shippingLine as string,
    vatMode: body.vatMode as VatMode,
    packaging: (body.packaging as string) || null,
    isDangerousCargo: (body.isDangerousCargo as boolean) ?? false,
    adrClasses: Array.isArray(adrClassesRaw) ? adrClassesRaw.map(Number) : [],
    dropoffRadiusKm: body.dropoffRadiusKm ? Number(body.dropoffRadiusKm) : null,
    containerCarryMode: (body.containerCarryMode as string) || null,
    transportParticipants: body.transportParticipants || undefined,
    etrnMappingVersion: (body.etrnMappingVersion as string) || "2026-09",
    requiredDocumentTypes: Array.isArray(body.requiredDocumentTypes)
      ? (body.requiredDocumentTypes as string[]).filter(Boolean)
      : [],
    intakeChannel,
    dispatchPriority: dispatchPriority || "normal",
    distanceKm: geo?.distanceKm ?? 0,
    externalId: body.externalId ? String(body.externalId).trim() : undefined,
    idempotencyKey: body.idempotencyKey ? String(body.idempotencyKey).trim() : undefined,
  };
}

export async function platformOrderMutableFields(body: Record<string, unknown>) {
  const geo = await resolveOrderGeo(body);
  const data = buildOrderData(body, { id: "unused" }, "unused", "unused", "cabinet", undefined, geo);
  return {
    cargoName: data.cargoName,
    cargoType: data.cargoType,
    containerType: data.containerType,
    containerTypeDetailed: data.containerTypeDetailed,
    containerCount: data.containerCount,
    pickupType: data.pickupType,
    pickupPointName: data.pickupPointName,
    pickupAddress: data.pickupAddress,
    pickupCity: data.pickupCity,
    dropoffPointName: data.dropoffPointName,
    dropoffAddress: data.dropoffAddress,
    dropoffCity: data.dropoffCity,
    dropoffContact: data.dropoffContact,
    dropoffContactName: data.dropoffContactName,
    acceptedVatModes: data.acceptedVatModes,
    dropoffCoordinates: data.dropoffCoordinates,
    pickupCoordinates: data.pickupCoordinates,
    pickupContact: data.pickupContact,
    returnContainerRequired: data.returnContainerRequired,
    readyDate: data.readyDate,
    deliveryDate: data.deliveryDate,
    deliveryTime: data.deliveryTime,
    pickupTimeWindowFrom: data.pickupTimeWindowFrom,
    pickupTimeWindowTo: data.pickupTimeWindowTo,
    ratePrice: data.ratePrice,
    rateUnit: data.rateUnit,
    terminal: data.terminal,
    containerNumbers: data.containerNumbers,
    containerTypesList: data.containerTypesList,
    currency: data.currency,
    paymentTerms: data.paymentTerms,
    specialRequirements: data.specialRequirements,
    ...(body.status ? { status: data.status } : {}),
    orderDirection: data.orderDirection,
    portCode: data.portCode,
    cargoWeight: data.cargoWeight,
    cargoWeightMin: data.cargoWeightMin,
    totalWeightEstimate: data.totalWeightEstimate,
    customsRegime: data.customsRegime,
    customsAddress: data.customsAddress,
    shippingLine: data.shippingLine,
    vatMode: data.vatMode,
    packaging: data.packaging,
    isDangerousCargo: data.isDangerousCargo,
    adrClasses: data.adrClasses,
    dropoffRadiusKm: data.dropoffRadiusKm,
    containerCarryMode: data.containerCarryMode,
    transportParticipants: data.transportParticipants,
    etrnMappingVersion: data.etrnMappingVersion,
    requiredDocumentTypes: data.requiredDocumentTypes,
    distanceKm: data.distanceKm,
  };
}

export async function createPlatformOrders(params: {
  session: { id: string; companyId: string; role: string; fullName: string };
  body: Record<string, unknown>;
  intakeChannel: OrderIntakeChannel;
  shipperCompanyId: string;
}) {
  const { session, body, intakeChannel, shipperCompanyId } = params;

  const idempotencyKey = String(body.idempotencyKey || "").trim();
  if (idempotencyKey) {
    const existing = await prisma.order.findUnique({ where: { idempotencyKey } });
    if (existing) {
      if (existing.shipperCompanyId !== shipperCompanyId) {
        throw new Error("Ключ идемпотентности уже использован");
      }
      return [existing];
    }
  }
  const externalId = String(body.externalId || "").trim();
  if (externalId) {
    const existing = await prisma.order.findFirst({
      where: { shipperCompanyId, externalId },
    });
    if (existing) return [existing];
  }

  const cargoWeightValue = Number(body.cargoWeight);
  if (!body.cargoWeight || !Number.isFinite(cargoWeightValue) || cargoWeightValue <= 0) {
    throw new Error("Укажите вес груза — поле обязательно и должно быть больше нуля");
  }

  if (Array.isArray(body.containerNumbers)) {
    const invalidContainers = (body.containerNumbers as string[])
      .filter(Boolean)
      .map((n) => normalizeContainerNumber(n))
      .filter((n) => !isValidContainerNumber(n));
    if (invalidContainers.length) {
      throw new Error(
        `Некорректные номера контейнеров (ISO 6346): ${invalidContainers.join(", ")}. Формат: 4 буквы + 7 цифр.`
      );
    }
  }

  const createCount = Math.max(1, Math.min(Number(body.createCount || body.containerCount || 1), 20));
  const cargoWeights = Array.isArray(body.cargoWeights)
    ? (body.cargoWeights as unknown[]).map(Number).filter((n) => Number.isFinite(n) && n > 0)
    : [];

  const requestedTypes =
    Array.isArray(body.containerTypesList) && (body.containerTypesList as string[]).length
      ? (body.containerTypesList as string[]).filter(Boolean)
      : [(body.containerTypeDetailed as string) || ""];
  const typeList = requestedTypes.length ? requestedTypes : [""];
  const geo = await resolveOrderGeo(body);
  const splitCount = cargoWeights.length > 1 ? Math.min(cargoWeights.length, 20) : createCount;
  const created = [];

  for (const type of typeList) {
    for (let i = 0; i < splitCount; i++) {
      const orderNumber = await generateOrderNumber();
      const weightOverride = cargoWeights.length > 1 ? cargoWeights[i] : null;
      const order = await prisma.order.create({
        data: {
          ...buildOrderData(
            {
              ...body,
              externalId: i === 0 && type === typeList[0] ? externalId || undefined : undefined,
              idempotencyKey: i === 0 && type === typeList[0] ? idempotencyKey || undefined : undefined,
            },
            session,
            shipperCompanyId,
            orderNumber,
            intakeChannel,
            type || undefined,
            geo,
            weightOverride
          ),
        },
        include: { shipperCompany: true },
      });
      const admitted = await applyFinancialAdmission(order.id);
      created.push({ ...order, ...admitted });
    }
  }

  try {
    if (
      created[0].financialAdmission === "admitted" &&
      (created[0].status === "published" || created[0].status === "new")
    ) {
      await prisma.notification.create({
        data: {
          role: "dispatcher",
          type: "order_created",
          title: "Новая заявка",
          body: `Заявка ${created[0].orderNumber}: ${created[0].pickupCity} → ${created[0].dropoffCity}${created.length > 1 ? ` (+${created.length - 1})` : ""}`,
          link: `/dispatcher/orders/${created[0].id}`,
        },
      });
    }
  } catch {
    /* уведомления не должны ломать создание заявки */
  }

  return created;
}
