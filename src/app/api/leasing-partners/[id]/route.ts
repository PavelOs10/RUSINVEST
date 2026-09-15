import { NextRequest } from "next/server";
import { type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { hashLeasingPartnerKey } from "@/lib/leasing-service";
import { randomBytes } from "crypto";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const rotateKey = body.rotateApiKey === true;
    const apiKey = rotateKey ? `lk_${randomBytes(24).toString("hex")}` : null;
    const partner = await prisma.leasingPartner.update({
      where: { id },
      data: {
        name: typeof body.name === "string" ? body.name.trim() : undefined,
        autoPublish: typeof body.autoPublish === "boolean" ? body.autoPublish : undefined,
        staleAfterHours: body.staleAfterHours != null ? Number(body.staleAfterHours) : undefined,
        autoHideStale: typeof body.autoHideStale === "boolean" ? body.autoHideStale : undefined,
        isActive: typeof body.isActive === "boolean" ? body.isActive : undefined,
        ...(apiKey ? { apiKeyHash: hashLeasingPartnerKey(apiKey) } : {}),
      },
    });
    return apiSuccess({ partner: { ...partner, apiKey } });
  } catch (error) {
    return handleApiError(error);
  }
}
