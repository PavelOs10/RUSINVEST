import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { assertCanManageShipperAccess } from "@/lib/shipper-access";
import {
  assertWebhookUrl,
  parseWebhookEvents,
  publicWebhookRow,
  rotateCompanyWebhook,
} from "@/lib/shipper-webhooks";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["shipper"]);
    assertCanManageShipperAccess(session);
    const { id } = await params;
    const rotated = await rotateCompanyWebhook(id, session.companyId);
    return apiSuccess(rotated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["shipper"]);
    assertCanManageShipperAccess(session);
    const { id } = await params;
    const existing = await prisma.companyWebhook.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!existing) return apiError("Вебхук не найден", 404);
    const body = await request.json();
    const data: Record<string, unknown> = {};
    if (body.name !== undefined) data.name = String(body.name || "").trim() || existing.name;
    if (body.url !== undefined) data.url = assertWebhookUrl(String(body.url || "").trim());
    if (body.events !== undefined) {
      const events = parseWebhookEvents(body.events);
      if (!events.length) return apiError("Выберите хотя бы одно событие", 400);
      data.events = events;
    }
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    const updated = await prisma.companyWebhook.update({
      where: { id },
      data,
    });
    return apiSuccess(publicWebhookRow(updated));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["shipper"]);
    assertCanManageShipperAccess(session);
    const { id } = await params;
    const existing = await prisma.companyWebhook.findFirst({
      where: { id, companyId: session.companyId },
    });
    if (!existing) return apiError("Вебхук не найден", 404);
    await prisma.companyWebhook.update({
      where: { id },
      data: { revokedAt: new Date(), isActive: false },
    });
    return apiSuccess({ revoked: true });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET() {
  return apiError("Секрет вебхука повторно не выдаётся. Выполните ротацию.", 405);
}
