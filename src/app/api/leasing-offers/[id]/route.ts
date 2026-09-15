import { NextRequest } from "next/server";
import { type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { serializeLeasingOffer, upsertOfferDataFromBody } from "@/lib/leasing-service";

const includePartner = {
  partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } },
} as const;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { id } = await params;
    const offer = await prisma.leasingOffer.findUnique({ where: { id }, include: includePartner });
    if (!offer) return apiError("Предложение не найдено", 404);
    return apiSuccess({ offer: serializeLeasingOffer(offer, { includeInternal: false }) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.leasingOffer.findUnique({
      where: { id },
      include: { partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } } },
    });
    if (!existing) return apiError("Предложение не найдено", 404);
    const body = await request.json();
    const prev = serializeLeasingOffer(existing, { includeInternal: true });
    const data = upsertOfferDataFromBody({
      ...prev,
      ...body,
      monthlyPayment: body.monthlyPayment,
      specsJson: body.specsJson ?? existing.specsJson,
      photos: body.photos ?? prev.photos,
    });
    if (body.title !== undefined && !data.title) return apiError("Укажите название предложения");

    const offer = await prisma.leasingOffer.update({
      where: { id },
      data,
      include: includePartner,
    });
    return apiSuccess({ offer: serializeLeasingOffer(offer, { includeInternal: true }) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const existing = await prisma.leasingOffer.findUnique({
      where: { id },
      include: { _count: { select: { applications: true } } },
    });
    if (!existing) return apiError("Не найдено", 404);

    const hasApps = existing._count.applications > 0;
    const emptyDraft = existing.publishStatus === "draft" && !hasApps;
    if (!emptyDraft) {
      const offer = await prisma.leasingOffer.update({
        where: { id },
        data: { publishStatus: "archived", isActive: false, availabilityStatus: existing.availabilityStatus || "unavailable" },
        include: {
          partner: { select: { id: true, name: true, autoHideStale: true, staleAfterHours: true } },
        },
      });
      return apiSuccess({
        archived: true,
        offer: serializeLeasingOffer(offer, { includeInternal: true }),
      });
    }

    await prisma.leasingOffer.delete({ where: { id } });
    return apiSuccess({ ok: true, deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
