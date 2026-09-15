import { NextRequest } from "next/server";
import { LimitChangeRequestType, UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { createLimitChangeRequest } from "@/lib/credit-limit-service";

const TYPES = new Set<LimitChangeRequestType>(["permanent", "temporary", "deferment", "one_off"]);

function asType(value: unknown): LimitChangeRequestType {
  const type = String(value || "") as LimitChangeRequestType;
  if (!TYPES.has(type)) throw new Error("Неизвестный тип запроса");
  return type;
}

function parseOrderIds(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value !== "string" || !value.trim()) return [];
  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String).filter(Boolean);
  } catch {
    /* comma-separated */
  }
  return value.split(/[\s,]+/).map((s) => s.trim()).filter(Boolean);
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin", "shipper"] as UserRole[]);
    const contentType = request.headers.get("content-type") || "";

    let companyId = session.companyId;
    let type: LimitChangeRequestType;
    let increaseAmount: number | null = null;
    let requestedDefermentDays: number | null = null;
    let validUntil: Date | null = null;
    let orderIds: string[] = [];
    let requesterNote: string | null = null;
    let letter: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      if (session.role === "admin" && form.get("companyId")) {
        companyId = String(form.get("companyId"));
      }
      type = asType(form.get("type"));
      const amountRaw = form.get("increaseAmount");
      increaseAmount = amountRaw ? Number(amountRaw) : null;
      const daysRaw = form.get("requestedDefermentDays");
      requestedDefermentDays = daysRaw === null || daysRaw === "" ? null : Number(daysRaw);
      const untilRaw = form.get("validUntil");
      validUntil = untilRaw ? new Date(String(untilRaw)) : null;
      orderIds = parseOrderIds(form.get("orderIds"));
      requesterNote = form.get("requesterNote") ? String(form.get("requesterNote")) : null;
      const file = form.get("letter");
      letter = file instanceof File && file.size > 0 ? file : null;
    } else {
      const body = await request.json();
      if (session.role === "admin" && body.companyId) companyId = String(body.companyId);
      type = asType(body.type);
      increaseAmount = body.increaseAmount == null || body.increaseAmount === "" ? null : Number(body.increaseAmount);
      requestedDefermentDays =
        body.requestedDefermentDays == null || body.requestedDefermentDays === ""
          ? null
          : Number(body.requestedDefermentDays);
      validUntil = body.validUntil ? new Date(body.validUntil) : null;
      orderIds = parseOrderIds(body.orderIds);
      requesterNote = body.requesterNote ? String(body.requesterNote) : null;
    }

    if (!companyId) return apiError("Компания не указана", 400);

    const created = await createLimitChangeRequest({
      session,
      companyId,
      type,
      increaseAmount,
      requestedDefermentDays,
      validUntil,
      orderIds,
      requesterNote,
      letter,
    });
    return apiSuccess({ id: created.id, status: created.status }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
