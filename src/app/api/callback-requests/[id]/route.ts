import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession, type SessionUser } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  CALLBACK_MAX_FILES,
  callbackRequestInclude,
  collectFilesFromFormData,
  storeCallbackFiles,
} from "@/lib/callback-support";

function canAccessRequest(session: SessionUser, request: { userId: string | null; companyId: string | null }) {
  if (session.role === "admin" || session.role === "dispatcher") return true;
  if (request.userId && request.userId === session.id) return true;
  if (request.companyId && request.companyId === session.companyId) return true;
  return false;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession([
      "admin",
      "dispatcher",
      "carrier_owner",
      "shipper",
    ] as import("@prisma/client").UserRole[]);
    const { id } = await params;

    const item = await prisma.callbackRequest.findUnique({
      where: { id },
      include: callbackRequestInclude,
    });
    if (!item) return apiError("Заявка не найдена", 404);
    if (!canAccessRequest(session, item)) return apiError("Нет доступа", 403);

    const isStaff = session.role === "admin" || session.role === "dispatcher";
    if (!isStaff && Array.isArray(item.messages)) {
      item.messages = item.messages.filter((m) => m.authorRole !== "internal");
    }

    return apiSuccess(item);
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Обновление статуса заявки (admin/dispatcher).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as {
      status?: string;
      priority?: string;
      category?: string;
      assignedToUserId?: string | null;
      closeResult?: string;
    };

    const existing = await prisma.callbackRequest.findUnique({ where: { id } });
    if (!existing) return apiError("Заявка не найдена", 404);

    const data: Record<string, unknown> = {};
    if (body.status) {
      if (!["new", "in_progress", "done"].includes(body.status)) {
        return apiError("Укажите статус: new, in_progress или done", 400);
      }
      data.status = body.status;
      if (body.status === "done") {
        const result = body.closeResult?.trim() || existing.closeResult;
        if (!result) return apiError("Для закрытия укажите результат", 400);
        data.closeResult = result;
        data.closedAt = new Date();
      }
    }
    if (body.priority && ["low", "normal", "high", "urgent"].includes(body.priority)) {
      data.priority = body.priority;
    }
    if (body.category !== undefined) data.category = body.category?.trim() || null;
    if (body.assignedToUserId !== undefined) data.assignedToUserId = body.assignedToUserId || null;

    if (Object.keys(data).length === 0) {
      return apiError("Нет изменений", 400);
    }

    const updated = await prisma.callbackRequest.update({
      where: { id },
      data,
      include: callbackRequestInclude,
    });

    if (existing.userId && data.status === "done") {
      try {
        const targetUser = await prisma.user.findUnique({
          where: { id: existing.userId },
          select: { role: true },
        });
        const supportPath =
          targetUser?.role === "shipper" ? "/shipper/help/support" : "/carrier/help/support";
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: "callback_closed",
            title: "Обращение закрыто",
            body: existing.topic
              ? `Администратор закрыл обращение «${existing.topic}»`
              : "Администратор закрыл ваше обращение в техподдержку",
            link: `${supportPath}?id=${id}`,
          },
        });
      } catch {
        /* non-critical */
      }
    }

    return apiSuccess(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Ответ в переписке (admin / владелец заявки) + опциональные файлы (multipart).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession([
      "admin",
      "dispatcher",
      "carrier_owner",
      "shipper",
    ] as import("@prisma/client").UserRole[]);
    const { id } = await params;

    const existing = await prisma.callbackRequest.findUnique({ where: { id } });
    if (!existing) return apiError("Заявка не найдена", 404);
    if (!canAccessRequest(session, existing)) return apiError("Нет доступа", 403);

    const isStaff = session.role === "admin" || session.role === "dispatcher";
    const contentType = request.headers.get("content-type") || "";
    let bodyText = "";
    let files: File[] = [];
    let replyToMessageId: string | null = null;
    let internal = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      bodyText = String(formData.get("body") || "").trim();
      files = collectFilesFromFormData(formData);
      const replyRaw = String(formData.get("replyToMessageId") || "").trim();
      replyToMessageId = replyRaw || null;
      internal = isStaff && (formData.get("internal") === "true" || formData.get("internal") === "1");
    } else {
      const json = (await request.json().catch(() => ({}))) as {
        body?: string;
        replyToMessageId?: string;
        internal?: boolean;
      };
      bodyText = json.body?.trim() || "";
      replyToMessageId = json.replyToMessageId?.trim() || null;
      internal = isStaff && json.internal === true;
    }

    if (!bodyText && files.length === 0) {
      return apiError("Введите текст ответа или прикрепите файл");
    }
    if (files.length > CALLBACK_MAX_FILES) {
      return apiError(`Можно прикрепить не более ${CALLBACK_MAX_FILES} файлов`);
    }

    if (replyToMessageId) {
      const replied = await prisma.callbackMessage.findFirst({
        where: { id: replyToMessageId, requestId: id },
        select: { id: true },
      });
      if (!replied) return apiError("Сообщение для ответа не найдено", 400);
    }

    const authorRole = internal ? "internal" : isStaff ? "admin" : "user";

    const message = await prisma.callbackMessage.create({
      data: {
        requestId: id,
        authorUserId: session.id,
        authorRole,
        authorName: session.fullName,
        body: bodyText || (files.length ? `Прикреплено файлов: ${files.length}` : ""),
        replyToMessageId,
      },
    });

    if (files.length) {
      await storeCallbackFiles(files, {
        requestId: id,
        messageId: message.id,
        uploadedByUserId: session.id,
      });
    }

    const nextStatus =
      isStaff && existing.status === "new"
        ? "in_progress"
        : !isStaff && existing.status === "done"
          ? "in_progress"
          : existing.status;

    await prisma.callbackRequest.update({
      where: { id },
      data: { status: nextStatus },
    });

    if (isStaff && existing.userId) {
      try {
        const targetUser = await prisma.user.findUnique({
          where: { id: existing.userId },
          select: { role: true },
        });
        const supportPath =
          targetUser?.role === "shipper" ? "/shipper/help/support" : "/carrier/help/support";
        await prisma.notification.create({
          data: {
            userId: existing.userId,
            type: "callback_reply",
            title: "Ответ по обращению",
            body: bodyText
              ? bodyText.slice(0, 160)
              : "Администратор ответил на ваше обращение и прикрепил файлы",
            link: `${supportPath}?id=${id}`,
          },
        });
      } catch {
        /* non-critical */
      }
    }

    if (!isStaff) {
      try {
        await prisma.notification.create({
          data: {
            role: "admin",
            type: "callback_reply",
            title: "Новый ответ в обращении",
            body: `${session.fullName}: ${bodyText ? bodyText.slice(0, 140) : "прикрепил файл(ы)"}`,
            link: `/admin/support?id=${id}`,
          },
        });
      } catch {
        /* non-critical */
      }
    }

    const full = await prisma.callbackRequest.findUnique({
      where: { id },
      include: callbackRequestInclude,
    });

    return apiSuccess(full, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
