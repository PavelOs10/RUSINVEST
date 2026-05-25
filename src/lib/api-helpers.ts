import { NextResponse } from "next/server";

export function apiError(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function apiSuccess<T>(data: T, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleApiError(error: unknown) {
  if (error instanceof Error) {
    if (error.message === "UNAUTHORIZED") return apiError("Не авторизован", 401);
    if (error.message === "FORBIDDEN") return apiError("Доступ запрещён", 403);
    return apiError(error.message, 400);
  }
  return apiError("Внутренняя ошибка сервера", 500);
}
