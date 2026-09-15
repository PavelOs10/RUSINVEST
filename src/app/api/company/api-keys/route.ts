import { createHash, randomBytes } from "crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { API_SCOPE_OPTIONS, SHIPPER_API_SCOPES } from "@/lib/integrations-catalog";
import { assertCanManageShipperAccess } from "@/lib/shipper-access";

const ALLOWED = ["carrier_owner", "shipper"] as const;
const SCOPE_SET = new Set(API_SCOPE_OPTIONS.map((s) => s.value));

function hashKey(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export async function GET() {
  try {
    const session = await requireSession([...ALLOWED]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const keys = await prisma.companyApiKey.findMany({
      where: { companyId: session.companyId },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        scopes: true,
        lastUsedAt: true,
        revokedAt: true,
        createdAt: true,
      },
    });
    return apiSuccess({ items: keys, scopes: API_SCOPE_OPTIONS });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...ALLOWED]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const body = await request.json();
    const name = String(body.name || "").trim() || "Ключ API";
    const allowedScopes = session.role === "shipper" ? new Set(SHIPPER_API_SCOPES) : SCOPE_SET;
    const scopes = Array.isArray(body.scopes)
      ? body.scopes.map((s: unknown) => String(s)).filter((s: string) => allowedScopes.has(s as never))
      : [];
    if (!scopes.length) return apiError("Выберите хотя бы одно разрешение", 400);

    const raw = `ri_${randomBytes(24).toString("hex")}`;
    const created = await prisma.companyApiKey.create({
      data: {
        companyId: session.companyId,
        name,
        keyPrefix: raw.slice(0, 10),
        keyHash: hashKey(raw),
        scopes,
        createdById: session.id,
      },
      select: { id: true, name: true, keyPrefix: true, scopes: true, createdAt: true },
    });

    return apiSuccess({ ...created, secret: raw }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
