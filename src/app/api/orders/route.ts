import { NextRequest } from "next/server";
import { OrderStatus, UserRole, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanStartNewOps } from "@/lib/company-access";
import { createPlatformOrders } from "@/lib/create-platform-order";
import { assertCanCreateShipperOrders, shipperCreatedByFilter } from "@/lib/shipper-access";
import {
  buildOrderWhereFromParams,
  PLATFORM_ORDER_STATUSES,
  MARKETPLACE_ORDER_STATUSES,
  SHIPPER_STATUS_GROUPS,
  orderHasAssignedCarrier,
  sanitizeOrderForCarrier,
} from "@/lib/order-options";
import { parseDispatchPriority } from "@/lib/order-intake";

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
      etaAt: true,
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
  assignments: {
    select: {
      id: true,
      status: true,
      carrierCompanyId: true,
      confirmationMethod: true,
      proposedAt: true,
      confirmedAt: true,
      confirmationBasis: true,
      proposedByUserId: true,
      confirmedByUserId: true,
      confirmedBy: { select: { fullName: true } },
      proposedBy: { select: { fullName: true } },
    },
  },
};

function filterOpenMarketplace<
  T extends {
    trips?: Array<{ carrierCompanyId?: string | null }>;
    assignments?: Array<{ status?: string }>;
    financialAdmission?: string | null;
  },
>(orders: T[]) {
  return orders.filter(
    (o) => o.financialAdmission === "admitted" && !orderHasAssignedCarrier(o.trips, o.assignments)
  );
}

function filterShipperGroup<
  T extends {
    status: string;
    trips?: Array<{ carrierCompanyId?: string | null }>;
    assignments?: Array<{ status?: string }>;
  },
>(orders: T[], group: string) {
  if (group === "active") {
    return orders.filter(
      (o) =>
        SHIPPER_STATUS_GROUPS.active.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.active.statuses[number]) &&
        !orderHasAssignedCarrier(o.trips, o.assignments)
    );
  }
  if (group === "in_progress") {
    return orders.filter(
      (o) =>
        !SHIPPER_STATUS_GROUPS.completed.statuses.includes(
          o.status as typeof SHIPPER_STATUS_GROUPS.completed.statuses[number]
        ) &&
        (orderHasAssignedCarrier(o.trips, o.assignments) ||
          SHIPPER_STATUS_GROUPS.in_progress.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.in_progress.statuses[number]))
    );
  }
  if (group === "waiting") {
    return orders.filter((o) =>
      SHIPPER_STATUS_GROUPS.waiting.statuses.includes(
        o.status as (typeof SHIPPER_STATUS_GROUPS.waiting.statuses)[number]
      )
    );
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
          : { shipperCompanyId: session.companyId, ...shipperCreatedByFilter(session) };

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
        where: { ...base, markedForDeletion: false },
        select: { status: true, trips: { select: { carrierCompanyId: true } }, assignments: { select: { status: true } } },
      });
      const active = all.filter(
        (o) =>
          SHIPPER_STATUS_GROUPS.active.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.active.statuses[number]) &&
          !orderHasAssignedCarrier(o.trips, o.assignments)
      ).length;
      const inProgress = all.filter(
        (o) =>
          !SHIPPER_STATUS_GROUPS.completed.statuses.includes(
            o.status as typeof SHIPPER_STATUS_GROUPS.completed.statuses[number]
          ) &&
          (orderHasAssignedCarrier(o.trips, o.assignments) ||
            SHIPPER_STATUS_GROUPS.in_progress.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.in_progress.statuses[number]))
      ).length;
      const waiting = all.filter((o) =>
        SHIPPER_STATUS_GROUPS.waiting.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.waiting.statuses[number])
      ).length;
      const completed = all.filter((o) =>
        SHIPPER_STATUS_GROUPS.completed.statuses.includes(o.status as typeof SHIPPER_STATUS_GROUPS.completed.statuses[number])
      ).length;
      return apiSuccess({ active, in_progress: inProgress, waiting, completed });
    }

    const baseWhere: Record<string, unknown> = {
      orderSource: "platform",
      markedForDeletion: searchParams.get("deleted") === "1",
    };
    const scope = searchParams.get("scope");
    const group = searchParams.get("group");

    if (scope === "platform" && session.role === "shipper") {
      throw new Error("FORBIDDEN");
    }

    if (scope === "proposed" && session.role === "carrier_owner") {
      baseWhere.financialAdmission = "admitted";
      baseWhere.assignments = {
        some: { status: "proposed", carrierCompanyId: session.companyId },
      };
    } else if ((scope === "platform" && session.role === "shipping_line") ||
        (scope === "marketplace" && session.role === "carrier_owner")) {
      baseWhere.status = { in: (scope === "platform" ? PLATFORM_ORDER_STATUSES : MARKETPLACE_ORDER_STATUSES) as OrderStatus[] };
      baseWhere.financialAdmission = "admitted";
      baseWhere.assignments = { none: { status: "confirmed" } };
    } else if (session.role === "shipper") {
      baseWhere.shipperCompanyId = session.companyId;
      Object.assign(baseWhere, shipperCreatedByFilter(session));
    } else if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (company?.shippingLineName) {
        baseWhere.shippingLine = company.shippingLineName;
      }
    } else if (session.role === "dispatcher" || session.role === "admin") {
      const intake = searchParams.get("intakeChannel");
      const priority = parseDispatchPriority(searchParams.get("dispatchPriority"));
      const queue = searchParams.get("queue");
      if (intake === "cabinet" || intake === "api" || intake === "rusinvest_manual") {
        baseWhere.intakeChannel = intake;
      }
      if (priority) baseWhere.dispatchPriority = priority;
      if (queue === "assign") {
        baseWhere.financialAdmission = "admitted";
        baseWhere.status = { in: ["verified", "published"] as OrderStatus[] };
        baseWhere.assignments = { none: { status: "confirmed" } };
      } else if (searchParams.get("status") === "awaiting_financial_decision" || searchParams.get("includePendingFinance") === "1") {
        /* явный просмотр очереди финрешения */
      } else {
        baseWhere.financialAdmission = "admitted";
        if (!searchParams.get("status")) {
          baseWhere.status = { not: "awaiting_financial_decision" };
        }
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
    if (scope === "proposed") {
      orders = orders.filter(
        (o) =>
          o.financialAdmission === "admitted" &&
          o.assignments.some((a) => a.status === "proposed" && a.carrierCompanyId === session.companyId) &&
          !o.assignments.some((a) => a.status === "confirmed")
      );
    }

    if ((session.role === "shipper" || session.role === "shipping_line") && group) {
      orders = filterShipperGroup(orders, group);
    }

    // P0: перевозчик до принятия перевозки не должен видеть точные адреса,
    // контакты заказчика и реквизиты компании — только город и коммерческие условия.
    if (session.role === "carrier_owner") {
      orders = orders.map((order) => {
        const accepted =
          order.trips.some((t) => t.carrierCompanyId === session.companyId) ||
          order.assignments.some((a) => a.carrierCompanyId === session.companyId && a.status === "confirmed");
        const visible = sanitizeOrderForCarrier(order, { accepted });
        return {
          ...visible,
          assignments: order.assignments.filter((a) => a.carrierCompanyId === session.companyId),
        };
      });
    }

    return apiSuccess(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipper", "shipping_line", "dispatcher", "admin"] as UserRole[]);
    assertCanStartNewOps(session);
    assertCanCreateShipperOrders(session);
    const body = await request.json();
    if (session.role === "shipper") {
      body.status = "new";
    }
    if (request.headers.get("idempotency-key") && !body.idempotencyKey) {
      body.idempotencyKey = request.headers.get("idempotency-key");
    }

    const shipperCompanyId =
      session.role === "shipper" || session.role === "shipping_line"
        ? session.companyId
        : body.shipperCompanyId;

    if (!shipperCompanyId) throw new Error("Не указан заказчик");

    const intakeChannel =
      session.role === "dispatcher" || session.role === "admin" ? "rusinvest_manual" : "cabinet";
    const created = await createPlatformOrders({
      session,
      body,
      intakeChannel,
      shipperCompanyId: String(shipperCompanyId),
    });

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
