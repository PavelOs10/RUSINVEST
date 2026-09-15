import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { sanitizeOrderForCarrier } from "@/lib/order-options";
import { parseRequiredDocumentTypes } from "@/lib/document-access";
import { ETRN_MAPPING_VERSION } from "@/lib/etrn-ruleset";
import { applyFinancialAdmission, releaseLimitReservation } from "@/lib/financial-admission";
import { stripShipperTripPayload } from "@/lib/privacy";
import { recordOrderFieldChanges } from "@/lib/order-change-log";
import { parseDispatchPriority } from "@/lib/order-intake";
import { assertShipperCanViewOrder } from "@/lib/shipper-access";
import { serializeLastKnownPosition } from "@/lib/trip-geo";
import { platformOrderMutableFields } from "@/lib/create-platform-order";
import { canCancelOrder, isOrderTransitionAllowed } from "@/lib/status-transitions";
import { writePlatformActionLog } from "@/lib/nominal-account";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession();
    const { id } = await params;

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        shipperCompany: true,
        createdBy: { select: { fullName: true, email: true } },
        trips: {
          include: {
            carrierCompany: true,
            assignedDriver: true,
            assignedVehicle: true,
            dispatcher: { select: { fullName: true } },
            events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
            documents: { include: { uploadedBy: { select: { fullName: true } } } },
            financeRecord: true,
          },
        },
        assignments: true,
      },
    });

    if (!order) return apiError("Заявка не найдена", 404);
    if (session.role === "shipper" && order.shipperCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }
    if (session.role === "shipper") assertShipperCanViewOrder(session, order);
    if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (company?.shippingLineName && order.shippingLine !== company.shippingLineName) {
        return apiError("Доступ запрещён", 403);
      }
    }
    let ownsTrip = false;
    if (session.role === "carrier_owner") {
      ownsTrip =
        order.trips.some((t) => t.carrierCompanyId === session.companyId) ||
        order.assignments.some((a) => a.carrierCompanyId === session.companyId && a.status === "confirmed");
      const proposedToMe = order.assignments.some(
        (a) => a.carrierCompanyId === session.companyId && a.status === "proposed"
      );
      const onMarketplace =
        order.status === "published" &&
        order.financialAdmission === "admitted" &&
        !order.assignments.some((a) => a.status === "confirmed") &&
        !order.trips.some((t) => t.carrierCompanyId);
      if (!ownsTrip && !onMarketplace && !proposedToMe) return apiError("Доступ запрещён", 403);
    }

    const docs = await prisma.document.findMany({
      where: { entityType: "order", entityId: id },
      include: { uploadedBy: { select: { fullName: true } } },
    });

    // P0: до принятия перевозки перевозчик не должен получать точные адреса,
    // контакты заказчика и документы/реквизиты компании через API.
    if (session.role === "carrier_owner" && !ownsTrip) {
      return apiSuccess({
        ...sanitizeOrderForCarrier(order, { accepted: false }),
        assignments: order.assignments.filter((a) => a.carrierCompanyId === session.companyId),
        orderDocuments: [],
      });
    }

    const payload =
      session.role === "shipper"
        ? {
            ...order,
            trips: order.trips.map((t) => ({
              ...stripShipperTripPayload(t),
              documents: t.documents.filter((d) => d.verificationStatus === "approved"),
              lastKnownPosition: serializeLastKnownPosition(t.events),
            })),
            lastKnownPosition: serializeLastKnownPosition(order.trips[0]?.events),
            orderDocuments: docs.filter((d) => d.verificationStatus === "approved"),
          }
        : { ...order, orderDocuments: docs };

    return apiSuccess(payload);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["dispatcher", "admin", "shipper", "carrier_owner"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) return apiError("Заявка не найдена", 404);

    if (session.role === "shipper" && existing.shipperCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }
    if (session.role === "shipper") assertShipperCanViewOrder(session, existing);

    if (session.role === "carrier_owner") {
      const owns =
        existing.ownerCarrierCompanyId === session.companyId ||
        (await prisma.trip.findFirst({
          where: { orderId: id, carrierCompanyId: session.companyId },
          select: { id: true },
        }));
      if (!owns) return apiError("Доступ запрещён", 403);
    }

    const assigned = await prisma.orderAssignment.count({
      where: { orderId: id, status: "confirmed" },
    });
    if (body.action === "cancel") {
      const reason = String(body.reason || body.changeReason || "").trim();
      if (reason.length < 5) return apiError("Укажите причину отмены (не менее 5 символов)", 422);
      if (
        !canCancelOrder({
          role: session.role,
          status: existing.status,
          hasConfirmedAssignment: assigned > 0,
        })
      ) {
        return apiError(
          session.role === "shipper"
            ? "После назначения перевозчика отмену подтверждает диспетчер РУСИНВЕСТ"
            : "Нет прав на отмену заявки в текущем статусе",
          409
        );
      }

      const cancelled = await prisma.$transaction(async (tx) => {
        const activeTrips = await tx.trip.findMany({
          where: { orderId: id, status: { notIn: ["completed", "cancelled"] } },
          select: { id: true },
        });
        if (activeTrips.length) {
          await tx.trip.updateMany({
            where: { id: { in: activeTrips.map((trip) => trip.id) } },
            data: {
              status: "cancelled",
              cancelledAt: new Date(),
              cancelledByUserId: session.id,
              cancelledByRole: session.role,
              cancelReason: reason,
            },
          });
          await tx.tripEvent.createMany({
            data: activeTrips.map((trip) => ({
              tripId: trip.id,
              eventType: "cancelled",
              createdByUserId: session.id,
              source: session.role === "shipper" ? "manual" : "dispatcher",
              comment: reason,
            })),
          });
        }
        await tx.orderAssignment.updateMany({
          where: { orderId: id, status: "proposed" },
          data: { status: "superseded" },
        });
        return tx.order.update({
          where: { id },
          data: {
            status: "cancelled",
            isPublic: false,
            cancelledAt: new Date(),
            cancelledByUserId: session.id,
            cancelledByRole: session.role,
            cancelReason: reason,
          },
        });
      });

      await recordOrderFieldChanges({
        orderId: id,
        userId: session.id,
        reason,
        before: existing as unknown as Record<string, unknown>,
        after: cancelled as unknown as Record<string, unknown>,
      });
      await releaseLimitReservation(id);
      await writePlatformActionLog(prisma, {
        companyId: existing.shipperCompanyId,
        userId: session.id,
        action: "order_cancelled",
        entityType: "order",
        entityId: id,
        summary: `${session.fullName} отменил заявку ${existing.orderNumber}`,
        payload: { reason, previousStatus: existing.status },
      });
      return apiSuccess(cancelled);
    }
    if (session.role === "shipper") {
      if (assigned > 0) {
        if (body.ratePrice !== undefined) {
          return apiError("Ставку нельзя изменить: перевозчик уже назначен", 409);
        }
        if (body.status || body.pickupCity || body.dropoffCity || body.pickupAddress || body.dropoffAddress) {
          return apiError("После назначения фактические данные идут из рейса, заявку так не редактируют", 409);
        }
      }
      const shipperStatuses = new Set(["draft", "new"]);
      if (body.status && !shipperStatuses.has(String(body.status))) {
        return apiError("Публикацию и служебные статусы заявки подтверждает диспетчер РУСИНВЕСТ", 403);
      }
    }

    const requiredTypes = parseRequiredDocumentTypes(body.requiredDocumentTypes);
    if (body.status === "cancelled") {
      return apiError("Для отмены используйте действие «Отменить» и укажите причину", 422);
    }
    if (
      body.status &&
      body.status !== existing.status &&
      !isOrderTransitionAllowed(existing.status, body.status)
    ) {
      return apiError(`Недопустимый переход статуса заявки: ${existing.status} → ${body.status}`, 409);
    }
    const canManagePublication = session.role === "dispatcher" || session.role === "admin";
    const publicationRequested =
      body.isPublic !== undefined ||
      body.publicPayoutVisible !== undefined ||
      body.publicWeightVisible !== undefined ||
      body.publicExpiresAt !== undefined ||
      body.carrierPayout !== undefined;
    if (publicationRequested && !canManagePublication) {
      return apiError("Настройки публичной ленты доступны только сотруднику РУСИНВЕСТ", 403);
    }
    if (
      body.isPublic === true &&
      String(body.status || existing.status) !== "published"
    ) {
      return apiError("Сначала переведите заявку в статус «Опубликована»", 409);
    }
    if (body.carrierPayout !== undefined && body.carrierPayout !== null) {
      const payout = Number(body.carrierPayout);
      if (!Number.isFinite(payout) || payout < 0) return apiError("Некорректная выплата перевозчику", 422);
    }
    if (
      body.publicPayoutVisible === true &&
      Number(body.carrierPayout ?? existing.carrierPayout ?? 0) <= 0
    ) {
      return apiError("Перед публикацией выплаты укажите сумму перевозчику", 422);
    }
    const publicationExpiresAt = body.publicExpiresAt
      ? new Date(
          /^\d{4}-\d{2}-\d{2}$/.test(String(body.publicExpiresAt))
            ? `${body.publicExpiresAt}T23:59:59.999+03:00`
            : body.publicExpiresAt
        )
      : null;
    if (publicationExpiresAt && Number.isNaN(publicationExpiresAt.getTime())) {
      return apiError("Некорректный срок публикации", 422);
    }
    if (publicationExpiresAt && publicationExpiresAt.getTime() <= Date.now()) {
      return apiError("Срок публичной заявки должен быть в будущем", 422);
    }
    const priority =
      session.role === "dispatcher" || session.role === "admin"
        ? parseDispatchPriority(body.dispatchPriority)
        : null;
    const fullShipperEdit =
      session.role === "shipper" && assigned === 0 && Boolean(body.pickupCity && body.dropoffCity && body.cargoName);
    let staffFields: Record<string, unknown> =
      session.role === "carrier_owner"
        ? {}
        : {
            ...(body.status && { status: body.status }),
            ...(body.cargoName !== undefined && { cargoName: body.cargoName }),
            ...(body.ratePrice !== undefined && { ratePrice: body.ratePrice }),
            ...(body.specialRequirements !== undefined && { specialRequirements: body.specialRequirements }),
            ...(body.pickupAddress && { pickupAddress: body.pickupAddress }),
            ...(body.dropoffAddress && { dropoffAddress: body.dropoffAddress }),
            ...(body.pickupCity && { pickupCity: body.pickupCity }),
            ...(body.dropoffCity && { dropoffCity: body.dropoffCity }),
            ...(body.readyDate && { readyDate: new Date(body.readyDate) }),
            ...(body.deliveryDate !== undefined && {
              deliveryDate: body.deliveryDate ? new Date(body.deliveryDate) : null,
            }),
            ...(body.containerTypeDetailed !== undefined && { containerTypeDetailed: body.containerTypeDetailed }),
            ...(Array.isArray(body.containerNumbers) && { containerNumbers: body.containerNumbers.filter(Boolean) }),
            ...(priority && { dispatchPriority: priority }),
            ...(canManagePublication && typeof body.isPublic === "boolean" && {
              isPublic: body.isPublic,
              publicPublishedAt:
                body.isPublic && !existing.publicPublishedAt ? new Date() : existing.publicPublishedAt,
            }),
            ...(canManagePublication && typeof body.publicPayoutVisible === "boolean" && {
              publicPayoutVisible: body.publicPayoutVisible,
            }),
            ...(canManagePublication && typeof body.publicWeightVisible === "boolean" && {
              publicWeightVisible: body.publicWeightVisible,
            }),
            ...(canManagePublication && body.publicExpiresAt !== undefined && {
              publicExpiresAt: publicationExpiresAt,
            }),
            ...(canManagePublication && body.carrierPayout !== undefined && {
              carrierPayout: body.carrierPayout == null ? null : Number(body.carrierPayout),
            }),
          };
    if (fullShipperEdit) {
      const cargoWeightValue = Number(body.cargoWeight);
      if (!body.cargoWeight || !Number.isFinite(cargoWeightValue) || cargoWeightValue <= 0) {
        return apiError("Укажите вес груза — поле обязательно и должно быть больше нуля", 400);
      }
      const mutable = await platformOrderMutableFields(body);
      staffFields = mutable as Record<string, unknown>;
    }

    const order = await prisma.order.update({
      where: { id },
      data: {
        ...staffFields,
        ...(requiredTypes !== undefined && { requiredDocumentTypes: requiredTypes }),
        ...(body.etrnMappingVersion !== undefined && {
          etrnMappingVersion: String(body.etrnMappingVersion || ETRN_MAPPING_VERSION),
        }),
        ...(body.transportParticipants !== undefined && { transportParticipants: body.transportParticipants || null }),
        ...(typeof body.markedForDeletion === "boolean" && {
          markedForDeletion: body.markedForDeletion,
          deletionRequestedAt: body.markedForDeletion ? new Date() : null,
          deletionRequestedById: body.markedForDeletion ? session.id : null,
        }),
        ...(body.action === "mark_for_deletion"
          ? { markedForDeletion: true, deletionRequestedAt: new Date(), deletionRequestedById: session.id }
          : {}),
        ...(body.action === "unmark_for_deletion"
          ? { markedForDeletion: false, deletionRequestedAt: null, deletionRequestedById: null }
          : {}),
      },
    });

    await recordOrderFieldChanges({
      orderId: order.id,
      userId: session.id,
      reason: body.changeReason ? String(body.changeReason) : body.reason || null,
      before: existing as unknown as Record<string, unknown>,
      after: order as unknown as Record<string, unknown>,
    });

    const marked =
      body.action === "mark_for_deletion" || body.markedForDeletion === true;
    const unmarked =
      body.action === "unmark_for_deletion" || body.markedForDeletion === false;
    if (marked || unmarked) {
      if (marked) await releaseLimitReservation(order.id);
      if (unmarked) await applyFinancialAdmission(order.id);
      const { logTrashAction } = await import("@/lib/trash-service");
      await logTrashAction({
        companyId: order.ownerCarrierCompanyId || order.shipperCompanyId,
        userId: session.id,
        action: marked ? "trash_mark" : "trash_restore",
        entityType: "order",
        entityId: order.id,
        summary: marked
          ? `${session.fullName} пометил заявку ${order.orderNumber} на удаление`
          : `${session.fullName} восстановил заявку ${order.orderNumber}`,
        payload: {
          reason: body.reason || null,
          comment: body.comment || body.deleteComment || null,
        },
      });
    }

    if (body.status === "published" || body.status === "verified" || body.status === "new") {
      await applyFinancialAdmission(order.id);
    }

    return apiSuccess(await prisma.order.findUnique({ where: { id: order.id } }));
  } catch (error) {
    return handleApiError(error);
  }
}
