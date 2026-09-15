import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { getSession, requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  CALLBACK_MAX_FILES,
  callbackRequestInclude,
  collectFilesFromFormData,
  storeCallbackFiles,
} from "@/lib/callback-support";

async function parseCreateBody(request: NextRequest) {
  const contentType = request.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    return {
      topic: String(formData.get("topic") || "").trim() || null,
      name: String(formData.get("name") || "").trim(),
      phone: String(formData.get("phone") || "").trim(),
      category: String(formData.get("category") || "").trim() || null,
      relatedEntityType: String(formData.get("relatedEntityType") || "").trim() || null,
      relatedEntityId: String(formData.get("relatedEntityId") || "").trim() || null,
      files: collectFilesFromFormData(formData),
    };
  }

  const body = (await request.json().catch(() => ({}))) as {
    topic?: string;
    name?: string;
    phone?: string;
    category?: string;
    relatedEntityType?: string;
    relatedEntityId?: string;
  };
  return {
    topic: body.topic?.trim() || null,
    name: body.name?.trim() || "",
    phone: body.phone?.trim() || "",
    category: body.category?.trim() || null,
    relatedEntityType: body.relatedEntityType?.trim() || null,
    relatedEntityId: body.relatedEntityId?.trim() || null,
    files: [] as File[],
  };
}

/**
 * Создание заявки на обратный звонок / обращение в техподдержку.
 * Поддерживает JSON и multipart (с файлами).
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    const { topic, name, phone, files, category, relatedEntityType, relatedEntityId } = await parseCreateBody(request);

    if (!name) return apiError("Укажите имя");
    if (!phone) return apiError("Укажите телефон");
    if (files.length > CALLBACK_MAX_FILES) {
      return apiError(`Можно прикрепить не более ${CALLBACK_MAX_FILES} файлов`);
    }

    const created = await prisma.callbackRequest.create({
      data: {
        topic,
        name,
        phone,
        userId: session?.id ?? null,
        companyId: session?.companyId ?? null,
        category,
        relatedEntityType,
        relatedEntityId,
      },
    });

    if (topic) {
      await prisma.callbackMessage.create({
        data: {
          requestId: created.id,
          authorUserId: session?.id ?? null,
          authorRole: "user",
          authorName: name,
          body: topic,
        },
      });
    }

    if (files.length) {
      await storeCallbackFiles(files, {
        requestId: created.id,
        messageId: null,
        uploadedByUserId: session?.id ?? null,
      });
    }

    try {
      const companyLabel = session?.companyName ? ` · ${session.companyName}` : "";
      const filesLabel = files.length ? ` · файлов: ${files.length}` : "";
      await prisma.notification.create({
        data: {
          role: "admin",
          type: "callback_request",
          title: "Заявка на обратный звонок",
          body: `${name}, ${phone}${companyLabel}${topic ? ` — ${topic}` : ""}${filesLabel}`,
          link: `/admin/support?id=${created.id}`,
        },
      });
    } catch (error) {
      console.error("[callback-requests] не удалось создать уведомление админу:", error);
    }

    const full = await prisma.callbackRequest.findUnique({
      where: { id: created.id },
      include: callbackRequestInclude,
    });

    if (relatedEntityType && relatedEntityId) {
      const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
      await recordAutomation({
        kind: AUTOMATION_KINDS.support_to_object,
        sourceType: "callback_request",
        sourceId: created.id,
        targetType: relatedEntityType,
        targetId: relatedEntityId,
        summary: `Обращение связано с ${relatedEntityType}`,
        meta: { category },
      });
    }

    return apiSuccess(full, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Список заявок: admin/dispatcher — все; ?mine=1 — свои для перевозчика/заказчика.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const mine = searchParams.get("mine") === "1";
    const status = searchParams.get("status") || undefined;

    if (mine) {
      const session = await requireSession([
        "carrier_owner",
        "shipper",
        "admin",
        "dispatcher",
      ] as import("@prisma/client").UserRole[]);

      const requests = await prisma.callbackRequest.findMany({
        where: {
          ...(status ? { status } : {}),
          OR: [{ userId: session.id }, { companyId: session.companyId }],
        },
        include: {
          company: { select: { id: true, companyName: true } },
          _count: { select: { messages: true, attachments: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 100,
      });

      return apiSuccess({ requests });
    }

    await requireSession(["admin", "dispatcher"] as import("@prisma/client").UserRole[]);

    const requests = await prisma.callbackRequest.findMany({
      where: status ? { status } : undefined,
      include: {
        company: { select: { id: true, companyName: true } },
        user: { select: { id: true, fullName: true, email: true } },
        _count: { select: { messages: true, attachments: true } },
      },
      orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
      take: 200,
    });

    return apiSuccess({ requests });
  } catch (error) {
    return handleApiError(error);
  }
}
