import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["shipper", "dispatcher", "admin"] as import("@prisma/client").UserRole[]);
    const { searchParams } = new URL(request.url);
    const address = searchParams.get("address")?.trim();
    const city = searchParams.get("city")?.trim();
    if (!address && !city) return apiSuccess({ contact: null });

    const where: Record<string, unknown> = {
      shipperCompanyId: session.companyId,
    };
    if (address) {
      where.OR = [
        { pickupAddress: { contains: address, mode: "insensitive" } },
        { dropoffAddress: { contains: address, mode: "insensitive" } },
      ];
    }
    if (city) where.pickupCity = { contains: city, mode: "insensitive" };

    const order = await prisma.order.findFirst({
      where,
      orderBy: { createdAt: "desc" },
      select: {
        pickupContact: true,
        dropoffContact: true,
        pickupAddress: true,
        dropoffAddress: true,
        orderDirection: true,
      },
    });

    const contact =
      order?.orderDirection === "export_backhaul"
        ? order.pickupContact
        : order?.dropoffContact || order?.pickupContact;

    return apiSuccess({ contact: contact || null });
  } catch (error) {
    return handleApiError(error);
  }
}
