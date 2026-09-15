import { NextRequest } from "next/server";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { isValidInn, lookupCompanyByInn, normalizeInn } from "@/lib/dadata";
import prisma from "@/lib/prisma";

/**
 * Публичный (без авторизации) поиск компании по ИНН для формы самостоятельной
 * регистрации — реквизиты подтягиваются из DaData ещё до создания учётной записи.
 */
export async function GET(request: NextRequest) {
  try {
    const inn = normalizeInn(new URL(request.url).searchParams.get("inn") || "");
    if (!isValidInn(inn)) {
      return apiError("Укажите корректный ИНН (10 или 12 цифр)", 400);
    }

    const occupied = await prisma.company.findFirst({
      where: { inn },
      select: { companyName: true, companyType: true, status: true },
    });

    if (occupied) {
      return apiSuccess({
        inn,
        companyName: occupied.companyName || "",
        occupied: true,
        joinAllowed: occupied.status === "active",
        companyType: occupied.companyType,
        occupiedMessage:
          occupied.status === "active"
            ? "Компания уже зарегистрирована. Можно отправить запрос администратору на доступ."
            : "Компания уже зарегистрирована, но сейчас недоступна. Обратитесь в поддержку.",
      });
    }

    let company = null;
    try {
      company = await lookupCompanyByInn(inn);
    } catch {
      company = null;
    }

    if (!company) {
      return apiError("Компания с таким ИНН не найдена", 404);
    }

    return apiSuccess({
      ...company,
      occupied: false,
      occupiedMessage: null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
