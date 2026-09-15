import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { matchesPaymentRange } from "@/lib/leasing";
import {
  serializeLeasingOffer,
  shouldHideStaleFromCatalog,
  upsertOfferDataFromBody,
} from "@/lib/leasing-service";

const includePartner = {
  partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } },
} as const;

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const sp = new URL(request.url).searchParams;
    const all = sp.get("all") === "1";
    const isAdmin = session.role === "admin" && all;
    const vehicleKind = sp.get("vehicleKind") || "";
    const vehicleSubtype = sp.get("vehicleSubtype") || "";
    const condition = sp.get("condition") || "";
    const region = sp.get("region") || "";
    const q = (sp.get("q") || "").trim();
    const payment = sp.get("payment") || "";

    const where: Prisma.LeasingOfferWhereInput = isAdmin
      ? {}
      : { isActive: true, publishStatus: "published" };

    if (vehicleKind) where.vehicleKind = vehicleKind;
    if (vehicleSubtype) where.vehicleSubtype = vehicleSubtype;
    if (condition) where.condition = condition;
    if (region) where.region = region;
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { brand: { contains: q, mode: "insensitive" } },
        { model: { contains: q, mode: "insensitive" } },
        { sku: { contains: q, mode: "insensitive" } },
      ];
    }

    const offers = await prisma.leasingOffer.findMany({
      where,
      include: includePartner,
      orderBy: [{ monthlyPayment: "asc" }, { createdAt: "desc" }],
    });

    const serialized = offers
      .filter((o) => (isAdmin ? true : !shouldHideStaleFromCatalog(o)))
      .map((o) => serializeLeasingOffer(o, { includeInternal: isAdmin }))
      .filter((o) => matchesPaymentRange(o.monthlyPayment, payment || "all"));

    return apiSuccess({ offers: serialized, total: serialized.length });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin"] as UserRole[]);
    const body = await request.json();
    const data = upsertOfferDataFromBody(body);
    if (!data.title) return apiError("Укажите название предложения");

    const offer = await prisma.leasingOffer.create({
      data: {
        ...data,
        companyId: session.companyId,
      },
      include: includePartner,
    });

    if (offer.isActive && offer.publishStatus === "published") {
      await prisma.notification.create({
        data: {
          role: "carrier_owner",
          type: "leasing_offer",
          title: "Новое предложение в лизинг",
          body: offer.title,
          link: "/carrier/financing/leasing",
          isRead: false,
        },
      });
    }

    const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
    await recordAutomation({
      kind: AUTOMATION_KINDS.leasing_to_catalog,
      sourceType: offer.sourceType || "manual",
      sourceId: offer.partnerId || offer.id,
      targetType: "leasing_offer",
      targetId: offer.id,
      summary: `Ручное предложение «${offer.title}» в едином каталоге`,
    });

    return apiSuccess({ offer: serializeLeasingOffer(offer, { includeInternal: true }) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
