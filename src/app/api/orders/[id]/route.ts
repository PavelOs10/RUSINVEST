import { NextRequest } from "next/server";
import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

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
      },
    });

    if (!order) return apiError("Заявка не найдена", 404);
    if (session.role === "shipper" && order.shipperCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }
    if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      if (company?.shippingLineName && order.shippingLine !== company.shippingLineName) {
        return apiError("Доступ запрещён", 403);
      }
    }
    if (session.role === "carrier_owner") {
      const ownsTrip = order.trips.some((t) => t.carrierCompanyId === session.companyId);
      const onMarketplace = ["published", "verified"].includes(order.status) && !order.trips.some((t) => t.carrierCompanyId);
      if (!ownsTrip && !onMarketplace) return apiError("Доступ запрещён", 403);
    }

    const docs = await prisma.document.findMany({
      where: { entityType: "order", entityId: id },
      include: { uploadedBy: { select: { fullName: true } } },
    });

    return apiSuccess({ ...order, orderDocuments: docs });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["dispatcher", "admin", "shipper"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const existing = await prisma.order.findUnique({ where: { id } });
    if (!existing) return apiError("Заявка не найдена", 404);

    if (session.role === "shipper" && existing.shipperCompanyId !== session.companyId) {
      return apiError("Доступ запрещён", 403);
    }

    const order = await prisma.order.update({
      where: { id },
      data: {
        ...(body.status && { status: body.status }),
        ...(body.cargoName !== undefined && { cargoName: body.cargoName }),
        ...(body.ratePrice !== undefined && { ratePrice: body.ratePrice }),
        ...(body.specialRequirements !== undefined && { specialRequirements: body.specialRequirements }),
        ...(body.pickupAddress && { pickupAddress: body.pickupAddress }),
        ...(body.dropoffAddress && { dropoffAddress: body.dropoffAddress }),
      },
    });

    return apiSuccess(order);
  } catch (error) {
    return handleApiError(error);
  }
}
