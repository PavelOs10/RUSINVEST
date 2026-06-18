import prisma from "./prisma";
import { Order, Trip } from "@prisma/client";
import { decimalToNumber } from "./utils";

import { estimateCityDistance } from "./distances";

export function scoreBackhaul(params: {
  distanceKm: number;
  waitingHours: number;
  revenue: number;
  extraCost: number;
  margin: number;
}) {
  const distanceScore = Math.max(0, 100 - params.distanceKm * 0.15);
  const timeScore = Math.max(0, 100 - params.waitingHours * 8);
  const marginScore = Math.min(100, params.margin / 1000);
  return Math.round(distanceScore * 0.35 + timeScore * 0.25 + marginScore * 0.4);
}

export async function generateOrderNumber() {
  const orders = await prisma.order.findMany({
    where: { orderNumber: { startsWith: "РЛ-" } },
    select: { orderNumber: true },
  });
  const maxNum = orders.reduce((max, o) => {
    const n = parseInt(o.orderNumber.replace(/^РЛ-/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `РЛ-${maxNum + 1}`;
}

export async function generateCarrierOwnOrderNumber() {
  const orders = await prisma.order.findMany({
    where: { orderNumber: { startsWith: "СВ-" } },
    select: { orderNumber: true },
  });
  const maxNum = orders.reduce((max, o) => {
    const n = parseInt(o.orderNumber.replace(/^СВ-/, ""), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `СВ-${maxNum + 1}`;
}

export async function generateInvoiceNumber() {
  const year = new Date().getFullYear();
  const count = await prisma.invoice.count();
  return `INV-${year}-${String(count + 1).padStart(5, "0")}`;
}

export async function generateBackhaulSuggestions(baseTripId: string) {
  const baseTrip = await prisma.trip.findUnique({
    where: { id: baseTripId },
    include: { order: true },
  });
  if (!baseTrip || !["unloaded", "returned", "completed"].includes(baseTrip.status)) {
    return [];
  }

  const candidates = await prisma.order.findMany({
    where: {
      status: { in: ["verified", "published"] },
      orderSource: "platform",
      pickupCity: baseTrip.endCity,
      id: { not: baseTrip.orderId },
    },
    take: 10,
  });

  const suggestions = [];
  for (const candidate of candidates) {
    const distanceKm = estimateCityDistance(baseTrip.endCity, candidate.pickupCity);
    const waitingHours = 4;
    const revenue = decimalToNumber(candidate.ratePrice);
    const extraCost = distanceKm * 35 + waitingHours * 500;
    const margin = revenue - extraCost;
    const score = scoreBackhaul({ distanceKm, waitingHours, revenue, extraCost, margin });

    if (score < 30) continue;

    const suggestion = await prisma.backhaulSuggestion.create({
      data: {
        baseTripId,
        candidateOrderId: candidate.id,
        suggestedPickupCity: candidate.pickupCity,
        suggestedDropoffCity: candidate.dropoffCity,
        distanceFromLastDropoffKm: distanceKm,
        waitingTimeHours: waitingHours,
        estimatedExtraCost: extraCost,
        estimatedRevenue: revenue,
        estimatedMargin: margin,
        score,
        recommendationReason: `Обратка из ${baseTrip.endCity}: расстояние ${distanceKm} км, маржа ~${Math.round(margin)} ₽`,
      },
      include: { candidateOrder: true },
    });
    suggestions.push(suggestion);
  }

  return suggestions.sort((a, b) => b.score - a.score);
}

export function computeFinanceFromTrip(trip: Trip & { order?: Order }) {
  const revenue = decimalToNumber(trip.revenue ?? trip.order?.ratePrice ?? 0);
  const loadedMiles = trip.loadedMiles ?? estimateCityDistance(trip.startCity, trip.endCity);
  const emptyBefore = trip.emptyMilesBefore ?? 0;
  const emptyAfter = trip.emptyMilesAfter ?? 0;

  const fuelCost = (loadedMiles + emptyBefore + emptyAfter) * 18;
  const driverPayment = revenue * 0.35;
  const tollCost = loadedMiles * 2.5;
  const extraCosts = 1500;
  const downtimeCost = (trip.issueFlag ? 1 : 0) * 3000;
  const marginFact = revenue - fuelCost - driverPayment - tollCost - extraCosts - downtimeCost;

  return {
    revenueAmount: revenue,
    driverPayment,
    fuelCostEstimate: fuelCost,
    tollCostEstimate: tollCost,
    extraCosts,
    downtimeCost,
    marginFact,
  };
}

export const REQUIRED_TRIP_DOCS = ["transport_note", "pod", "container_photo"] as const;

export async function checkTripDocumentsComplete(tripId: string) {
  const docs = await prisma.document.findMany({
    where: { tripId, verificationStatus: { in: ["uploaded", "under_review", "approved"] } },
  });
  const types = new Set(docs.map((d) => d.documentType));
  return REQUIRED_TRIP_DOCS.every((t) => types.has(t));
}
