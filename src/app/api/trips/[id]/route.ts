import { NextRequest } from "next/server";
import { Prisma, TripEventType, TripStatus, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  checkTripDocumentsComplete,
  finalizeTripCompletion,
  generateBackhaulSuggestions,
} from "@/lib/services";
import { DRIVER_NEXT_STATUS } from "@/lib/constants";
import { syncOrderStatusFromTrip } from "@/lib/order-status-sync";
import { derivePickupDropoff } from "@/lib/carrier-own-order-options";
import { assertVehicleAssignable } from "@/lib/fleet-problem-service";
import { ensureTripInspectionTasks, onTripStatusChanged } from "@/lib/inspection-service";
import { notifyAssignedDriver, persistOrderDocumentKit } from "@/lib/document-access";
import { rejectOrderAssignment, assertTripResourceChange } from "@/lib/order-assignment";
import { stripShipperTripPayload } from "@/lib/privacy";
import { notifyShipperDelay, notifyShipperTripStatus } from "@/lib/notify-shipper";
import { nextTripStatus } from "@/lib/status-transitions";
import { canManageCarrierTransport } from "@/lib/user-management";
import { releaseLimitReservation } from "@/lib/financial-admission";
import { writePlatformActionLog } from "@/lib/nominal-account";

const STATUS_TO_EVENT: Partial<Record<TripStatus, TripEventType>> = {
  accepted: "accepted",
  en_route: "departed",
  at_pickup: "arrived_pickup",
  loaded: "loaded",
  at_dropoff: "arrived_dropoff",
  unloaded: "unloaded",
  returned: "returned_container",
  completed: "completed",
};

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;

    const trip = await prisma.trip.findUnique({
      where: { id },
      include: {
        order: { include: { shipperCompany: true } },
        carrierCompany: true,
        assignedDriver: true,
        assignedVehicle: true,
        dispatcher: { select: { fullName: true } },
        events: {
          orderBy: { eventTime: "asc" },
          include: { createdBy: { select: { fullName: true } } },
        },
        documents: {
          include: {
            uploadedBy: { select: { fullName: true } },
            reviewedBy: { select: { fullName: true } },
          },
        },
        financeRecord: true,
        backhaulBase: {
          include: { candidateOrder: true },
          orderBy: { score: "desc" },
        },
      },
    });

    if (!trip) return apiError("Рейс не найден", 404);
    if (session.role === "shipper" && trip.order.shipperCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }
    if (session.role === "carrier_owner" && trip.carrierCompanyId && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }
    if (session.role === "shipper") {
      return apiSuccess({
        ...stripShipperTripPayload(trip),
        documents: trip.documents.filter((d) => d.verificationStatus === "approved"),
      });
    }
    return apiSuccess(trip);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;
    const body = await request.json();

    const trip = await prisma.trip.findUnique({
      where: { id },
      include: { order: true, assignedVehicle: { select: { assignedTrailerId: true } }, financeRecord: true },
    });
    if (!trip) return apiError("Рейс не найден", 404);

    if (body.action === "accept") {
      if (session.role !== "carrier_owner") return apiError("Доступ запрещён", 403);
      if (!canManageCarrierTransport(session)) return apiError("Недостаточно прав на перевозки", 403);
      if (trip.carrierCompanyId !== session.companyId) {
        return apiError("Рейс ещё не назначен вашей компании диспетчером РУСИНВЕСТ", 409);
      }
      if (trip.status !== "assigned") return apiError("Рейс уже принят или недоступен", 409);
      const expectedArrivalAt = body.expectedArrivalAt ? new Date(body.expectedArrivalAt) : null;
      if (expectedArrivalAt && Number.isNaN(expectedArrivalAt.getTime())) {
        return apiError("Некорректная дата ожидаемого прибытия (ETA)", 422);
      }
      await assertTripResourceChange({
        session,
        trip,
        vehicleId: body.assignedVehicleId || null,
        driverId: body.assignedDriverId || null,
      });
      if (body.assignedVehicleId) {
        await assertVehicleAssignable(session.companyId, body.assignedVehicleId, {
          override: Boolean(body.overrideBan),
          reason: body.overrideReason,
          session,
        });
      }
      const accepted = await prisma.$transaction(async (tx) => {
        const updated = await tx.trip.update({
          where: { id },
          data: {
            status: "accepted",
            assignedVehicleId: body.assignedVehicleId || null,
            assignedDriverId: body.assignedDriverId || null,
            etaAt: expectedArrivalAt,
          },
        });
        await tx.tripEvent.create({
          data: {
            tripId: id,
            eventType: "accepted",
            createdByUserId: session.id,
            source: "carrier",
          },
        });
        return updated;
      });
      await syncOrderStatusFromTrip(trip.orderId, "accepted");
      return apiSuccess(accepted);
    }

    if (body.action === "reject") {
      if (session.role !== "carrier_owner") return apiError("Доступ запрещён", 403);
      await rejectOrderAssignment({
        orderId: trip.orderId,
        session,
        rejectReason: String(body.comment || body.reason || "Отказ перевозчика"),
      });
      return apiSuccess({ rejected: true });
    }

    if (body.action === "cancel") {
      if (!["dispatcher", "admin"].includes(session.role)) return apiError("Доступ запрещён", 403);
      const reason = String(body.reason || body.comment || "").trim();
      if (reason.length < 5) return apiError("Укажите причину отмены (не менее 5 символов)", 422);
      if (["completed", "cancelled"].includes(trip.status)) {
        return apiError("Рейс уже находится в терминальном статусе", 409);
      }
      const updated = await prisma.$transaction(async (tx) => {
        const cancelledTrip = await tx.trip.update({
          where: { id },
          data: {
            status: "cancelled",
            cancelledAt: new Date(),
            cancelledByUserId: session.id,
            cancelledByRole: session.role,
            cancelReason: reason,
          },
        });
        await tx.order.update({
          where: { id: trip.orderId },
          data: {
            status: "cancelled",
            isPublic: false,
            cancelledAt: new Date(),
            cancelledByUserId: session.id,
            cancelledByRole: session.role,
            cancelReason: reason,
          },
        });
        await tx.tripEvent.create({
          data: {
            tripId: id,
            eventType: "cancelled",
            createdByUserId: session.id,
            source: "dispatcher",
            comment: reason,
          },
        });
        return cancelledTrip;
      });
      await notifyShipperTripStatus({
        shipperCompanyId: trip.order.shipperCompanyId,
        orderId: trip.orderId,
        orderNumber: trip.order.orderNumber,
        orderSource: trip.order.orderSource,
        status: "cancelled",
        tripId: id,
      });
      await releaseLimitReservation(trip.orderId);
      await writePlatformActionLog(prisma, {
        companyId: trip.order.shipperCompanyId,
        userId: session.id,
        action: "trip_cancelled",
        entityType: "trip",
        entityId: id,
        summary: `${session.fullName} отменил рейс по заявке ${trip.order.orderNumber}`,
        payload: { reason, previousStatus: trip.status, orderId: trip.orderId },
      });
      return apiSuccess(updated);
    }

    if (body.action === "advance_status") {
      const allowedRoles: UserRole[] = ["carrier_owner", "driver_light", "dispatcher"];
      if (!allowedRoles.includes(session.role)) return apiError("Доступ запрещён", 403);

      let newStatus = body.status as TripStatus;
      if (!newStatus && session.role === "driver_light") {
        newStatus = DRIVER_NEXT_STATUS[trip.status] as TripStatus;
      }
      if (!newStatus) return apiError("Не указан статус");
      const expectedStatus = nextTripStatus(trip.status);
      if (!expectedStatus || newStatus !== expectedStatus) {
        return apiError(
          `Недопустимый переход статуса: ${trip.status} → ${newStatus}. Следующий разрешённый статус: ${expectedStatus || "нет"}`,
          409,
          { code: "TRIP_STATUS_TRANSITION_DENIED" }
        );
      }

      // P0: рейс не может стать "completed" (и уйти в оплату), минуя стадию
      // "ждёт документы" — если документы уже не готовы к моменту ручного
      // перевода в completed, требуем их загрузить.
      if (newStatus === "completed" && trip.status !== "awaiting_documents" && trip.order.orderSource !== "carrier_own") {
        return apiError("Рейс должен сначала перейти в статус «Ждёт документы»");
      }
      if (newStatus === "completed" && trip.order.orderSource !== "carrier_own") {
        const company = trip.carrierCompanyId
          ? await prisma.company.findUnique({
              where: { id: trip.carrierCompanyId },
              select: { blockPaymentUntilDocsConfirmed: true },
            })
          : null;
        if (company?.blockPaymentUntilDocsConfirmed !== false) {
          const docsComplete = await checkTripDocumentsComplete(id);
          if (!docsComplete && !body.force) {
            return apiError("Загрузите закрывающие документы перед завершением рейса — или отключите блокировку выплаты в настройках комплекта");
          }
        }
      }

      const updated = await prisma.trip.update({
        where: { id },
        data: {
          status: newStatus,
          ...(newStatus === "en_route" && { actualDepartureAt: new Date() }),
          ...(newStatus === "awaiting_documents" && { actualArrivalAt: new Date() }),
        },
      });

      // Синхронизируем Order.status с Trip — иначе у заказчика статус «зависает».
      if (newStatus !== "completed") {
        await syncOrderStatusFromTrip(trip.orderId, newStatus);
      }

      const eventType = STATUS_TO_EVENT[newStatus];
      if (eventType) {
        await prisma.tripEvent.create({
          data: {
            tripId: id,
            eventType,
            createdByUserId: session.id,
            source: session.role === "driver_light" ? "driver" : session.role === "carrier_owner" ? "carrier" : "dispatcher",
            comment: body.comment,
            geoLat: body.geoLat,
            geoLng: body.geoLng,
          },
        });
      }

      await onTripStatusChanged({
        companyId: trip.carrierCompanyId || session.companyId,
        tripId: id,
        status: newStatus,
        vehicleId: trip.assignedVehicleId,
        driverId: trip.assignedDriverId,
      });

      await notifyShipperTripStatus({
        shipperCompanyId: trip.order.shipperCompanyId,
        orderId: trip.orderId,
        orderNumber: trip.order.orderNumber,
        orderSource: trip.order.orderSource,
        status: newStatus,
        tripId: id,
      });
      if (body.issueFlag || trip.issueFlag) {
        await notifyShipperDelay({
          shipperCompanyId: trip.order.shipperCompanyId,
          orderId: trip.orderId,
          orderNumber: trip.order.orderNumber,
          comment: body.issueComment || body.comment || trip.issueComment,
        });
      }

      if (newStatus === "unloaded" && trip.order.orderSource !== "carrier_own") {
        await generateBackhaulSuggestions(id);
      }

      async function createCompletedEvent() {
        await prisma.tripEvent.create({
          data: {
            tripId: id,
            eventType: "completed",
            createdByUserId: session.id,
            source: session.role === "driver_light" ? "driver" : session.role === "carrier_owner" ? "carrier" : "dispatcher",
            comment: body.comment,
          },
        });
      }

      if (newStatus === "awaiting_documents") {
        const kit = await persistOrderDocumentKit(trip.orderId);
        const docsComplete =
          trip.order.orderSource === "carrier_own" ? true : await checkTripDocumentsComplete(id);
        const company = trip.carrierCompanyId
          ? await prisma.company.findUnique({
              where: { id: trip.carrierCompanyId },
              select: { blockPaymentUntilDocsConfirmed: true },
            })
          : null;
        if (docsComplete && company?.blockPaymentUntilDocsConfirmed !== false) {
          await finalizeTripCompletion(id);
          await createCompletedEvent();
          return apiSuccess(await prisma.trip.findUnique({ where: { id } }));
        }
        const total = kit?.required.length || 0;
        await notifyAssignedDriver(
          trip.assignedDriverId,
          "Для закрытия рейса загрузите документы",
          `Рейс ${trip.order.orderNumber}: 0 из ${total || "N"}. Откройте карточку рейса и загрузите комплект.`,
          "/driver"
        );
        try {
          await prisma.notification.create({
            data: {
              companyId: trip.order.shipperCompanyId,
              type: "trip_completed",
              title: "Груз доставлен",
              body: `Заявка ${trip.order.orderNumber}: груз доставлен, ожидаются закрывающие документы`,
              link: `/shipper/orders/${trip.orderId}`,
            },
          });
        } catch {
          /* не критично */
        }
      }

      if (newStatus === "completed") {
        await finalizeTripCompletion(id);
        return apiSuccess(await prisma.trip.findUnique({ where: { id } }));
      }

      return apiSuccess(updated);
    }

    if (body.action === "set_issue") {
      const issueOn = body.issueFlag ?? true;
      if (!issueOn) {
        return apiError("Чтобы снять проблему, закройте её с результатом в карточке проблемы", 400);
      }
      const { upsertTripProblem } = await import("@/lib/trip-problem-service");
      const title = String(body.issueComment || body.title || "Проблема на рейсе").trim();
      await upsertTripProblem({
        session,
        tripId: id,
        dedupKey: `flag:${id}`,
        title: title.slice(0, 200),
        description: body.issueComment ? String(body.issueComment) : null,
      });
      const updated = await prisma.trip.findUnique({ where: { id } });
      return apiSuccess(updated);
    }

    if (session.role === "carrier_owner" && trip.carrierCompanyId && trip.carrierCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const truckId =
      body.assignedVehicleId !== undefined ? (body.assignedVehicleId as string | null) : trip.assignedVehicleId;
    if (
      body.assignedVehicleId !== undefined ||
      body.assignedDriverId !== undefined ||
      body.assignedDriver2Id !== undefined ||
      body.assignedTrailerId !== undefined
    ) {
      await assertTripResourceChange({
        session,
        trip,
        vehicleId: body.assignedVehicleId,
        driverId: body.assignedDriverId,
        trailerId: body.assignedTrailerId,
        overrideReason: body.overrideReason,
      });
    }
    if (body.assignedVehicleId && body.assignedVehicleId !== trip.assignedVehicleId) {
      const companyId =
        session.role === "carrier_owner" ? session.companyId : trip.carrierCompanyId || session.companyId;
      await assertVehicleAssignable(companyId, String(body.assignedVehicleId), {
        override: Boolean(body.overrideBan) || Boolean(session.canOverrideTripResources),
        reason: body.overrideReason ? String(body.overrideReason) : undefined,
        session,
      });
    }
    if (body.assignedTrailerId !== undefined && truckId) {
      await prisma.vehicle
        .update({
          where: { id: truckId },
          data: { assignedTrailerId: body.assignedTrailerId || null },
        })
        .catch(() => undefined);
    }

    const orderPatch: Prisma.OrderUpdateInput = {};
    if (body.transportParticipants !== undefined) {
      orderPatch.transportParticipants = (body.transportParticipants || Prisma.JsonNull) as Prisma.InputJsonValue;
    }
    if (body.specialRequirements !== undefined) {
      orderPatch.specialRequirements = body.specialRequirements ? String(body.specialRequirements) : null;
    }
    if (body.transportStatus !== undefined) {
      orderPatch.transportStatus = body.transportStatus ? String(body.transportStatus) : null;
    }

    if (Array.isArray(body.routePoints)) {
      if (session.role === "carrier_owner" && trip.order.orderSource !== "carrier_own") {
        return apiError(
          "На платформенном рейсе перевозчик предлагает смену маршрута диспетчеру РУСИНВЕСТ и не применяет точки сам",
          403
        );
      }
      const parsed = body.routePoints as Array<Record<string, unknown>>;
      await prisma.orderRoutePoint.deleteMany({ where: { orderId: trip.orderId } });
      if (parsed.length) {
        await prisma.orderRoutePoint.createMany({
          data: parsed.map((p, index) => ({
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
        const derived = derivePickupDropoff(
          parsed.map((p) => ({
            pointType: String(p.pointType || ""),
            city: p.city ? String(p.city) : "",
            address: p.address ? String(p.address) : "",
          })),
          trip.order.orderDirection || "import_route"
        );
        if (derived.pickupCity) {
          orderPatch.pickupCity = derived.pickupCity;
          orderPatch.pickupAddress = derived.pickupAddress;
        }
        if (derived.dropoffCity) {
          orderPatch.dropoffCity = derived.dropoffCity;
          orderPatch.dropoffAddress = derived.dropoffAddress;
        }
      }
    }

    if (Object.keys(orderPatch).length) {
      await prisma.order.update({ where: { id: trip.orderId }, data: orderPatch });
    }

    const financePatch: {
      driverPayment?: number | null;
      fuelCostEstimate?: number | null;
      platonCost?: number | null;
      avtodorCost?: number | null;
      perDiemCost?: number | null;
      repairCost?: number | null;
      extraCosts?: number | null;
      clientDueDate?: Date | null;
      clientPaidAt?: Date | null;
    } = {};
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
      financePatch.clientDueDate = body.clientDueDate ? new Date(String(body.clientDueDate)) : null;
    }
    if (body.clientPaidAt !== undefined) {
      financePatch.clientPaidAt = body.clientPaidAt ? new Date(String(body.clientPaidAt)) : null;
    }
    if (Object.keys(financePatch).length) {
      await prisma.financeRecord.upsert({
        where: { tripId: id },
        create: {
          tripId: id,
          revenueAmount: trip.revenue ?? trip.order.ratePrice,
          paymentStatus: trip.financeRecord?.paymentStatus || "unpaid",
          ...financePatch,
        },
        update: financePatch,
      });
    }

    if (body.status) {
      return apiError("Статус рейса изменяется только действием advance_status", 422);
    }

    const updated = await prisma.trip.update({
      where: { id },
      data: {
        ...(body.assignedVehicleId !== undefined && { assignedVehicleId: body.assignedVehicleId || null }),
        ...(body.assignedDriverId !== undefined && { assignedDriverId: body.assignedDriverId || null }),
        ...(body.assignedDriver2Id !== undefined && { assignedDriver2Id: body.assignedDriver2Id || null }),
        ...(body.plannedDepartureAt && { plannedDepartureAt: new Date(body.plannedDepartureAt) }),
        ...(orderPatch.pickupCity ? { startCity: String(orderPatch.pickupCity) } : {}),
        ...(orderPatch.dropoffCity ? { endCity: String(orderPatch.dropoffCity) } : {}),
      },
    });

    if (body.assignedVehicleId || body.assignedDriverId) {
      await ensureTripInspectionTasks({
        companyId: session.companyId,
        tripId: id,
        vehicleId: updated.assignedVehicleId,
        driverId: updated.assignedDriverId,
        plannedDepartureAt: updated.plannedDepartureAt,
      });
    }
    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
