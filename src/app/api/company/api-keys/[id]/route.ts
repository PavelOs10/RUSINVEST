import { createHash, randomBytes } from "crypto";
import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { assertCanManageShipperAccess } from "@/lib/shipper-access";

function hashKey(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "shipper"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const { id } = await params;
    const key = await prisma.companyApiKey.findFirst({
      where: { id, companyId: session.companyId, revokedAt: null },
    });
    if (!key) return apiError("Ключ не найден или уже отозван", 404);
    const raw = `ri_${randomBytes(24).toString("hex")}`;
    const rotated = await prisma.companyApiKey.update({
      where: { id },
      data: {
        keyPrefix: raw.slice(0, 10),
        keyHash: hashKey(raw),
        lastUsedAt: null,
      },
      select: { id: true, name: true, keyPrefix: true, scopes: true, createdAt: true },
    });
    return apiSuccess({ ...rotated, secret: raw, rotated: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET() {
  return apiError("Секрет ключа повторно не выдаётся. Создайте новый или выполните ротацию.", 405);
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "shipper"]);
    if (session.role === "shipper") assertCanManageShipperAccess(session);
    const { id } = await params;
    const key = await prisma.companyApiKey.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!key) return apiError("Ключ не найден", 404);
    await prisma.companyApiKey.update({
      where: { id },
      data: { revokedAt: new Date() },
    });
    return apiSuccess({ revoked: true });
  } catch (error) {
    return handleApiError(error);
  }
}
