import type { Prisma, TripProblemOrigin, TripProblemSeverity, TripProblemStatus } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import type { SessionUser } from "@/lib/auth";
import { OPEN_TRIP_PROBLEM_STATUSES } from "@/lib/dispatcher-constants";
import { writePlatformActionLog } from "@/lib/nominal-account";

type Db = Prisma.TransactionClient | typeof prisma;

function originFromRole(role: SessionUser["role"]): TripProblemOrigin {
  if (role === "carrier_owner") return "carrier";
  if (role === "driver_light") return "driver";
  if (role === "dispatcher" || role === "admin") return "manual";
  return "manual";
}

export async function assertCanAccessTripProblem(
  session: SessionUser,
  trip: { carrierCompanyId: string | null; assignedDriverId?: string | null }
) {
  if (session.role === "admin" || session.role === "dispatcher") return;
  if (session.role === "carrier_owner" && trip.carrierCompanyId === session.companyId) return;
  if (session.role === "driver_light") {
    const driver = await prisma.driver.findFirst({
      where: { phone: session.phone, companyId: session.companyId },
      select: { id: true },
    });
    if (driver && trip.assignedDriverId === driver.id) return;
  }
  throw new DomainError("Нет доступа к проблеме этого рейса", 403, "FORBIDDEN");
}

export async function syncTripIssueFlag(tripId: string, db: Db = prisma) {
  const open = await db.tripProblem.count({
    where: { tripId, status: { in: [...OPEN_TRIP_PROBLEM_STATUSES] } },
  });
  await db.trip.update({
    where: { id: tripId },
    data: { issueFlag: open > 0 },
  });
}

export async function upsertTripProblem(params: {
  session: SessionUser;
  tripId: string;
  dedupKey: string;
  title: string;
  description?: string | null;
  severity?: TripProblemSeverity;
  origin?: TripProblemOrigin;
}) {
  const trip = await prisma.trip.findUnique({
    where: { id: params.tripId },
    select: {
      id: true,
      orderId: true,
      carrierCompanyId: true,
      assignedDriverId: true,
      dispatcherId: true,
      order: { select: { opsOwnerUserId: true, orderNumber: true, shipperCompanyId: true, orderSource: true } },
    },
  });
  if (!trip) throw new DomainError("Рейс не найден", 404, "TRIP_NOT_FOUND");
  await assertCanAccessTripProblem(params.session, trip);

  const existing = await prisma.tripProblem.findUnique({ where: { dedupKey: params.dedupKey } });
  if (existing) {
    if (params.description && params.description !== existing.description) {
      await prisma.tripProblemComment.create({
        data: {
          problemId: existing.id,
          authorUserId: params.session.id,
          authorRole: params.session.role,
          body: params.description,
        },
      });
    }
    return existing;
  }

  const ownerUserId = trip.dispatcherId || trip.order.opsOwnerUserId || null;
  const created = await prisma.tripProblem.create({
    data: {
      tripId: trip.id,
      orderId: trip.orderId,
      dedupKey: params.dedupKey,
      title: params.title.trim().slice(0, 200),
      description: params.description?.trim() || null,
      severity: params.severity || "medium",
      origin: params.origin || originFromRole(params.session.role),
      ownerUserId,
      createdByUserId: params.session.id,
    },
  });
  await prisma.tripEvent.create({
    data: {
      tripId: trip.id,
      eventType: "problem_reported",
      createdByUserId: params.session.id,
      source:
        params.session.role === "driver_light"
          ? "driver"
          : params.session.role === "carrier_owner"
            ? "carrier"
            : "dispatcher",
      comment: params.title,
    },
  });
  await syncTripIssueFlag(trip.id);
  await writePlatformActionLog(prisma, {
    companyId: trip.carrierCompanyId || params.session.companyId,
    userId: params.session.id,
    action: "trip_problem_opened",
    entityType: "trip_problem",
    entityId: created.id,
    summary: `${params.session.fullName} открыл проблему «${created.title}» по заявке ${trip.order.orderNumber}`,
  });
  const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
  await recordAutomation({
    kind: AUTOMATION_KINDS.trip_to_problem,
    sourceType: "trip",
    sourceId: trip.id,
    targetType: "trip_problem",
    targetId: created.id,
    summary: `Проблема «${created.title}» по заявке ${trip.order.orderNumber}`,
    meta: { dedupKey: created.dedupKey },
  });
  if (trip.order.orderSource !== "carrier_own") {
    const { queueShipperWebhook } = await import("@/lib/shipper-webhooks");
    queueShipperWebhook({
      companyId: trip.order.shipperCompanyId,
      event: "trip.problem",
      orderId: trip.orderId,
      orderNumber: trip.order.orderNumber,
      tripId: trip.id,
      problemId: created.id,
      title: created.title,
    });
  }
  return created;
}

export async function listTripProblems(params: {
  session: SessionUser;
  status?: string;
  tripId?: string;
  ownerUserId?: string;
}) {
  const staff = params.session.role === "admin" || params.session.role === "dispatcher";
  const where: Prisma.TripProblemWhereInput = {};
  if (params.status && params.status !== "all") {
    if (params.status === "open_queue") {
      where.status = { in: [...OPEN_TRIP_PROBLEM_STATUSES] };
    } else {
      where.status = params.status as TripProblemStatus;
    }
  }
  if (params.tripId) where.tripId = params.tripId;
  if (params.ownerUserId && staff) where.ownerUserId = params.ownerUserId;

  if (params.session.role === "carrier_owner") {
    where.trip = { carrierCompanyId: params.session.companyId };
  } else if (params.session.role === "driver_light") {
    const driver = await prisma.driver.findFirst({
      where: { phone: params.session.phone, companyId: params.session.companyId },
      select: { id: true },
    });
    where.trip = { assignedDriverId: driver?.id || "__none__" };
  } else if (!staff) {
    throw new DomainError("Недостаточно прав", 403, "FORBIDDEN");
  }

  return prisma.tripProblem.findMany({
    where,
    include: {
      owner: { select: { id: true, fullName: true } },
      createdBy: { select: { id: true, fullName: true, role: true } },
      trip: {
        select: {
          id: true,
          status: true,
          startCity: true,
          endCity: true,
          carrierCompany: { select: { companyName: true } },
          order: { select: { orderNumber: true } },
        },
      },
      _count: { select: { comments: true, files: true } },
    },
    orderBy: [{ severity: "desc" }, { createdAt: "asc" }],
    take: 200,
  });
}

export function stripInternalComments<T extends { internal: boolean }>(
  comments: T[],
  session: SessionUser
) {
  if (session.role === "admin" || session.role === "dispatcher") return comments;
  return comments.filter((c) => !c.internal);
}

export async function getTripProblem(id: string, session: SessionUser) {
  const row = await prisma.tripProblem.findUnique({
    where: { id },
    include: {
      owner: { select: { id: true, fullName: true } },
      createdBy: { select: { id: true, fullName: true, role: true } },
      closedBy: { select: { id: true, fullName: true } },
      comments: {
        orderBy: { createdAt: "asc" },
        include: { author: { select: { fullName: true } } },
      },
      files: { orderBy: { createdAt: "asc" } },
      trip: {
        select: {
          id: true,
          status: true,
          carrierCompanyId: true,
          assignedDriverId: true,
          startCity: true,
          endCity: true,
          issueFlag: true,
          carrierCompany: { select: { companyName: true } },
          order: { select: { orderNumber: true, orderSource: true } },
        },
      },
    },
  });
  if (!row) throw new DomainError("Проблема не найдена", 404, "NOT_FOUND");
  await assertCanAccessTripProblem(session, row.trip);
  return {
    ...row,
    comments: stripInternalComments(row.comments, session),
  };
}

export async function patchTripProblem(
  id: string,
  session: SessionUser,
  body: {
    status?: TripProblemStatus;
    severity?: TripProblemSeverity;
    ownerUserId?: string | null;
    financialImpactAmount?: number | null;
    financialImpactNote?: string | null;
    financialImpactConfirmed?: boolean;
    closeResult?: string | null;
  }
) {
  if (session.role !== "admin" && session.role !== "dispatcher") {
    throw new DomainError("Менять карточку проблемы может диспетчер РУСИНВЕСТ", 403, "FORBIDDEN");
  }
  const existing = await prisma.tripProblem.findUnique({ where: { id } });
  if (!existing) throw new DomainError("Проблема не найдена", 404, "NOT_FOUND");

  const data: Prisma.TripProblemUpdateInput = {};
  if (body.severity) data.severity = body.severity;
  if (body.ownerUserId !== undefined) {
    data.owner = body.ownerUserId ? { connect: { id: body.ownerUserId } } : { disconnect: true };
  }
  if (body.financialImpactAmount !== undefined) {
    data.financialImpactAmount = body.financialImpactAmount;
  }
  if (body.financialImpactNote !== undefined) data.financialImpactNote = body.financialImpactNote;
  if (typeof body.financialImpactConfirmed === "boolean") {
    data.financialImpactConfirmed = body.financialImpactConfirmed;
  }

  if (body.status === "closed" || body.status === "resolved") {
    const result = String(body.closeResult || existing.closeResult || "").trim();
    if (result.length < 5) {
      throw new DomainError("Закрытие требует результат (не короче 5 символов)", 400, "CLOSE_RESULT");
    }
    data.status = body.status;
    data.closeResult = result;
    data.closedAt = new Date();
    data.closedBy = { connect: { id: session.id } };
  } else if (body.status) {
    data.status = body.status;
  }

  const updated = await prisma.tripProblem.update({ where: { id }, data });
  await syncTripIssueFlag(existing.tripId);
  return updated;
}

export async function addTripProblemFile(
  id: string,
  session: SessionUser,
  file: { fileName: string; filePath: string; fileSize: number; mimeType: string }
) {
  const problem = await prisma.tripProblem.findUnique({
    where: { id },
    include: { trip: { select: { carrierCompanyId: true, assignedDriverId: true } } },
  });
  if (!problem) throw new DomainError("Проблема не найдена", 404, "NOT_FOUND");
  await assertCanAccessTripProblem(session, problem.trip);
  return prisma.tripProblemFile.create({
    data: {
      problemId: id,
      fileName: file.fileName,
      filePath: file.filePath,
      fileSize: file.fileSize,
      mimeType: file.mimeType,
      uploadedByUserId: session.id,
    },
  });
}

export async function addTripProblemComment(
  id: string,
  session: SessionUser,
  body: string,
  internal = false
) {
  const problem = await prisma.tripProblem.findUnique({
    where: { id },
    include: { trip: { select: { carrierCompanyId: true, assignedDriverId: true } } },
  });
  if (!problem) throw new DomainError("Проблема не найдена", 404, "NOT_FOUND");
  await assertCanAccessTripProblem(session, problem.trip);
  const staff = session.role === "admin" || session.role === "dispatcher";
  if (internal && !staff) {
    throw new DomainError("Внутренний комментарий доступен только сотрудникам РУСИНВЕСТ", 403, "FORBIDDEN");
  }
  const text = body.trim();
  if (text.length < 2) throw new DomainError("Введите комментарий", 400, "EMPTY");
  return prisma.tripProblemComment.create({
    data: {
      problemId: id,
      authorUserId: session.id,
      authorRole: session.role,
      body: text,
      internal: Boolean(internal && staff),
    },
  });
}
