import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { isValidInn, lookupCompanyByInn, normalizeInn, suggestCompanies } from "@/lib/dadata";
import { scoreCompanyByInn } from "@/lib/company-scoring";

export async function GET(request: NextRequest) {
  try {
    await requireSession(["admin", "dispatcher", "carrier_owner", "shipper"] as import("@prisma/client").UserRole[]);

    const params = new URL(request.url).searchParams;
    const inn = normalizeInn(params.get("inn") || "");
    const q = (params.get("q") || "").trim();

    if (isValidInn(inn)) {
      const company = await lookupCompanyByInn(inn);
      const scoring = await scoreCompanyByInn(inn).catch(() => null);
      if (!company) {
        return apiError("Компания с таким ИНН не найдена", 404);
      }
      return apiSuccess({ ...company, scoring });
    }

    if (q.length >= 2) {
      const suggestions = await suggestCompanies(q, 8);
      if (!suggestions.length) return apiError("Организация не найдена", 404);
      if (suggestions.length === 1) {
        const scoring = await scoreCompanyByInn(suggestions[0].inn).catch(() => null);
        return apiSuccess({ ...suggestions[0], scoring, suggestions });
      }
      return apiSuccess({ suggestions });
    }

    return apiError("Укажите ИНН или название организации", 400);
  } catch (error) {
    return handleApiError(error);
  }
}
