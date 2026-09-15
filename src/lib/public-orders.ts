import type { ContainerType, Prisma, VatMode } from "@prisma/client";
import prisma from "@/lib/prisma";

const ALLOWED_VAT_MODES = new Set<VatMode>(["no_vat", "vat_0", "vat_5", "vat_7", "vat_10", "vat_22"]);
const ALLOWED_CONTAINER_TYPES = new Set<ContainerType>(["ft20", "ft40", "reefer", "high_cube"]);
export const PUBLIC_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type PublicOrderFilters = {
  origin?: string;
  destination?: string;
  dateFrom?: string;
  dateTo?: string;
  containerType?: string;
  minWeightKg?: string;
  maxWeightKg?: string;
  vatMode?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
};

const publicOrderSelect = {
  id: true,
  publicId: true,
  pickupCity: true,
  dropoffCity: true,
  readyDate: true,
  pickupTimeWindowFrom: true,
  pickupTimeWindowTo: true,
  containerType: true,
  containerTypeDetailed: true,
  cargoWeight: true,
  carrierPayout: true,
  publicPayoutVisible: true,
  publicWeightVisible: true,
  publicPublishedAt: true,
  vatMode: true,
  distanceKm: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrderSelect;

type PublicOrderRow = Prisma.OrderGetPayload<{ select: typeof publicOrderSelect }>;

function containerFields(value: ContainerType, detailed: string | null) {
  if (value === "ft20") return { containerType: "dry", containerSize: "20" };
  if (value === "ft40") return { containerType: "dry", containerSize: "40" };
  if (value === "reefer") return { containerType: "reefer", containerSize: detailed || null };
  return { containerType: "high_cube", containerSize: detailed || "40HC" };
}

export function serializePublicOrder(row: PublicOrderRow) {
  return {
    publicId: row.publicId,
    origin: row.pickupCity,
    destination: row.dropoffCity,
    loadingDateFrom: (row.pickupTimeWindowFrom || row.readyDate).toISOString(),
    loadingDateTo: (row.pickupTimeWindowTo || row.readyDate).toISOString(),
    ...containerFields(row.containerType, row.containerTypeDetailed),
    cargoWeightKg:
      row.publicWeightVisible && row.cargoWeight != null ? Math.round(row.cargoWeight) : null,
    carrierPayout:
      row.publicPayoutVisible && row.carrierPayout != null ? Number(row.carrierPayout) : null,
    currency: "RUB" as const,
    vatMode: row.vatMode,
    distanceKm: row.distanceKm == null ? null : Math.round(row.distanceKm),
    publishedAt: (row.publicPublishedAt || row.createdAt).toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    status: "open" as const,
  };
}

function parseDate(value: string | undefined, endOfDay = false) {
  if (!value) return null;
  const date = new Date(endOfDay ? `${value}T23:59:59.999Z` : `${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function positiveNumber(value: string | undefined) {
  if (!value) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function baseWhere(now: Date): Prisma.OrderWhereInput {
  return {
    orderSource: "platform",
    isPublic: true,
    status: "published",
    financialAdmission: "admitted",
    markedForDeletion: false,
    readyDate: { gte: now },
    AND: [
      {
        OR: [{ publicExpiresAt: null }, { publicExpiresAt: { gte: now } }],
      },
    ],
    orderNumber: { not: { startsWith: "DEMO-" } },
    assignments: { none: { status: "confirmed" } },
    trips: { none: { carrierCompanyId: { not: null } } },
    shipperCompany: {
      status: "active",
      accessState: "operational",
      isBlacklisted: false,
    },
  };
}

function buildWhere(filters: PublicOrderFilters, now: Date): Prisma.OrderWhereInput {
  const where = baseWhere(now);
  const and: Prisma.OrderWhereInput[] = [];
  const dateFrom = parseDate(filters.dateFrom);
  const dateTo = parseDate(filters.dateTo, true);
  const minWeight = positiveNumber(filters.minWeightKg);
  const maxWeight = positiveNumber(filters.maxWeightKg);

  if (filters.origin?.trim()) {
    and.push({ pickupCity: { contains: filters.origin.trim(), mode: "insensitive" } });
  }
  if (filters.destination?.trim()) {
    and.push({ dropoffCity: { contains: filters.destination.trim(), mode: "insensitive" } });
  }
  if (dateFrom) and.push({ readyDate: { gte: dateFrom } });
  if (dateTo) and.push({ readyDate: { lte: dateTo } });
  if (filters.containerType && ALLOWED_CONTAINER_TYPES.has(filters.containerType as ContainerType)) {
    and.push({ containerType: filters.containerType as ContainerType });
  }
  if (minWeight != null) and.push({ cargoWeight: { gte: minWeight } });
  if (maxWeight != null) and.push({ cargoWeight: { lte: maxWeight } });
  if (filters.vatMode && ALLOWED_VAT_MODES.has(filters.vatMode as VatMode)) {
    and.push({ vatMode: filters.vatMode as VatMode });
  }
  if (and.length) {
    where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), ...and];
  }
  return where;
}

export async function listPublicOrders(filters: PublicOrderFilters) {
  const now = new Date();
  const page = Math.max(1, Math.min(10_000, Number(filters.page) || 1));
  const pageSize = Math.max(1, Math.min(50, Number(filters.pageSize) || 20));
  const where = buildWhere(filters, now);
  const orderBy: Prisma.OrderOrderByWithRelationInput =
    filters.sort === "publishedAt" ? { createdAt: "desc" } : { readyDate: "asc" };

  const [rows, total] = await Promise.all([
    prisma.order.findMany({
      where,
      select: publicOrderSelect,
      orderBy,
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.order.count({ where }),
  ]);

  return {
    items: rows.map(serializePublicOrder),
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    generatedAt: now.toISOString(),
    source: "production" as const,
  };
}

export async function findPublicOrderByPublicId(id: string) {
  if (!PUBLIC_ID_RE.test(id)) return null;
  const row = await prisma.order.findFirst({
    where: { ...baseWhere(new Date()), publicId: id },
    select: publicOrderSelect,
  });
  return row ? { internalId: row.id, order: serializePublicOrder(row) } : null;
}

export async function resolvePublicOrderToken(id: string) {
  if (!PUBLIC_ID_RE.test(id)) return null;
  return prisma.order.findFirst({
    where: {
      publicId: id,
      orderSource: "platform",
      orderNumber: { not: { startsWith: "DEMO-" } },
    },
    select: {
      id: true,
      pickupCity: true,
      dropoffCity: true,
      status: true,
      markedForDeletion: true,
    },
  });
}
