import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { buildRiskHint, scoreCompanyByInn, type CompanyScoringLevel } from "@/lib/company-scoring";
import { isValidInn, normalizeInn } from "@/lib/kontur-focus";

const MANUAL_LEVELS: CompanyScoringLevel[] = ["green", "yellow", "red"];

/**
 * Обновляет надёжность компании (светофор) через Контур.Фокус.
 * Если Контур недоступен — принимает ручной уровень от администратора (`?manual=green|yellow|red`
 * или body `{ manualLevel }`).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession(["admin"]);

    const { id } = await params;
    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) return apiError("Компания не найдена", 404);

    const inn = company.inn ? normalizeInn(company.inn) : "";
    if (!isValidInn(inn)) {
      return apiError("У компании не указан корректный ИНН — проверка надёжности невозможна", 400);
    }

    let body: { manualLevel?: string } = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }

    const manualFromQuery = new URL(request.url).searchParams.get("manual");
    const manualRaw = body.manualLevel || manualFromQuery;
    const manualLevel =
      manualRaw && MANUAL_LEVELS.includes(manualRaw as CompanyScoringLevel)
        ? (manualRaw as CompanyScoringLevel)
        : null;

    try {
      const scoring = await scoreCompanyByInn(inn);
      if (!scoring) {
        if (manualLevel) {
          const riskHint = `Установлено администратором вручную (${manualLevel})`;
          const updated = await prisma.company.update({
            where: { id },
            data: { riskLevel: manualLevel, riskHint },
          });
          return apiSuccess({
            riskLevel: updated.riskLevel,
            riskHint: updated.riskHint,
            source: "manual",
          });
        }
        return apiError(
          "Контур.Фокус не вернул данные по компании. Можно задать уровень вручную.",
          502
        );
      }

      const riskHint = buildRiskHint(scoring);
      const updated = await prisma.company.update({
        where: { id },
        data: { riskLevel: scoring.level, riskHint },
      });

      return apiSuccess({
        riskLevel: updated.riskLevel,
        riskHint: updated.riskHint,
        scoring,
        source: "kontur",
      });
    } catch (error) {
      if (manualLevel) {
        const riskHint = `Установлено администратором вручную (${manualLevel}). Контур недоступен.`;
        const updated = await prisma.company.update({
          where: { id },
          data: { riskLevel: manualLevel, riskHint },
        });
        return apiSuccess({
          riskLevel: updated.riskLevel,
          riskHint: updated.riskHint,
          source: "manual",
        });
      }

      const message =
        error instanceof Error
          ? error.message
          : "Не удалось получить данные Контур.Фокус";
      return apiError(
        `${message} Можно задать уровень надёжности вручную.`,
        502
      );
    }
  } catch (error) {
    return handleApiError(error);
  }
}
