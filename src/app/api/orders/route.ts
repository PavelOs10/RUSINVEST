import { NextRequest } from "next/server";
import { OrderStatus, UserRole, OrderDirection, CustomsRegime, VatMode, PickupType, ContainerType, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { estimateCityDistance } from "@/lib/distances";
import { getOrderRouteCities } from "@/lib/order-options";
import { generateOrderNumber } from "@/lib/services";
import {
  buildOrderWhereFromParams,
  mapDetailedContainerToLegacy,
  PLATFORM_ORDER_STATUSES,
  MARKETPLACE_ORDER_STATUSES,
  SHIPPER_STATUS_GROUPS,
  orderHasAssignedCarrier,
} from "@/lib/order-options";

const orderInclude = {
  shipperCompany: { select: { companyName: true } },
  trips: {
    select: {
      id: true,
      loadedMiles: true,
      status: true,
      carrierCompanyId: true,
      assignedDriverId: true,
      assignedVehicleId: true,
      createdAt: true,
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: {
        select: {
          truckNumber: true,
          displayName: true,
          makeModel: true,
          assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
        },
      },
      dispatcher: { select: { fullName: true } },
      carrierCompany: { select: { companyName: true } },
      financeRecord: { select: { paymentStatus: true } },
      events: {
        where: { eventType: "accepted" as const },
        orderBy: { eventTime: "asc" as const },
        take: 1,
        include: { createdBy: { select: { fullName: true } } },
      },
    },
    orderBy: { createdAt: "desc" as const },
  },
};

function buildOrderData(
  body: Record<string, unknown>,
  session: { id: string; companyId: string },
  shipperCompanyId: string,
  orderNumber: string
) {
  const containerTypeDetailed = (body.containerTypeDetailed as string) || null;
  const containerType =
    (body.containerType as string) ||
    (containerTypeDetailed ? mapDetailedContainerToLegacy(containerTypeDetailed) : "ft40");
  const pickupCity = body.pickupCity as string;
  const dropoffCity = body.dropoffCity as string;
  const adrClassesRaw = body.adrClasses as number[] | undefined;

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
    dropoffCoordinates: (body.dropoffCoordinates as string) || null,
    pickupContact: (body.pickupContact as string) || null,
    returnContainerRequired: (body.returnContainerRequired as boolean) ?? false,
    readyDate: new Date(body.readyDate as string),
    deliveryDate: body.deliveryDate ? new Date(body.deliveryDate as string) : null,
    deliveryTime: (body.deliveryTime as string) || null,
    pickupTimeWindowFrom: body.readyDate ? new Date(body.readyDate as string) : null,
    pickupTimeWindowTo: body.pickupTimeWindowTo ? new Date(body.pickupTimeWindowTo as string) : null,
    ratePrice: body.ratePrice as number,
    currency: (body.currency as string) || "RUB",
    paymentTerms: body.paymentTerms as string,
    specialRequirements: body.specialRequirements as string,
    status: ((body.status as string) || "published") as OrderStatus,
    orderDirection: body.orderDirection as OrderDirection,
    portCode: body.portCode as string,
    cargoWeight: body.cargoWeight as number,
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
    distanceKm: (() => {
      const { from, to } = getOrderRouteCities({
        pickupCity,
        dropoffCity,
        portCode: body.portCode as string,
        orderDirection: body.orderDirection as string,
      });
      return estimateCityDistance(from, to);
    })(),
  };
}

function filterOpenMarketplace<T extends { trips?: Array<{ carrierCompanyId?: string | null }> }>(orders: T[]) {
  return orders.filter((o) => !orderHasAssignedCarrier(o.trips));
}

function filterShipperGroup<T extends { status: string; trips?: Array<{ carrierCompanyId?: string | null }> }>(
  orders: T[],
  group: string
) {
  if (group === "active") {
    return orders.filter(
      (o) =>
        SHIPPER_STATUS_GROUPS.active.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.active.statuses[number]) &&
        !orderHasAssignedCarrier(o.trips)
    );
  }
  if (group === "in_progress") {
    return orders.filter(
      (o) =>
        orderHasAssignedCarrier(o.trips) ||
        SHIPPER_STATUS_GROUPS.in_progress.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.in_progress.statuses[number])
    );
  }
  if (group === "waiting") {
    return orders.filter((o) => SHIPPER_STATUS_GROUPS.waiting.statuses.includes(o.status as "draft"));
  }
  if (group === "completed") {
    return orders.filter((o) =>
      SHIPPER_STATUS_GROUPS.completed.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.completed.statuses[number])
    );
  }
  return orders;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);

    if (searchParams.get("stats") === "1" && (session.role === "shipper" || session.role === "shipping_line")) {
      const base: Record<string, unknown> =
        session.role === "shipping_line"
          ? {}
          : { shipperCompanyId: session.companyId };

      if (session.role === "shipping_line") {
        const company = await prisma.company.findUnique({
          where: { id: session.companyId },
          select: { shippingLineName: true },
        });
        if (company?.shippingLineName) {
          base.shippingLine = company.shippingLineName;
        }
      }

      const all = await prisma.order.findMany({
        where: base,
        select: { status: true, trips: { select: { carrierCompanyId: true } } },
      });
      const active = all.filter(
        (o) =>
          SHIPPER_STATUS_GROUPS.active.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.active.statuses[number]) &&
          !orderHasAssignedCarrier(o.trips)
      ).length;
      const inProgress = all.filter(
        (o) =>
          orderHasAssignedCarrier(o.trips) ||
          SHIPPER_STATUS_GROUPS.in_progress.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.in_progress.statuses[number])
      ).length;
      const waiting = all.filter((o) => o.status === "draft").length;
      const completed = all.filter((o) =>
        SHIPPER_STATUS_GROUPS.completed.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.completed.statuses[number])
      ).length;
      return apiSuccess({ active, in_progress: inProgress, waiting, completed });
    }

    const baseWhere: Record<string, unknown> = {
      orderSource: "platform",
    };
    const scope = searchParams.get("scope");
    const group = searchParams.get("group");

    if ((scope === "platform" && (session.role === "shipper" || session.role === "shipping_line")) ||
        (scope === "marketplace" && session.role === "carrier_owner")) {
      baseWhere.status = { in: (scope === "platform" ? PLATFORM_ORDER_STATUSES : MARKETPLACE_ORDER_STATUSES) as OrderStatus[] };
    } else if (session.role === "shipper") {
      baseWhere.shipperCompanyId = session.companyId;
    } else if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (company?.shippingLineName) {
        baseWhere.shippingLine = company.shippingLineName;
      }
    }

    const where = buildOrderWhereFromParams(searchParams, baseWhere) as Prisma.OrderWhereInput;

    let orders = await prisma.order.findMany({
      where,
      include: orderInclude,
      orderBy: { createdAt: "desc" },
      take: scope === "platform" || scope === "marketplace" ? 100 : 200,
    });

    if (scope === "platform" || scope === "marketplace") {
      orders = filterOpenMarketplace(orders);
    }

    if ((session.role === "shipper" || session.role === "shipping_line") && group) {
      orders = filterShipperGroup(orders, group);
    }

    return apiSuccess(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipper", "shipping_line", "dispatcher", "admin"] as UserRole[]);
    const body = await request.json();

    let shipperCompanyId =
      session.role === "shipper" || session.role === "shipping_line"
        ? session.companyId
        : body.shipperCompanyId;

    if (!shipperCompanyId) throw new Error("Не указан заказчик");

    const createCount = Math.max(1, Math.min(Number(body.createCount || body.containerCount || 1), 20));
    const created = [];

    for (let i = 0; i < createCount; i++) {
      const orderNumber = await generateOrderNumber();
      const order = await prisma.order.create({
        data: buildOrderData(body, session, shipperCompanyId, orderNumber),
        include: { shipperCompany: true },
      });
      created.push(order);
    }

    return apiSuccess(
      {
        ...created[0],
        id: created[0].id,
        orders: created,
        count: created.length,
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
