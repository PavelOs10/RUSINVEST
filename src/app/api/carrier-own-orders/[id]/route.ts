import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { rublesToKopecks } from "@/lib/utils";
import { resolveStopsDistanceKm } from "@/lib/distances";
import { derivePickupDropoff, firstFilled, hasPointType } from "@/lib/carrier-own-order-options";
import { mapDetailedContainerToLegacy } from "@/lib/order-options";
import { assertVehicleAssignable } from "@/lib/fleet-problem-service";
import { parseRequiredDocumentTypes } from "@/lib/document-access";
import { ETRN_MAPPING_VERSION } from "@/lib/etrn-ruleset";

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
  invoices: true,
  documents: { include: { uploadedBy: { select: { fullName: true } } } },
  carrierCompany: { select: { companyName: true } },
} as const;

async function getOwnTrip(id: string, session: { role: string; companyId: string }) {
  const trip = await prisma.trip.findUnique({
    where: { id },
    include: tripInclude,
  });
  if (!trip) return null;
  if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) return null;
  if (trip.order.orderSource !== "carrier_own" && !trip.carrierCompanyId) return null;
  return trip;
}

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    return apiSuccess(trip);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const orderUpdate: Record<string, unknown> = {};
    if (typeof body.markedForDeletion === "boolean") {
      orderUpdate.markedForDeletion = body.markedForDeletion;
      orderUpdate.deletionRequestedAt = body.markedForDeletion ? new Date() : null;
      orderUpdate.deletionRequestedById = body.markedForDeletion ? session.id : null;
    }
    const fields = [
      "externalCustomerName",
      "externalCustomerPhone",
      "externalCustomerInn",
      "carrierCustomerId",
      "customerContactName",
      "customerContactPhone",
      "customerContactEmail",
      "paymentForm",
      "paymentConditions",
      "deferredPayment",
      "linkedPlatformOrderId",
      "transportStatus",
      "pickupCity",
      "pickupAddress",
      "dropoffCity",
      "dropoffAddress",
      "cargoName",
      "portCode",
      "terminal",
      "specialRequirements",
    ] as const;
    for (const key of fields) {
      if (body[key] !== undefined) orderUpdate[key] = body[key] || null;
    }
    if (trip.order.orderSource !== "carrier_own") {
      for (const key of [
        "paymentForm",
        "paymentConditions",
        "deferredPayment",
        "externalCustomerPhone",
        "customerContactPhone",
        "customerContactEmail",
        "customerContactName",
        "ratePrice",
      ] as const) {
        delete orderUpdate[key];
      }
    }
    if (body.transportParticipants !== undefined) {
      orderUpdate.transportParticipants = body.transportParticipants || null;
    }
    if (body.etrnMappingVersion !== undefined) {
      orderUpdate.etrnMappingVersion = String(body.etrnMappingVersion || ETRN_MAPPING_VERSION);
    }
    const requiredTypes = parseRequiredDocumentTypes(body.requiredDocumentTypes);
    if (requiredTypes !== undefined) orderUpdate.requiredDocumentTypes = requiredTypes;
    if (body.action === "mark_for_deletion" || body.markedForDeletion === true) {
      orderUpdate.markedForDeletion = true;
      orderUpdate.deletionRequestedAt = new Date();
      orderUpdate.deletionRequestedById = session.id;
    }
    if (body.action === "unmark_for_deletion" || body.markedForDeletion === false) {
      orderUpdate.markedForDeletion = false;
      orderUpdate.deletionRequestedAt = null;
      orderUpdate.deletionRequestedById = null;
    }
    if (body.readyDate !== undefined) orderUpdate.readyDate = new Date(body.readyDate);
    if (body.ratePrice !== undefined && trip.order.orderSource === "carrier_own") {
      orderUpdate.ratePrice = body.ratePrice;
    }
    if (body.orderDirection !== undefined) {
      orderUpdate.orderDirection = body.orderDirection === "export_backhaul" ? "export_backhaul" : "import_route";
    }

    const tripUpdate: Record<string, unknown> = {};
    if (body.assignedVehicleId !== undefined) tripUpdate.assignedVehicleId = body.assignedVehicleId || null;
    if (body.assignedDriverId !== undefined) tripUpdate.assignedDriverId = body.assignedDriverId || null;
    if (body.assignedDriver2Id !== undefined) tripUpdate.assignedDriver2Id = body.assignedDriver2Id || null;
    const nextDriver = (body.assignedDriverId !== undefined ? body.assignedDriverId : trip.assignedDriverId) as string | null;
    const nextTruck = (body.assignedVehicleId !== undefined ? body.assignedVehicleId : trip.assignedVehicleId) as string | null;
    const nextTrailer = (body.assignedTrailerId !== undefined
      ? body.assignedTrailerId
      : trip.assignedVehicle?.assignedTrailerId) as string | null;
    const isOwnOrder = trip.order.orderSource === "carrier_own";
    const deletionOnly =
      typeof body.markedForDeletion === "boolean" &&
      Object.keys(body).every((key) => key === "markedForDeletion");
    if (isOwnOrder && !deletionOnly) {
      if (!nextDriver) throw new Error("Укажите водителя");
      if (!nextTruck) throw new Error("Укажите тягач");
      if (!nextTrailer) throw new Error("Укажите прицеп");
    }
    if (nextTruck && nextTruck !== trip.assignedVehicleId) {
      await assertVehicleAssignable(session.companyId, nextTruck, {
        override: Boolean(body.overrideBan),
        reason: body.overrideReason ? String(body.overrideReason) : undefined,
        session,
      });
    }
    if (body.status !== undefined) tripUpdate.status = body.status;
    if (body.pickupCity !== undefined || body.dropoffCity !== undefined) {
      tripUpdate.startCity = body.pickupCity ?? trip.order.pickupCity;
      tripUpdate.endCity = body.dropoffCity ?? trip.order.dropoffCity;
    }
    if (body.ratePrice !== undefined && isOwnOrder) tripUpdate.revenue = body.ratePrice;

    if (body.assignedVehicleId && body.assignedTrailerId) {
      const trailerBusy = await prisma.vehicle.findFirst({
        where: { assignedTrailerId: body.assignedTrailerId, NOT: { id: body.assignedVehicleId } },
        select: { id: true },
      });
      if (trailerBusy) throw new Error("Этот прицеп уже закреплён за другим тягачом");
      await prisma.vehicle
        .update({ where: { id: body.assignedVehicleId }, data: { assignedTrailerId: body.assignedTrailerId } })
        .catch(() => undefined);
    }

    let parsedRoutePoints: Array<Record<string, unknown>> | null = null;
    if (Array.isArray(body.routePoints)) {
      if (!isOwnOrder && session.role === "carrier_owner") {
        return apiError(
          "На платформенном рейсе перевозчик предлагает смену маршрута диспетчеру РУСИНВЕСТ и не применяет точки сам",
          403
        );
      }
      parsedRoutePoints = body.routePoints as Array<Record<string, unknown>>;
      const direction =
        (orderUpdate.orderDirection as string) || trip.order.orderDirection || "import_route";
      if (isOwnOrder) {
        if (direction === "import_route" && !hasPointType(parsedRoutePoints, "empty_return")) {
          throw new Error("Для импорта укажите точку «Возврат порожнего» как полноценную точку маршрута");
        }
        if (direction === "import_route" && !hasPointType(parsedRoutePoints, "unloading")) {
          throw new Error("Для импорта укажите точку разгрузки у получателя");
        }
        if (direction === "export_backhaul") {
          const types = parsedRoutePoints.map((p) => String(p.pointType || ""));
          if (!["empty_pickup", "loading", "port_drop"].every((t) => types.includes(t))) {
            throw new Error("Для экспорта нужны три точки: получение порожнего, загрузка и сдача груженого");
          }
        }
        if (parsedRoutePoints.length < 3) {
          throw new Error("Укажите маршрут минимум из трёх точек");
        }
      }
      const derived = derivePickupDropoff(
        parsedRoutePoints.map((p) => ({
          pointType: String(p.pointType || ""),
          city: p.city ? String(p.city) : "",
          address: p.address ? String(p.address) : "",
        })),
        String(direction)
      );
      if (derived.pickupCity) {
        orderUpdate.pickupCity = derived.pickupCity;
        orderUpdate.pickupAddress = derived.pickupAddress;
        tripUpdate.startCity = derived.pickupCity;
      }
      if (derived.dropoffCity) {
        orderUpdate.dropoffCity = derived.dropoffCity;
        orderUpdate.dropoffAddress = derived.dropoffAddress;
        tripUpdate.endCity = derived.dropoffCity;
      }
      const plannedKm = await resolveStopsDistanceKm(
        parsedRoutePoints.map((p) => ({
          city: p.city ? String(p.city) : "",
          address: p.address ? String(p.address) : "",
        }))
      );
      orderUpdate.distanceKm = plannedKm || null;
      const firstContainer = firstFilled(parsedRoutePoints.map((p) => (p.containerType ? String(p.containerType) : "")));
      if (firstContainer) orderUpdate.containerType = mapDetailedContainerToLegacy(firstContainer);
      const firstCargo = firstFilled(parsedRoutePoints.map((p) => (p.cargoName ? String(p.cargoName) : "")));
      if (firstCargo) orderUpdate.cargoName = firstCargo;
      const firstPort = firstFilled(parsedRoutePoints.map((p) => (p.portCode ? String(p.portCode) : "")));
      if (firstPort) orderUpdate.portCode = firstPort;
      const firstDate = parsedRoutePoints.find((p) => p.plannedDate)?.plannedDate;
      if (firstDate) orderUpdate.readyDate = new Date(String(firstDate));
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(orderUpdate).length) {
        await tx.order.update({ where: { id: trip.orderId }, data: orderUpdate });
      }

      if (parsedRoutePoints) {
        await tx.orderRoutePoint.deleteMany({ where: { orderId: trip.orderId } });
        if (parsedRoutePoints.length) {
          await tx.orderRoutePoint.createMany({
            data: parsedRoutePoints.map((p, index) => ({
              orderId: trip.orderId,
              sortOrder: index,
              pointType: String(p.pointType || "loading"),
              plannedDate: p.plannedDate ? new Date(String(p.plannedDate)) : null,
              timeFrom: p.timeFrom ? String(p.timeFrom) : null,
              timeTo: p.timeTo ? String(p.timeTo) : null,
              portCode: p.portCode ? String(p.portCode) : null,
              city: p.city ? String(p.city) : null,
              address: p.address ? String(p.address) : null,
              containerType: p.containerType ? String(p.containerType) : null,
              weightTons: p.weightTons !== undefined && p.weightTons !== "" ? Number(p.weightTons) : null,
              cargoName: p.cargoName ? String(p.cargoName) : null,
              extras: p.extras ? String(p.extras) : null,
              notes: p.notes ? String(p.notes) : null,
            })),
          });
        }
      }

      if (Object.keys(tripUpdate).length) {
        await tx.trip.update({ where: { id }, data: tripUpdate });
      }

      const financePatch: Record<string, unknown> = {};
      if (body.ratePrice !== undefined) financePatch.revenueAmount = body.ratePrice;
      for (const key of [
        "driverPayment",
        "fuelCostEstimate",
        "platonCost",
        "avtodorCost",
        "perDiemCost",
        "repairCost",
        "extraCosts",
      ] as const) {
        if (body[key] !== undefined) {
          financePatch[key] = body[key] === "" || body[key] == null ? null : Number(body[key]);
        }
      }
      if (body.clientDueDate !== undefined) {
        financePatch.clientDueDate = body.clientDueDate ? new Date(body.clientDueDate) : null;
      }
      if (body.clientPaidAt !== undefined) {
        financePatch.clientPaidAt = body.clientPaidAt ? new Date(body.clientPaidAt) : null;
      }
      if (Object.keys(financePatch).length) {
        await tx.financeRecord.upsert({
          where: { tripId: id },
          create: {
            tripId: id,
            revenueAmount: body.ratePrice ?? Number(trip.order.ratePrice),
            paymentStatus: trip.financeRecord?.paymentStatus || "unpaid",
            ...financePatch,
          },
          update: financePatch,
        });
      }

      if (body.action === "mark_paid" || body.action === "unmark_paid") {
        const paymentStatus = body.action === "mark_paid" ? "paid" : "unpaid";
        await tx.financeRecord.updateMany({
          where: { tripId: id },
          data: { paymentStatus, clientPaidAt: body.action === "mark_paid" ? new Date() : null },
        });
        const invoice = trip.invoices[0];
        if (invoice) {
          await tx.invoice.update({
            where: { id: invoice.id },
            data: {
              status: body.action === "mark_paid" ? "paid" : "issued",
              paidAmount: body.action === "mark_paid" ? invoice.amount : 0,
              paidAt: body.action === "mark_paid" ? new Date() : null,
            },
          });
        }
        if (body.action === "mark_paid") {
          const financeRecord = await tx.financeRecord.findUnique({ where: { tripId: id } });
          if (financeRecord) {
            await tx.payment.create({
              data: {
                financeRecordId: financeRecord.id,
                tripId: id,
                amountKopecks: rublesToKopecks(Number(financeRecord.revenueAmount)),
                method: "bank_transfer",
                createdByUserId: session.id,
              },
            });
          }
          await tx.order.update({ where: { id: trip.orderId }, data: { status: "closed" } });
          await tx.trip.update({ where: { id }, data: { status: "completed" } });
        } else {
          await tx.payment.deleteMany({ where: { tripId: id } });
        }
      }

      if (body.action === "reject_document" && body.documentId) {
        const doc = await tx.document.findFirst({
          where: { id: body.documentId, tripId: id },
        });
        if (doc) {
          await tx.document.update({
            where: { id: doc.id },
            data: {
              verificationStatus: "rejected",
              reviewComment: body.reviewComment || "Документ отклонён перевозчиком (плохое качество скана)",
              reviewedByUserId: session.id,
              reviewedAt: new Date(),
            },
          });
          if (trip.assignedDriverId) {
            const driver = await tx.driver.findUnique({
              where: { id: trip.assignedDriverId },
              select: { fullName: true },
            });
            await tx.notification.create({
              data: {
                companyId: session.companyId,
                type: "document_rejected",
                title: "Документ отклонён",
                body: `Документ по заявке ${trip.order.carrierInternalNumber || trip.order.orderNumber} отклонён. Водитель: ${driver?.fullName || "—"}. ${body.reviewComment || ""}`,
                link: `/carrier/trips/${id}`,
              },
            });
          }
        }
      }

      return tx.trip.findUnique({ where: { id }, include: tripInclude });
    });

    if (
      body.action === "mark_for_deletion" ||
      body.markedForDeletion === true ||
      body.action === "unmark_for_deletion" ||
      body.markedForDeletion === false
    ) {
      const marked = body.action === "mark_for_deletion" || body.markedForDeletion === true;
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: session.companyId,
        userId: session.id,
        action: marked ? "trash_mark" : "trash_restore",
        entityType: "order",
        entityId: trip.orderId,
        summary: marked
          ? `${session.fullName} пометил заявку ${trip.order.orderNumber} на удаление`
          : `${session.fullName} восстановил заявку ${trip.order.orderNumber}`,
        payload: { reason: body.reason || null, comment: body.comment || body.deleteComment || null },
      });
    }

    if (updated?.order) {
      const { signalProspectFromExternalOrder } = await import("@/lib/prospect-customers");
      await signalProspectFromExternalOrder(
        {
          id: updated.order.id,
          orderSource: "carrier_own",
          externalCustomerInn: updated.order.externalCustomerInn,
          externalCustomerName: updated.order.externalCustomerName,
          carrierCustomer: updated.order.carrierCustomer,
        },
        { created: false }
      ).catch(() => undefined);
    }

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const trip = await getOwnTrip(id, session);
    if (!trip) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const hasPaid = trip.financeRecord?.paymentStatus === "paid" || trip.invoices.some((i) => i.status === "paid");
    if (hasPaid && session.role === "admin") throw new Error("Нельзя удалить оплаченную заявку");

    if (session.role !== "admin") {
      await prisma.order.update({
        where: { id: trip.orderId },
        data: {
          markedForDeletion: true,
          deletionRequestedAt: new Date(),
          deletionRequestedById: session.id,
        },
      });
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: session.companyId,
        userId: session.id,
        action: "trash_mark",
        entityType: "order",
        entityId: trip.orderId,
        summary: `${session.fullName} пометил заявку ${trip.order.orderNumber} на удаление`,
      });
      return apiSuccess({ markedForDeletion: true, deleted: false });
    }

    if (hasPaid) throw new Error("Нельзя удалить оплаченную заявку");

    await prisma.$transaction([
      prisma.document.deleteMany({ where: { tripId: id } }),
      prisma.payment.deleteMany({ where: { tripId: id } }),
      prisma.invoice.deleteMany({ where: { tripId: id } }),
      prisma.financeRecord.deleteMany({ where: { tripId: id } }),
      prisma.tripEvent.deleteMany({ where: { tripId: id } }),
      prisma.orderRoutePoint.deleteMany({ where: { orderId: trip.orderId } }),
      prisma.trip.delete({ where: { id } }),
      prisma.order.delete({ where: { id: trip.orderId } }),
    ]);

    return apiSuccess({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
