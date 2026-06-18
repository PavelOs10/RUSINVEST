import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim().toLowerCase() || "";
    const city = searchParams.get("city")?.trim();
    if (q.length < 2) return apiSuccess([]);

    const orders = await prisma.order.findMany({
      where: {
        shipperCompanyId: session.companyId,
        ...(city ? { OR: [{ pickupCity: { contains: city, mode: "insensitive" } }, { dropoffCity: { contains: city, mode: "insensitive" } }] } : {}),
      },
      select: { pickupAddress: true, dropoffAddress: true },
      take: 50,
      orderBy: { createdAt: "desc" },
    });

    const seen = new Set<string>();
    const suggestions: string[] = [];
    for (const o of orders) {
      for (const addr of [o.pickupAddress, o.dropoffAddress]) {
        if (!addr || seen.has(addr)) continue;
        if (addr.toLowerCase().includes(q)) {
          seen.add(addr);
          suggestions.push(addr);
        }
      }
    }
    return apiSuccess(suggestions.slice(0, 8));
  } catch (error) {
    return handleApiError(error);
  }
}
