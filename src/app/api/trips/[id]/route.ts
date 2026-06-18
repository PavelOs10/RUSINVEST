import { NextRequest } from "next/server";
import { TripEventType, TripStatus, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  checkTripDocumentsComplete,
  computeFinanceFromTrip,
  generateBackhaulSuggestions,
  generateInvoiceNumber,
} from "@/lib/services";
import { DRIVER_NEXT_STATUS } from "@/lib/constants";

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
    await requireSession();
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
      include: { order: true },
    });
    if (!trip) return apiError("Рейс не найден", 404);

    if (body.action === "accept") {
      if (session.role !== "carrier_owner") return apiError("Доступ запрещён", 403);
      const updated = await prisma.trip.update({
        where: { id },
        data: {
          carrierCompanyId: session.companyId,
          status: "accepted",
          assignedVehicleId: body.assignedVehicleId,
          assignedDriverId: body.assignedDriverId,
        },
      });
      await prisma.tripEvent.create({
        data: {
          tripId: id,
          eventType: "accepted",
          createdByUserId: session.id,
          source: "carrier",
          comment: body.comment,
        },
      });
      await prisma.order.update({ where: { id: trip.orderId }, data: { status: "in_progress" } });
      return apiSuccess(updated);
    }

    if (body.action === "reject") {
      if (session.role !== "carrier_owner") return apiError("Доступ запрещён", 403);
      await prisma.trip.update({
        where: { id },
        data: { carrierCompanyId: null, status: "assigned", assignedDriverId: null, assignedVehicleId: null },
      });
      await prisma.order.update({ where: { id: trip.orderId }, data: { status: "published" } });
      return apiSuccess({ rejected: true });
    }

    if (body.action === "advance_status") {
      const allowedRoles: UserRole[] = ["carrier_owner", "driver_light", "dispatcher"];
      if (!allowedRoles.includes(session.role)) return apiError("Доступ запрещён", 403);

      let newStatus = body.status as TripStatus;
      if (!newStatus && session.role === "driver_light") {
        newStatus = DRIVER_NEXT_STATUS[trip.status] as TripStatus;
      }
      if (!newStatus) return apiError("Не указан статус");

      const updated = await prisma.trip.update({
        where: { id },
        data: {
          status: newStatus,
          ...(newStatus === "en_route" && { actualDepartureAt: new Date() }),
          ...(newStatus === "completed" && { actualArrivalAt: new Date() }),
        },
      });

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

      if (newStatus === "unloaded" && trip.order.orderSource !== "carrier_own") {
        await generateBackhaulSuggestions(id);
      }

      if (newStatus === "completed") {
        const docsComplete =
          trip.order.orderSource === "carrier_own"
            ? true
            : await checkTripDocumentsComplete(id);
        const orderStatus = docsComplete ? "closed" : "docs_pending";
        await prisma.order.update({ where: { id: trip.orderId }, data: { status: orderStatus } });

        const finance = computeFinanceFromTrip({ ...updated, order: trip.order });
        await prisma.financeRecord.upsert({
          where: { tripId: id },
          create: { tripId: id, ...finance },
          update: finance,
        });

        if (trip.order.orderSource !== "carrier_own") {
          const invoiceNumber = await generateInvoiceNumber();
          await prisma.invoice.create({
            data: {
              invoiceNumber,
              companyId: trip.order.shipperCompanyId,
              tripId: id,
              amount: finance.revenueAmount,
              dueDate: new Date(Date.now() + 14 * 86400000),
              description: `Оплата рейса ${trip.order.orderNumber}`,
            },
          });
        }
      }

      return apiSuccess(updated);
    }

    if (body.action === "set_issue") {
      const updated = await prisma.trip.update({
        where: { id },
        data: {
          issueFlag: body.issueFlag ?? true,
          issueComment: body.issueComment,
          status: body.issueFlag ? "issue" : trip.status,
        },
      });
      if (body.issueFlag) {
        await prisma.tripEvent.create({
          data: {
            tripId: id,
            eventType: "problem_reported",
            createdByUserId: session.id,
            source: session.role === "driver_light" ? "driver" : "dispatcher",
            comment: body.issueComment,
          },
        });
      }
      return apiSuccess(updated);
    }

    const updated = await prisma.trip.update({
      where: { id },
      data: {
        ...(body.carrierCompanyId !== undefined && { carrierCompanyId: body.carrierCompanyId }),
        ...(body.assignedVehicleId !== undefined && { assignedVehicleId: body.assignedVehicleId }),
        ...(body.assignedDriverId !== undefined && { assignedDriverId: body.assignedDriverId }),
        ...(body.status && { status: body.status }),
        ...(body.plannedDepartureAt && { plannedDepartureAt: new Date(body.plannedDepartureAt) }),
      },
    });

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
