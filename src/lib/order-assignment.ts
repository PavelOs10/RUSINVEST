import type { AssignmentConfirmationMethod, Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import type { SessionUser } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";
import { assertCanStartNewOps } from "@/lib/company-access";
import { assertVehicleAssignable } from "@/lib/fleet-problem-service";
import { ensureTripInspectionTasks } from "@/lib/inspection-service";
import { writePlatformActionLog } from "@/lib/nominal-account";

type Tx = Prisma.TransactionClient;

export async function assertFleetBelongsToCompany(
  companyId: string,
  input: { vehicleId?: string | null; driverId?: string | null; trailerId?: string | null },
  tx: Tx | typeof prisma = prisma
) {
  if (input.vehicleId) {
    const vehicle = await tx.vehicle.findFirst({
      where: { id: input.vehicleId, companyId },
      select: { id: true },
    });
    if (!vehicle) {
      throw new DomainError("Тягач не принадлежит компании перевозчика", 403, "FLEET_FOREIGN");
    }
  }
  if (input.trailerId) {
    const trailer = await tx.vehicle.findFirst({
      where: { id: input.trailerId, companyId },
      select: { id: true },
    });
    if (!trailer) {
      throw new DomainError("Прицеп не принадлежит компании перевозчика", 403, "FLEET_FOREIGN");
    }
  }
  if (input.driverId) {
    const driver = await tx.driver.findFirst({
      where: { id: input.driverId, companyId },
      select: { id: true },
    });
    if (!driver) {
      throw new DomainError("Водитель не принадлежит компании перевозчика", 403, "FLEET_FOREIGN");
    }
  }
}

async function lockOrder(tx: Tx, orderId: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: {
      assignments: true,
      trips: true,
    },
  });
  if (!order) throw new DomainError("Заявка не найдена", 404, "ORDER_NOT_FOUND");
  return order;
}

function assertOrderOpenForAssignment(order: {
  orderSource: string;
  status: string;
  financialAdmission: string;
  markedForDeletion: boolean;
}) {
  if (order.orderSource === "carrier_own") {
    throw new DomainError("Площадочное назначение не применяется к собственным заявкам перевозчика", 400, "OWN_ORDER");
  }
  if (order.markedForDeletion) {
    throw new DomainError("Заявка помечена на удаление", 409, "ORDER_DELETED");
  }
  if (order.financialAdmission !== "admitted") {
    throw new DomainError(
      "Заявка не допущена к исполнению: ожидает финансового решения",
      409,
      "FINANCE_PENDING"
    );
  }
  if (!["published", "verified", "assigned"].includes(order.status) && order.status !== "in_progress") {
    throw new DomainError("Заявка недоступна для назначения", 409, "ORDER_NOT_OPEN");
  }
}

async function attachResources(
  tx: Tx,
  params: {
    tripId: string;
    carrierCompanyId: string;
    driverId?: string | null;
    vehicleId?: string | null;
    trailerId?: string | null;
    etaAt?: Date | null;
  }
) {
  await tx.trip.update({
    where: { id: params.tripId },
    data: {
      assignedDriverId: params.driverId || null,
      assignedVehicleId: params.vehicleId || null,
      ...(params.etaAt ? { etaAt: params.etaAt } : {}),
    },
  });
  if (params.vehicleId && params.trailerId) {
    await tx.vehicle.update({
      where: { id: params.vehicleId },
      data: { assignedTrailerId: params.trailerId },
    });
  }
  if (params.driverId && params.vehicleId) {
    await tx.driver.update({
      where: { id: params.driverId },
      data: { assignedVehicleId: params.vehicleId },
    });
  }
}

async function createExecutionTrip(
  tx: Tx,
  order: {
    id: string;
    pickupCity: string;
    dropoffCity: string;
    distanceKm: number | null;
    ratePrice: Prisma.Decimal;
  },
  carrierCompanyId: string,
  dispatcherId?: string | null
) {
  const loadedMiles =
    order.distanceKm && order.distanceKm > 0
      ? Math.round(order.distanceKm)
      : null;

  return tx.trip.create({
    data: {
      orderId: order.id,
      carrierCompanyId,
      dispatcherId: dispatcherId || null,
      startCity: order.pickupCity,
      endCity: order.dropoffCity,
      loadedMiles,
      revenue: order.ratePrice,
      status: "assigned",
    },
  });
}

export async function proposeCarrierAssignment(params: {
  orderId: string;
  carrierCompanyId: string;
  session: SessionUser;
}) {
  const { session } = params;
  if (session.role !== "dispatcher" && session.role !== "admin") {
    throw new DomainError("Назначить предложение может только диспетчер РУСИНВЕСТ", 403, "FORBIDDEN");
  }

  const carrier = await prisma.company.findUnique({
    where: { id: params.carrierCompanyId },
    select: { id: true, companyName: true, companyType: true, accessState: true, isBlacklisted: true },
  });
  if (!carrier || (carrier.companyType !== "carrier" && carrier.companyType !== "mixed")) {
    throw new DomainError("Укажите компанию-перевозчика", 400, "CARRIER_REQUIRED");
  }
  if (carrier.accessState === "emergency_blocked" || carrier.isBlacklisted) {
    throw new DomainError("Перевозчик заблокирован, назначение невозможно", 409, "CARRIER_BLOCKED");
  }

  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, params.orderId);
    assertOrderOpenForAssignment(order);
    const confirmed = order.assignments.find((a) => a.status === "confirmed") ?? null;
    if (confirmed) {
      throw new DomainError("Заявка уже назначена", 409, "ALREADY_ASSIGNED");
    }

    await tx.orderAssignment.updateMany({
      where: { orderId: order.id, status: "proposed", carrierCompanyId: { not: params.carrierCompanyId } },
      data: { status: "superseded" },
    });

    const existingMine = order.assignments.find(
      (a) => a.carrierCompanyId === params.carrierCompanyId && a.status === "proposed"
    );
    const assignment = existingMine
      ? await tx.orderAssignment.update({
          where: { id: existingMine.id },
          data: { proposedByUserId: session.id, proposedAt: new Date() },
        })
      : await tx.orderAssignment.create({
          data: {
            orderId: order.id,
            carrierCompanyId: params.carrierCompanyId,
            status: "proposed",
            proposedByUserId: session.id,
          },
        });

    await writePlatformActionLog(tx, {
      companyId: params.carrierCompanyId,
      userId: session.id,
      action: "order_assignment_proposed",
      entityType: "order",
      entityId: order.id,
      summary: `${session.fullName} предложил заявку ${order.orderNumber} перевозчику «${carrier.companyName}»`,
      payload: { assignmentId: assignment.id },
    });

    return { assignment, orderNumber: order.orderNumber };
  });

  try {
    await prisma.notification.create({
      data: {
        companyId: params.carrierCompanyId,
        type: "order_proposed",
        title: "Предложение РУСИНВЕСТ",
        body: `Вам предложена заявка ${result.orderNumber}. Подтвердите или отклоните с причиной.`,
        link: `/carrier?proposal=${params.orderId}`,
      },
    });
  } catch {
    /* не критично */
  }

  return result.assignment;
}

export async function submitCarrierResponse(params: {
  orderId: string;
  session: SessionUser;
}) {
  if (params.session.role !== "carrier_owner") {
    throw new DomainError("Отклик доступен только перевозчику", 403, "FORBIDDEN");
  }
  assertCanStartNewOps(params.session);

  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, params.orderId);
    assertOrderOpenForAssignment(order);
    if (order.status !== "published") {
      throw new DomainError("Заявка больше не принимает отклики", 409, "ORDER_NOT_OPEN");
    }
    if (order.assignments.some((item) => item.status === "confirmed")) {
      throw new DomainError("Перевозчик уже назначен", 409, "ALREADY_ASSIGNED");
    }

    const existing = order.assignments.find(
      (item) => item.carrierCompanyId === params.session.companyId && item.status === "proposed"
    );
    const response =
      existing ||
      (await tx.orderAssignment.create({
        data: {
          orderId: order.id,
          carrierCompanyId: params.session.companyId,
          status: "proposed",
          proposedByUserId: params.session.id,
        },
      }));

    await writePlatformActionLog(tx, {
      companyId: params.session.companyId,
      userId: params.session.id,
      action: "carrier_response_submitted",
      entityType: "order",
      entityId: order.id,
      summary: `${params.session.fullName} отправил отклик на заявку ${order.orderNumber}`,
      payload: { assignmentId: response.id },
    });
    return { response, orderNumber: order.orderNumber };
  });

  try {
    await prisma.notification.create({
      data: {
        role: "dispatcher",
        type: "carrier_response",
        title: "Новый отклик перевозчика",
        body: `${params.session.companyName}: заявка ${result.orderNumber}. Требуется проверка и подтверждение назначения.`,
        link: `/dispatcher/orders/${params.orderId}`,
      },
    });
  } catch {
    /* Отклик уже сохранён; уведомление не должно откатывать результат. */
  }

  return result.response;
}

export async function confirmOrderAssignment(params: {
  orderId: string;
  carrierCompanyId: string;
  session: SessionUser;
  method: AssignmentConfirmationMethod;
  confirmationBasis?: string | null;
  driverId?: string | null;
  vehicleId?: string | null;
  trailerId?: string | null;
  expectedArrivalAt?: Date | null;
  overrideBan?: boolean;
  overrideReason?: string;
}) {
  const { session } = params;
  assertCanStartNewOps(session);

  const isCarrierTake = session.role === "carrier_owner";
  const isRusinvest =
    session.role === "dispatcher" || session.role === "admin";

  if (isCarrierTake && params.carrierCompanyId !== session.companyId) {
    throw new DomainError("Можно подтвердить назначение только своей компанией", 403, "FORBIDDEN");
  }
  if (!isCarrierTake && !isRusinvest) {
    throw new DomainError("Недостаточно прав для назначения", 403, "FORBIDDEN");
  }
  if (params.method === "rusinvest_phone" || params.method === "rusinvest_platform") {
    const basis = String(params.confirmationBasis || "").trim();
    if (basis.length < 8) {
      throw new DomainError(
        params.method === "rusinvest_phone"
          ? "Для назначения по телефону укажите основание: кто подтвердил, когда и каким образом"
          : "Для подтверждения в платформе укажите основание: кто подтвердил и каким образом",
        400,
        "BASIS_REQUIRED"
      );
    }
  }

  if (params.vehicleId) {
    await assertVehicleAssignable(params.carrierCompanyId, params.vehicleId, {
      override: Boolean(params.overrideBan),
      reason: params.overrideReason,
      session,
    });
  }

  const result = await prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, params.orderId);
    if (params.vehicleId || params.driverId || params.trailerId) {
      await assertFleetBelongsToCompany(params.carrierCompanyId, params, tx);
    }
    assertOrderOpenForAssignment(order);

    const confirmed = order.assignments.find((a) => a.status === "confirmed") ?? null;
    if (isCarrierTake && order.status !== "published" && !confirmed) {
      throw new DomainError("Заявка недоступна для принятия", 409, "ORDER_NOT_OPEN");
    }
    if (confirmed && confirmed.carrierCompanyId !== params.carrierCompanyId) {
      throw new DomainError("Заявка уже назначена", 409, "ALREADY_ASSIGNED");
    }
    if (confirmed?.tripId) {
      return { tripId: confirmed.tripId, assignmentId: confirmed.id, reused: true, notifyCarrier: false, orderNumber: order.orderNumber, shipperCompanyId: order.shipperCompanyId };
    }

    await tx.orderAssignment.updateMany({
      where: {
        orderId: order.id,
        status: "proposed",
        carrierCompanyId: { not: params.carrierCompanyId },
      },
      data: { status: "superseded" },
    });

    const mine =
      order.assignments.find(
        (a) => a.carrierCompanyId === params.carrierCompanyId && (a.status === "proposed" || a.status === "confirmed")
      ) || null;

    const trip =
      order.trips.find((t) => t.carrierCompanyId === params.carrierCompanyId) ||
      (await createExecutionTrip(tx, order, params.carrierCompanyId, isRusinvest ? session.id : null));

    await attachResources(tx, {
      tripId: trip.id,
      carrierCompanyId: params.carrierCompanyId,
      driverId: params.driverId,
      vehicleId: params.vehicleId,
      trailerId: params.trailerId,
      etaAt: params.expectedArrivalAt,
    });

    const tripStatus = isCarrierTake ? ("accepted" as const) : ("assigned" as const);
    await tx.trip.update({
      where: { id: trip.id },
      data: { carrierCompanyId: params.carrierCompanyId, status: tripStatus },
    });

    const assignment = mine
      ? await tx.orderAssignment.update({
          where: { id: mine.id },
          data: {
            status: "confirmed",
            tripId: trip.id,
            confirmationMethod: params.method,
            confirmationBasis: params.confirmationBasis ? String(params.confirmationBasis).trim() : null,
            confirmedAt: new Date(),
            confirmedByUserId: session.id,
          },
        })
      : await tx.orderAssignment.create({
          data: {
            orderId: order.id,
            carrierCompanyId: params.carrierCompanyId,
            tripId: trip.id,
            status: "confirmed",
            confirmationMethod: params.method,
            confirmationBasis: params.confirmationBasis ? String(params.confirmationBasis).trim() : null,
            confirmedAt: new Date(),
            confirmedByUserId: session.id,
            proposedByUserId: session.id,
          },
        });

    await tx.order.update({
      where: { id: order.id },
      data: { status: isCarrierTake ? "in_progress" : "assigned" },
    });

    await tx.tripEvent.create({
      data: {
        tripId: trip.id,
        eventType: "accepted",
        createdByUserId: session.id,
        source: isCarrierTake ? "carrier" : "dispatcher",
        comment:
          params.method === "rusinvest_phone"
            ? `Подтверждено по телефону. ${String(params.confirmationBasis).trim()}`
            : params.method === "rusinvest_platform"
              ? "Назначено диспетчером РУСИНВЕСТ в платформе"
              : params.method === "carrier_staff"
                ? "Заявку взял диспетчер перевозчика"
                : "Перевозчик взял заявку",
      },
    });

    await writePlatformActionLog(tx, {
      companyId: params.carrierCompanyId,
      userId: session.id,
      action: "order_assignment_confirmed",
      entityType: "order",
      entityId: order.id,
      summary: `Заявка ${order.orderNumber} подтверждена (${params.method})`,
      payload: {
        assignmentId: assignment.id,
        tripId: trip.id,
        method: params.method,
      },
    });

    return { tripId: trip.id, assignmentId: assignment.id, reused: false, orderNumber: order.orderNumber, shipperCompanyId: order.shipperCompanyId, notifyCarrier: isRusinvest };
  }).catch((error) => {
    if (typeof error === "object" && error && "code" in error && (error as { code: string }).code === "P2002") {
      throw new DomainError("Заявка уже назначена", 409, "ALREADY_ASSIGNED");
    }
    throw error;
  });

  const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
  await recordAutomation({
    kind: AUTOMATION_KINDS.order_to_trip,
    sourceType: "order",
    sourceId: params.orderId,
    targetType: "trip",
    targetId: result.tripId,
    summary: `Заявка ${result.orderNumber} → рейс`,
    meta: { assignmentId: result.assignmentId, method: params.method, reused: result.reused },
  });

  if (!result.reused) {
    try {
      await prisma.notification.create({
        data: {
          companyId: result.shipperCompanyId!,
          type: "trip_accepted",
          title: "Перевозчик найден",
          body: `Заявка ${result.orderNumber} принята перевозчиком`,
          link: `/shipper/orders/${params.orderId}`,
        },
      });
    } catch {
      /* не критично */
    }
    const { queueShipperWebhook } = await import("@/lib/shipper-webhooks");
    queueShipperWebhook({
      companyId: result.shipperCompanyId!,
      event: "order.assigned",
      orderId: params.orderId,
      orderNumber: result.orderNumber,
      tripId: result.tripId,
    });
    if (result.notifyCarrier) {
      try {
        await prisma.notification.create({
          data: {
            companyId: params.carrierCompanyId,
            type: "order_assigned",
            title: "Заявка назначена",
            body: `Заявка ${result.orderNumber} подтверждена РУСИНВЕСТ (${params.method === "rusinvest_phone" ? "по телефону" : "в платформе"}). Повторное подтверждение не требуется.`,
            link: `/carrier/trips/${result.tripId}`,
          },
        });
      } catch {
        /* не критично */
      }
    }
    await ensureTripInspectionTasks({
      companyId: params.carrierCompanyId,
      tripId: result.tripId,
      vehicleId: params.vehicleId || null,
      driverId: params.driverId || null,
      trailerId: params.trailerId || null,
    });
  }

  return { tripId: result.tripId, assignmentId: result.assignmentId };
}

export async function rejectOrderAssignment(params: {
  orderId: string;
  session: SessionUser;
  assignmentId?: string | null;
  rejectReason: string;
}) {
  const reason = String(params.rejectReason || "").trim();
  if (reason.length < 3) {
    throw new DomainError("Укажите причину отказа", 400, "REASON_REQUIRED");
  }

  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, params.orderId);
    const assignment = params.assignmentId
      ? order.assignments.find((a) => a.id === params.assignmentId)
      : order.assignments.find(
          (a) => a.carrierCompanyId === params.session.companyId && (a.status === "proposed" || a.status === "confirmed")
        );
    if (!assignment) throw new DomainError("Назначение не найдено", 404, "ASSIGNMENT_NOT_FOUND");

    const isMine = assignment.carrierCompanyId === params.session.companyId;
    const isStaff = params.session.role === "dispatcher" || params.session.role === "admin";
    if (!isMine && !isStaff) throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");

    if (assignment.status === "confirmed") {
      const trip = assignment.tripId ? order.trips.find((t) => t.id === assignment.tripId) : null;
      if (trip && trip.actualDepartureAt) {
        throw new DomainError("Нельзя отказаться: рейс уже начат", 409, "TRIP_IN_PROGRESS");
      }
      if (trip && !["assigned", "accepted"].includes(trip.status)) {
        throw new DomainError("Нельзя отказаться: рейс уже в исполнении", 409, "TRIP_IN_PROGRESS");
      }
      if (assignment.tripId) {
        const finance = await tx.financeRecord.findUnique({
          where: { tripId: assignment.tripId },
          select: { id: true },
        });
        if (finance) {
          throw new DomainError("Нельзя отказаться: по рейсу уже есть финансовая запись", 409, "TRIP_HAS_FINANCE");
        }
        await tx.orderAssignment.update({
          where: { id: assignment.id },
          data: { tripId: null },
        });
        await tx.tripEvent.deleteMany({ where: { tripId: assignment.tripId } });
        await tx.inspectionTask.updateMany({
          where: { tripId: assignment.tripId },
          data: { tripId: null },
        });
        await tx.trip.delete({ where: { id: assignment.tripId } });
      }
      await tx.order.update({
        where: { id: order.id },
        data: { status: "published" },
      });
    }

    await tx.orderAssignment.update({
      where: { id: assignment.id },
      data: { status: "rejected", rejectReason: reason },
    });

    await writePlatformActionLog(tx, {
      companyId: assignment.carrierCompanyId,
      userId: params.session.id,
      action: "order_assignment_rejected",
      entityType: "order",
      entityId: order.id,
      summary: `Отказ от заявки ${order.orderNumber}: ${reason}`,
      payload: { assignmentId: assignment.id, reason },
    });

    return { rejected: true };
  });
}

export async function assertTripResourceChange(params: {
  session: SessionUser;
  trip: { id: string; carrierCompanyId: string | null; orderId: string };
  vehicleId?: string | null;
  driverId?: string | null;
  trailerId?: string | null;
  overrideReason?: string | null;
}) {
  const { session, trip } = params;
  const ownCarrier = session.role === "carrier_owner" && trip.carrierCompanyId === session.companyId;
  if (ownCarrier) {
    await assertFleetBelongsToCompany(session.companyId, params);
    return { override: false };
  }

  const staff = session.role === "dispatcher" || session.role === "admin";
  if (!staff || !session.canOverrideTripResources) {
    throw new DomainError("Недостаточно прав для смены ТС или водителя на рейсе перевозчика", 403, "OVERRIDE_FORBIDDEN");
  }
  if (!trip.carrierCompanyId) {
    throw new DomainError("На рейсе нет перевозчика — сначала подтвердите назначение", 409, "NO_CARRIER");
  }
  const reason = String(params.overrideReason || "").trim();
  if (reason.length < 5) {
    throw new DomainError("Для принудительной смены ТС/водителя укажите причину", 400, "OVERRIDE_REASON");
  }
  await assertFleetBelongsToCompany(trip.carrierCompanyId, params);
  await writePlatformActionLog(prisma, {
    companyId: trip.carrierCompanyId,
    userId: session.id,
    action: "trip_resources_override",
    entityType: "trip",
    entityId: trip.id,
    summary: `${session.fullName} принудительно сменил ТС/водителя. ${reason}`,
    payload: {
      vehicleId: params.vehicleId || null,
      driverId: params.driverId || null,
      trailerId: params.trailerId || null,
      reason,
    },
  });
  return { override: true };
}
