import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";

export async function GET(request: NextRequest) {
  try {
    const email = String(new URL(request.url).searchParams.get("email") || "")
      .toLowerCase()
      .trim();
    if (!email) return apiError("Укажите email", 400);
    const formatOk = /^\S+@\S+\.\S+$/.test(email);
    if (!formatOk) {
      return apiSuccess({ available: false, formatOk: false, message: "Некорректный формат email" });
    }
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existing) {
      return apiSuccess({ available: false, formatOk: true, message: "Этот email уже занят" });
    }
    return apiSuccess({ available: true, formatOk: true, message: "Email свободен" });
  } catch (error) {
    return handleApiError(error);
  }
}
