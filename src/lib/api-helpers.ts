import { NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { TireOpError } from "@/lib/tire-errors";
import { CarrierInvoiceError } from "@/lib/carrier-invoices";
import { SettlementError } from "@/lib/settlements";
import { DomainError } from "@/lib/domain-error";

export function apiError(message: string, status = 400, extra?: Record<string, unknown>) {
  return NextResponse.json({ error: message, errorId: randomUUID(), ...extra }, { status });
}

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof DomainError) {
    return apiError(error.message, error.httpStatus, { code: error.code });
  }
  if (error instanceof TireOpError) {
    return apiError(error.message, error.httpStatus, { code: error.code, occupant: error.occupant });
  }
  if (error instanceof CarrierInvoiceError) {
    return apiError(error.message, error.httpStatus);
  }
  if (error instanceof SettlementError) {
    return apiError(error.message, error.httpStatus);
  }
  if (error instanceof Error) {
    if (error.message === "UNAUTHORIZED") return apiError("Не авторизован", 401);
    if (error.message === "FORBIDDEN") return apiError("Доступ запрещён", 403);
    const code = "code" in error ? String((error as { code?: string }).code) : "";
    if (code === "P2002") return apiError("Документ с таким номером уже существует. Повторите формирование.");
    if (code.startsWith("P") && /^\d+$/.test(code.slice(1))) {
      console.error("[database]", code, error);
      return apiError("Внутренняя ошибка сервера", 500);
    }
    return apiError(error.message, 400);
  }
  return apiError("Внутренняя ошибка сервера", 500);
}
