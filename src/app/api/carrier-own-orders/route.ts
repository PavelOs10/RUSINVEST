import { NextRequest } from "next/server";
import { PickupType, OrderDirection, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { generateCarrierOwnOrderNumber, generateCarrierInternalNumber } from "@/lib/services";
import { resolveStopsDistanceKm } from "@/lib/distances";
import { derivePickupDropoff, firstFilled, hasPointType } from "@/lib/carrier-own-order-options";
import { mapDetailedContainerToLegacy } from "@/lib/order-options";
import { assertVehicleAssignable } from "@/lib/fleet-problem-service";
import { parseRequiredDocumentTypes } from "@/lib/document-access";
import { ETRN_MAPPING_VERSION } from "@/lib/etrn-ruleset";
import { ensureTripInspectionTasks } from "@/lib/inspection-service";

const tripInclude = {
  order: {
    include: {
      routePoints: { orderBy: { sortOrder: "asc" as const } },
      carrierCustomer: { include: { contacts: true } },
    },
  },
  assignedDriver: { select: { id: true, fullName: true, phone: true } },
  assignedVehicle: {
    select: {
      id: true,
      truckNumber: true,
      displayName: true,
      makeModel: true,
      assignedTrailerId: true,
      assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true } },
    },
  },
  financeRecord: true,
  invoices: { select: { id: true, amount: true, paidAmount: true, status: true, invoiceNumber: true, dueDate: true } },
  documents: { include: { uploadedBy: { select: { fullName: true } } } },
  carrierCompany: { select: { companyName: true } },
} as const;

function parseRoutePoints(raw: unknown): Prisma.OrderRoutePointCreateWithoutOrderInput[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((p, index) => {
    const point = (p || {}) as Record<string, unknown>;
    return {
      sortOrder: index,
      pointType: String(point.pointType || "loading"),
      plannedDate: point.plannedDate ? new Date(String(point.plannedDate)) : null,
      timeFrom: point.timeFrom ? String(point.timeFrom) : null,
      timeTo: point.timeTo ? String(point.timeTo) : null,
      portCode: point.portCode ? String(point.portCode) : null,
      city: point.city ? String(point.city) : null,
      address: point.address ? String(point.address) : null,
      containerType: point.containerType ? String(point.containerType) : null,
      weightTons: point.weightTons !== undefined && point.weightTons !== "" ? Number(point.weightTons) : null,
      cargoName: point.cargoName ? String(point.cargoName) : null,
      extras: point.extras ? String(point.extras) : null,
      notes: point.notes ? String(point.notes) : null,
      loadingMethod: point.loadingMethod ? String(point.loadingMethod) : null,
      volumeM3: point.volumeM3 !== undefined && point.volumeM3 !== "" ? Number(point.volumeM3) : null,
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { searchParams } = new URL(request.url);

    const deleted = searchParams.get("deleted") === "1";
    const orderWhere =
      session.role === "admin"
        ? { orderSource: "carrier_own" as const, markedForDeletion: deleted }
        : {
            orderSource: "carrier_own" as const,
            ownerCarrierCompanyId: session.companyId,
            markedForDeletion: deleted,
          };

    const trips = await prisma.trip.findMany({
      where: {
        ...(session.role === "carrier_owner" ? { carrierCompanyId: session.companyId } : {}),
        order: orderWhere,
      },
      include: tripInclude,
      orderBy: { createdAt: "desc" },
    });

    if (searchParams.get("format") === "trips") {
      return apiSuccess(trips);
    }

    const orders = await prisma.order.findMany({
      where: orderWhere,
      include: {
        ownerCarrierCompany: { select: { companyName: true } },
        trips: { include: tripInclude, orderBy: { createdAt: "desc" } },
      },
      orderBy: { createdAt: "desc" },
    });

    return apiSuccess(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"]);
    const body = await request.json();

    if (body.copyFromTripId) {
      const source = await prisma.trip.findFirst({
        where: {
          id: String(body.copyFromTripId),
          carrierCompanyId: session.companyId,
          order: { orderSource: "carrier_own" },
        },
        include: { order: { include: { routePoints: { orderBy: { sortOrder: "asc" } } } } },
      });
      if (!source) return apiError("Исходная заявка не найдена", 404);
      body.externalCustomerName = source.order.externalCustomerName;
      body.externalCustomerInn = source.order.externalCustomerInn;
      body.externalCustomerPhone = source.order.externalCustomerPhone;
      body.ratePrice = source.order.ratePrice;
      body.orderDirection = source.order.orderDirection;
      body.routePoints = source.order.routePoints;
      body.paymentForm = source.order.paymentForm;
      body.paymentConditions = source.order.paymentConditions;
      body.specialRequirements = source.order.specialRequirements;
      body.transportParticipants = source.order.transportParticipants;
      body.requiredDocumentTypes = source.order.requiredDocumentTypes;
      body.etrnMappingVersion = source.order.etrnMappingVersion;
    }

    const externalCustomerName = String(body.externalCustomerName || "").trim();
    const ratePrice = Number(body.ratePrice);
    const routePoints = parseRoutePoints(body.routePoints);
    const orderDirection: OrderDirection =
      body.orderDirection === "export_backhaul" ? "export_backhaul" : "import_route";

    if (!externalCustomerName) throw new Error("Укажите заказчика");
    if (!Number.isFinite(ratePrice) || ratePrice <= 0) throw new Error("Укажите ставку");
    if (routePoints.length < 3) throw new Error("Укажите маршрут минимум из трёх точек");
    if (orderDirection === "import_route" && !hasPointType(routePoints, "empty_return")) {
      throw new Error("Для импорта укажите точку «Возврат порожнего» как полноценную точку маршрута");
    }
    if (orderDirection === "import_route" && !hasPointType(routePoints, "unloading")) {
      throw new Error("Для импорта укажите точку разгрузки у получателя");
    }
    if (orderDirection === "export_backhaul") {
      const types = routePoints.map((p) => p.pointType);
      if (!["empty_pickup", "loading", "port_drop"].every((t) => types.includes(t))) {
        throw new Error("Для экспорта нужны три точки: получение порожнего, загрузка и сдача груженого");
      }
    }

    const derived = derivePickupDropoff(routePoints, orderDirection);
    const finalPickupCity = derived.pickupCity || String(body.pickupCity || "").trim();
    const finalPickupAddress = derived.pickupAddress || String(body.pickupAddress || finalPickupCity).trim();
    const finalDropoffCity = derived.dropoffCity || String(body.dropoffCity || "").trim();
    const finalDropoffAddress = derived.dropoffAddress || String(body.dropoffAddress || finalDropoffCity).trim();
    if (!finalPickupCity || !finalDropoffCity) throw new Error("Укажите города в точках маршрута");
    if (!String(body.assignedDriverId || "").trim()) throw new Error("Укажите водителя");
    if (!String(body.assignedVehicleId || "").trim()) throw new Error("Укажите тягач");
    await assertVehicleAssignable(session.companyId, String(body.assignedVehicleId), {
      override: Boolean(body.overrideBan),
      reason: body.overrideReason ? String(body.overrideReason) : undefined,
      session,
    });
    if (!String(body.assignedTrailerId || "").trim()) throw new Error("Укажите прицеп");

    const plannedKm = await resolveStopsDistanceKm(routePoints);
    const firstContainer = firstFilled(routePoints.map((p) => p.containerType));
    const firstCargo = firstFilled(routePoints.map((p) => p.cargoName)) || (body.cargoName as string) || "Груз";
    const firstPort = firstFilled(routePoints.map((p) => p.portCode)) || (body.portCode as string) || null;
    const firstDate = routePoints.find((p) => p.plannedDate)?.plannedDate;
    const readyDate = firstDate
      ? new Date(firstDate as Date | string)
      : body.readyDate
        ? new Date(body.readyDate as string)
        : new Date();

    const company = await prisma.company.findUnique({
      where: { id: session.companyId },
      select: { companyName: true },
    });
    const orderNumber = await generateCarrierOwnOrderNumber();
    const carrierInternalNumber = await generateCarrierInternalNumber(
      session.companyId,
      company?.companyName || session.companyName || "СВ"
    );
    const assignedVehicleId = (body.assignedVehicleId as string) || null;
    const assignedTrailerId = (body.assignedTrailerId as string) || null;
    const assignedDriver2Id = (body.assignedDriver2Id as string) || null;

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber,
          carrierInternalNumber,
          shipperCompanyId: session.companyId,
          createdByUserId: session.id,
          orderSource: "carrier_own",
          ownerCarrierCompanyId: session.companyId,
          externalCustomerName,
          externalCustomerPhone: (body.externalCustomerPhone as string) || null,
          externalCustomerInn: (body.externalCustomerInn as string) || null,
          carrierCustomerId: (body.carrierCustomerId as string) || null,
          customerContactName: (body.customerContactName as string) || null,
          customerContactPhone: (body.customerContactPhone as string) || null,
          customerContactEmail: (body.customerContactEmail as string) || null,
          paymentForm: (body.paymentForm as string) || null,
          paymentConditions: (body.paymentConditions as string) || null,
          deferredPayment: (body.deferredPayment as string) || null,
          transportStatus: (body.transportStatus as string) || null,
          specialRequirements: (body.specialRequirements as string) || null,
          distanceKm: plannedKm || null,
          actualDistanceKm: null,
          containerType: firstContainer ? mapDetailedContainerToLegacy(firstContainer) : "ft40",
          pickupType: "warehouse" as PickupType,
          pickupAddress: finalPickupAddress,
          pickupCity: finalPickupCity,
          dropoffAddress: finalDropoffAddress,
          dropoffCity: finalDropoffCity,
          orderDirection,
          portCode: firstPort,
          terminal: (body.terminal as string) || null,
          readyDate,
          ratePrice,
          rateUnit: "total",
          currency: (body.currency as string) || "RUB",
          paymentTerms: null,
          cargoName: firstCargo,
          status: "in_progress",
          transportParticipants: body.transportParticipants || undefined,
          etrnMappingVersion: String(body.etrnMappingVersion || ETRN_MAPPING_VERSION),
          requiredDocumentTypes: parseRequiredDocumentTypes(body.requiredDocumentTypes) || [],
          routePoints: routePoints.length ? { create: routePoints } : undefined,
        },
      });

      if (assignedVehicleId && assignedTrailerId) {
        const trailerBusy = await tx.vehicle.findFirst({
          where: { assignedTrailerId, NOT: { id: assignedVehicleId } },
          select: { id: true },
        });
        if (trailerBusy) throw new Error("Этот прицеп уже закреплён за другим тягачом");
        await tx.vehicle
          .update({
            where: { id: assignedVehicleId },
            data: { assignedTrailerId },
          })
          .catch(() => undefined);
      }

      const trip = await tx.trip.create({
        data: {
          orderId: order.id,
          carrierCompanyId: session.companyId,
          assignedVehicleId,
          assignedDriverId: (body.assignedDriverId as string) || null,
          assignedDriver2Id,
          startCity: finalPickupCity,
          endCity: finalDropoffCity,
          status: "accepted",
          revenue: ratePrice,
        },
        include: tripInclude,
      });

      await tx.financeRecord.create({
        data: {
          tripId: trip.id,
          revenueAmount: ratePrice,
          paymentStatus: "unpaid",
          driverPayment: body.driverPayment != null ? Number(body.driverPayment) : null,
          fuelCostEstimate: body.fuelCostEstimate != null ? Number(body.fuelCostEstimate) : null,
          platonCost: body.platonCost != null ? Number(body.platonCost) : null,
          avtodorCost: body.avtodorCost != null ? Number(body.avtodorCost) : null,
          perDiemCost: body.perDiemCost != null ? Number(body.perDiemCost) : null,
          repairCost: body.repairCost != null ? Number(body.repairCost) : null,
          extraCosts: body.extraCosts != null ? Number(body.extraCosts) : null,
          clientDueDate: body.clientDueDate ? new Date(body.clientDueDate) : null,
          clientPaidAt: body.clientPaidAt ? new Date(body.clientPaidAt) : null,
        },
      });

      return tx.trip.findUnique({ where: { id: trip.id }, include: tripInclude });
    });

    if (result?.id) {
      await ensureTripInspectionTasks({
        companyId: session.companyId,
        tripId: result.id,
        vehicleId: result.assignedVehicleId,
        driverId: result.assignedDriverId,
      });
      const { signalProspectFromExternalOrder } = await import("@/lib/prospect-customers");
      await signalProspectFromExternalOrder(
        {
          id: result.order.id,
          orderSource: "carrier_own",
          externalCustomerInn: result.order.externalCustomerInn,
          externalCustomerName: result.order.externalCustomerName,
          carrierCustomer: result.order.carrierCustomer,
        },
        { created: true }
      ).catch(() => undefined);
    }

    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
