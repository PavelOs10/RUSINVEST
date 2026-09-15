import { createHash } from "crypto";
import { Prisma } from "@prisma/client";
import { decimalToNumber } from "@/lib/utils";
import {
  LEASING_CALC,
  catalogKeySpecs,
  detailCharacteristics,
  indicativePaymentFrom,
  isCatalogVisible,
  parsePhotos,
  parseSpecs,
  specsSummaryLine,
  type LeasingSpecs,
} from "@/lib/leasing";

export function hashLeasingPartnerKey(raw: string) {
  return createHash("sha256").update(raw.trim()).digest("hex");
}

function dec(v: Prisma.Decimal | number | null | undefined): number | null {
  if (v == null) return null;
  return typeof v === "number" ? v : decimalToNumber(v);
}

export type LeasingOfferRow = {
  id: string;
  companyId: string | null;
  title: string;
  sku: string | null;
  vehicleKind: string;
  vehicleSubtype: string | null;
  brand: string | null;
  model: string | null;
  year: number | null;
  condition: string | null;
  specs: string | null;
  specsJson: Prisma.JsonValue | null;
  imageUrl: string | null;
  photos: Prisma.JsonValue | null;
  region: string | null;
  monthlyPayment: Prisma.Decimal | number | null;
  price: Prisma.Decimal | number | null;
  priceOld: Prisma.Decimal | number | null;
  discountPercent: number | null;
  vatIncluded: boolean;
  advanceFromPct: Prisma.Decimal | number | null;
  termMinMonths: number | null;
  termMaxMonths: number | null;
  availabilityStatus: string | null;
  quantity: number | null;
  sourceType: string;
  partnerId: string | null;
  externalId: string | null;
  lastSyncedAt: Date | null;
  syncStatus: string | null;
  needsReview: boolean;
  publishStatus: string;
  calcRateAnnualPct: Prisma.Decimal | number | null;
  residualValuePct: Prisma.Decimal | number | null;
  warrantyNotes: string | null;
  partnerOffersAvailable: boolean;
  validUntil: Date | null;
  externalUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt?: Date;
  partner?: { id: string; name: string; autoHideStale?: boolean; staleAfterHours?: number } | null;
};

export function isPartnerOfferStale(
  offer: Pick<LeasingOfferRow, "sourceType" | "lastSyncedAt" | "partner">,
  now = Date.now()
) {
  if (offer.sourceType !== "partner_api") return false;
  if (!offer.lastSyncedAt) return true;
  const hours = offer.partner?.staleAfterHours ?? 72;
  return now - offer.lastSyncedAt.getTime() > hours * 3600 * 1000;
}

export function shouldHideStaleFromCatalog(offer: LeasingOfferRow) {
  if (!isPartnerOfferStale(offer)) return false;
  return offer.partner?.autoHideStale !== false;
}

export function serializeLeasingOffer(offer: LeasingOfferRow, opts?: { includeInternal?: boolean }) {
  const specs: LeasingSpecs = parseSpecs(offer.specsJson, offer.vehicleKind);
  const photos = parsePhotos(offer.photos, offer.imageUrl);
  const price = dec(offer.price);
  const storedMonthly = dec(offer.monthlyPayment);
  const advanceFromPct = dec(offer.advanceFromPct) ?? LEASING_CALC.defaultAdvancePct;
  const calcRate = dec(offer.calcRateAnnualPct);
  const residual = dec(offer.residualValuePct);
  const monthlyFrom = indicativePaymentFrom({
    price,
    advanceFromPct,
    termMaxMonths: offer.termMaxMonths,
    annualRatePercent: calcRate,
    residualValuePct: residual,
    storedMonthly,
  });
  const stale = isPartnerOfferStale(offer);
  const keySpecs = catalogKeySpecs({
    vehicleKind: offer.vehicleKind,
    year: offer.year,
    condition: offer.condition,
    specs,
  });
  const characteristics = detailCharacteristics({
    brand: offer.brand,
    model: offer.model,
    year: offer.year,
    condition: offer.condition,
    vehicleKind: offer.vehicleKind,
    vehicleSubtype: offer.vehicleSubtype,
    specs,
  });

  const publicOffer = {
    id: offer.id,
    sku: offer.sku,
    title: offer.title,
    vehicleKind: offer.vehicleKind,
    vehicleSubtype: offer.vehicleSubtype,
    brand: offer.brand,
    model: offer.model,
    year: offer.year,
    condition: offer.condition,
    specs: offer.specs || specsSummaryLine({
      vehicleKind: offer.vehicleKind,
      year: offer.year,
      condition: offer.condition,
      specs,
    }),
    specsJson: specs,
    photos,
    imageUrl: photos[0] || offer.imageUrl,
    region: offer.region,
    monthlyPayment: monthlyFrom,
    price,
    priceOld: dec(offer.priceOld),
    vatIncluded: offer.vatIncluded,
    advanceFromPct,
    termMinMonths: offer.termMinMonths ?? LEASING_CALC.minTermMonths,
    termMaxMonths: offer.termMaxMonths ?? LEASING_CALC.maxTermMonths,
    availabilityStatus: offer.availabilityStatus || "in_stock",
    quantity: offer.quantity,
    warrantyNotes: offer.warrantyNotes,
    partnerOffersAvailable: offer.partnerOffersAvailable,
    calcRateAnnualPct: calcRate ?? LEASING_CALC.annualRatePercent,
    residualValuePct: residual ?? LEASING_CALC.residualValuePct,
    keySpecs,
    characteristics,
    catalogVisible: isCatalogVisible(offer) && !shouldHideStaleFromCatalog(offer),
    stale,
  };

  if (!opts?.includeInternal) return publicOffer;

  return {
    ...publicOffer,
    companyId: offer.companyId,
    sourceType: offer.sourceType,
    partnerId: offer.partnerId,
    partnerName: offer.partner?.name ?? null,
    externalId: offer.externalId,
    lastSyncedAt: offer.lastSyncedAt?.toISOString() ?? null,
    syncStatus: stale ? "stale" : offer.syncStatus,
    needsReview: offer.needsReview || stale,
    publishStatus: offer.publishStatus,
    isActive: offer.isActive,
    validUntil: offer.validUntil?.toISOString() ?? null,
    externalUrl: offer.externalUrl,
    createdAt: offer.createdAt.toISOString(),
    updatedAt: offer.updatedAt?.toISOString() ?? null,
  };
}

export function upsertOfferDataFromBody(
  body: Record<string, unknown>,
  extras?: { sourceType?: string; partnerId?: string | null; externalId?: string | null }
) {
  const price = body.price != null && body.price !== "" ? Number(body.price) : null;
  const advanceFromPct =
    body.advanceFromPct != null && body.advanceFromPct !== ""
      ? Number(body.advanceFromPct)
      : LEASING_CALC.defaultAdvancePct;
  const termMaxMonths =
    body.termMaxMonths != null && body.termMaxMonths !== ""
      ? Number(body.termMaxMonths)
      : LEASING_CALC.maxTermMonths;
  const calcRate =
    body.calcRateAnnualPct != null && body.calcRateAnnualPct !== ""
      ? Number(body.calcRateAnnualPct)
      : LEASING_CALC.annualRatePercent;
  const residual =
    body.residualValuePct != null && body.residualValuePct !== ""
      ? Number(body.residualValuePct)
      : LEASING_CALC.residualValuePct;
  const storedMonthly =
    body.monthlyPayment != null && body.monthlyPayment !== "" ? Number(body.monthlyPayment) : null;
  const monthlyPayment =
    storedMonthly ??
    indicativePaymentFrom({
      price,
      advanceFromPct,
      termMaxMonths,
      annualRatePercent: calcRate,
      residualValuePct: residual,
    });

  const photos = parsePhotos(body.photos, typeof body.imageUrl === "string" ? body.imageUrl : null);
  const publishStatus =
    typeof body.publishStatus === "string" && body.publishStatus
      ? body.publishStatus
      : body.isActive === false
        ? "paused"
        : "published";
  const isActive = publishStatus === "published";

  return {
    title: String(body.title || "").trim(),
    sku: typeof body.sku === "string" ? body.sku.trim() || null : null,
    vehicleKind: String(body.vehicleKind || "truck"),
    vehicleSubtype: typeof body.vehicleSubtype === "string" ? body.vehicleSubtype || null : null,
    brand: typeof body.brand === "string" ? body.brand.trim() || null : null,
    model: typeof body.model === "string" ? body.model.trim() || null : null,
    year: body.year != null && body.year !== "" ? Number(body.year) : null,
    condition: typeof body.condition === "string" ? body.condition || null : null,
    specs: typeof body.specs === "string" ? body.specs.trim() || null : null,
    specsJson: body.specsJson && typeof body.specsJson === "object" ? (body.specsJson as Prisma.InputJsonValue) : Prisma.JsonNull,
    imageUrl: photos[0] || (typeof body.imageUrl === "string" ? body.imageUrl : null),
    photos: photos.length ? (photos as Prisma.InputJsonValue) : Prisma.JsonNull,
    region: typeof body.region === "string" ? body.region.trim() || null : null,
    monthlyPayment: monthlyPayment != null ? new Prisma.Decimal(monthlyPayment) : null,
    price: price != null && Number.isFinite(price) ? new Prisma.Decimal(price) : null,
    priceOld:
      body.priceOld != null && body.priceOld !== "" ? new Prisma.Decimal(Number(body.priceOld)) : null,
    vatIncluded: body.vatIncluded !== false,
    advanceFromPct: new Prisma.Decimal(advanceFromPct),
    termMinMonths:
      body.termMinMonths != null && body.termMinMonths !== ""
        ? Number(body.termMinMonths)
        : LEASING_CALC.minTermMonths,
    termMaxMonths,
    availabilityStatus:
      typeof body.availabilityStatus === "string" ? body.availabilityStatus : "in_stock",
    quantity: body.quantity != null && body.quantity !== "" ? Number(body.quantity) : null,
    sourceType: extras?.sourceType || (typeof body.sourceType === "string" ? body.sourceType : "manual"),
    partnerId: (() => {
      const raw = extras?.partnerId !== undefined ? extras.partnerId : typeof body.partnerId === "string" ? body.partnerId : null;
      return raw && String(raw).trim() ? String(raw).trim() : null;
    })(),
    externalId: (() => {
      const raw = extras?.externalId !== undefined ? extras.externalId : typeof body.externalId === "string" ? body.externalId : null;
      return raw && String(raw).trim() ? String(raw).trim() : null;
    })(),
    warrantyNotes: typeof body.warrantyNotes === "string" ? body.warrantyNotes.trim() || null : null,
    partnerOffersAvailable: body.partnerOffersAvailable !== false,
    publishStatus,
    isActive,
    calcRateAnnualPct: new Prisma.Decimal(calcRate),
    residualValuePct: new Prisma.Decimal(residual),
    needsReview: body.needsReview === true,
  };
}
