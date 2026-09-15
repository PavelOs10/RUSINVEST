import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { suggestAddresses, getGeocoderKey, formatStreetSuggestion } from "@/lib/yandex";
import { suggestDaDataStreets } from "@/lib/dadata";

const LIMIT = 15;

function isStreetAddress(label: string) {
  return /\d/.test(label) || /улица|ул\.|проспект|пер\.|шоссе|бульвар|набережная|дом|д\./i.test(label);
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const city = searchParams.get("city")?.trim();
    if (q.length < 2) return apiSuccess([]);

    const seen = new Set<string>();
    const suggestions: string[] = [];
    function add(label: string) {
      const v = label.trim();
      if (!v || seen.has(v) || !isStreetAddress(v)) return;
      seen.add(v);
      suggestions.push(v);
    }

    const daData = await suggestDaDataStreets(q, city, LIMIT).catch(() => [] as string[]);
    for (const label of daData) add(label);

    const orders = await prisma.order.findMany({
      where: {
        OR: [{ shipperCompanyId: session.companyId }, { ownerCarrierCompanyId: session.companyId }],
        ...(city
          ? {
              AND: [
                {
                  OR: [
                    { pickupCity: { contains: city, mode: "insensitive" as const } },
                    { dropoffCity: { contains: city, mode: "insensitive" as const } },
                  ],
                },
              ],
            }
          : {}),
      },
      select: { pickupAddress: true, dropoffAddress: true },
      take: 50,
      orderBy: { createdAt: "desc" },
    });

    const qLower = q.toLowerCase();
    for (const o of orders) {
      for (const addr of [o.pickupAddress, o.dropoffAddress]) {
        if (addr && addr.toLowerCase().includes(qLower)) add(addr);
      }
    }

    if (getGeocoderKey() && suggestions.length < LIMIT) {
      const query = city ? `${city}, ${q}` : q;
      const points = await suggestAddresses(query, { results: LIMIT });
      for (const p of points) {
        if (!p.street && !p.house && p.kind === "locality") continue;
        add(formatStreetSuggestion(p));
        if (suggestions.length >= LIMIT) break;
      }
    }

    return apiSuccess(suggestions.slice(0, LIMIT));
  } catch (error) {
    return handleApiError(error);
  }
}
