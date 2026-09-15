import { NextRequest } from "next/server";
import { randomBytes } from "crypto";
import { type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { hashLeasingPartnerKey } from "@/lib/leasing-service";

function slugify(name: string) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || `partner-${Date.now()}`;
}

function partnerPublicFields(p: {
  id: string;
  name: string;
  slug: string;
  brand: string | null;
  legalName: string | null;
  inn: string | null;
  isActive: boolean;
  supportsTrucks: boolean;
  supportsTrailers: boolean;
  supportsNew: boolean;
  supportsUsed: boolean;
}) {
  return {
    id: p.id,
    name: p.brand || p.name,
    brand: p.brand || p.name,
    slug: p.slug,
    legalName: p.legalName,
    inn: p.inn,
    isActive: p.isActive,
    supportsTrucks: p.supportsTrucks,
    supportsTrailers: p.supportsTrailers,
    supportsNew: p.supportsNew,
    supportsUsed: p.supportsUsed,
  };
}

export async function GET() {
  try {
    const session = await requireSession(["admin", "carrier_owner"] as UserRole[]);
    const partners = await prisma.leasingPartner.findMany({
      where: session.role === "admin" ? undefined : { isActive: true },
      include: { _count: { select: { offers: true } } },
      orderBy: [{ brand: "asc" }, { name: "asc" }],
    });
    return apiSuccess({
      partners: partners.map((p) => ({
        ...partnerPublicFields(p),
        ...(session.role === "admin"
          ? {
              autoPublish: p.autoPublish,
              staleAfterHours: p.staleAfterHours,
              autoHideStale: p.autoHideStale,
              hasApiKey: Boolean(p.apiKeyHash),
              offersCount: p._count.offers,
              createdAt: p.createdAt,
            }
          : {}),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const body = await request.json();
    const name = String(body.name || "").trim();
    if (!name) return apiError("Укажите название партнёра");
    const slugBase = String(body.slug || slugify(name));
    let slug = slugBase;
    let n = 1;
    while (await prisma.leasingPartner.findUnique({ where: { slug } })) {
      slug = `${slugBase}-${++n}`;
    }
    const apiKey = `lk_${randomBytes(24).toString("hex")}`;
    const partner = await prisma.leasingPartner.create({
      data: {
        name,
        slug,
        apiKeyHash: hashLeasingPartnerKey(apiKey),
        autoPublish: body.autoPublish === true,
        staleAfterHours: Number(body.staleAfterHours) || 72,
        autoHideStale: body.autoHideStale !== false,
        isActive: body.isActive !== false,
      },
    });
    return apiSuccess({ partner: { ...partner, apiKey } }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
