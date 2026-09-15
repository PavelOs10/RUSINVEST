import { fetchFocusMethod, normalizeInn } from "@/lib/kontur-focus";

async function safeFocusMethod(method: string, inn: string) {
  try {
    return await fetchFocusMethod(method, inn);
  } catch {
    return null;
  }
}

export type CompanyScoringLevel = "green" | "yellow" | "red";

export type CompanyScoring = {
  level: CompanyScoringLevel;
  title: string;
  summary: string;
  warnings: string[];
  blocks: string[];
};

type FocusMarker = { data?: unknown; isActual?: boolean };

function markerValue<T>(field?: FocusMarker): T | undefined {
  if (!field || field.isActual === false) return undefined;
  return field.data as T | undefined;
}

function includesAny(text: string, words: string[]) {
  const lower = text.toLowerCase();
  return words.some((word) => lower.includes(word));
}

function yearsSince(date?: string) {
  if (!date) return 0;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return 0;
  return (Date.now() - parsed.getTime()) / (365.25 * 24 * 60 * 60 * 1000);
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 0,
  }).format(value);
}

export async function scoreCompanyByInn(innInput: string): Promise<CompanyScoring | null> {
  const inn = normalizeInn(innInput);

  const [req, legalAnalytics, fsspAnalytics, bankruptcyAnalytics, courtAnalytics, companyBankruptcy, briefReport] =
    await Promise.all([
      safeFocusMethod("req", inn),
      safeFocusMethod("legalAnalytics", inn),
      safeFocusMethod("fsspAnalytics", inn),
      safeFocusMethod("bankruptcyAnalytics", inn),
      safeFocusMethod("courtAnalytics", inn),
      safeFocusMethod("companyBankruptcy", inn),
      safeFocusMethod("briefReport", inn),
    ]);

  if (!req) return null;

  const entity = (req.UL || req.IP) as Record<string, unknown> | undefined;
  const statusText = String((entity?.status as { statusString?: string } | undefined)?.statusString || "");
  const registrationDate = String(
    (entity?.legalName as { date?: string } | undefined)?.date ||
      (entity as { registrationDate?: string } | undefined)?.registrationDate ||
      ""
  );
  const companyAgeYears = yearsSince(registrationDate);

  const legal = (legalAnalytics?.legalAnalyticsData || {}) as Record<string, FocusMarker>;
  const fssp = (fsspAnalytics?.fsspAnalyticsData || {}) as Record<string, FocusMarker>;
  const bankruptcy = (bankruptcyAnalytics?.bankruptcyAnalyticsData || {}) as Record<string, FocusMarker>;
  const court = (courtAnalytics?.courtAnalyticsData || {}) as Record<string, FocusMarker>;
  const brief = (briefReport?.briefReport || entity?.briefReport || {}) as {
    summary?: { greenStatements?: boolean; yellowStatements?: boolean };
  };

  const fsspSum = Number(markerValue<number>(fssp.sum) || 0);
  const fsspCount = Number(markerValue<number>(fssp.count) || 0);
  const hasTaxDebt = markerValue<boolean>(legal.fnsHasTaxDebt) === true;
  const liquidationDocs = markerValue<boolean>(legal.documentsForLiquidation) === true;
  const defendantCount = Number(markerValue<number>(court.defendantAllCount) || markerValue<number>(court.defendantAllCount12Month) || 0);
  const defendantSum = Number(markerValue<number>(court.defendantAllSum) || markerValue<number>(court.defendantAllSum12Month) || 0);
  const bankruptcyStages = Array.isArray(companyBankruptcy?.stages) ? companyBankruptcy.stages : [];
  const bankruptcyMessages = Array.isArray(companyBankruptcy?.messages) ? companyBankruptcy.messages : [];
  const bankruptcyIntention = markerValue<boolean>(bankruptcy.intentionMonth) === true;
  const bankruptcySignEnd = markerValue<boolean>(bankruptcy.signEnd) === true;
  const bankruptcyStage = String(markerValue<string>(bankruptcy.currentStage) || "");

  const warnings: string[] = [];
  const blocks: string[] = [];

  const inactiveStatus =
    statusText &&
    !includesAny(statusText, ["действ"]) &&
    includesAny(statusText, ["ликвид", "прекращ", "банкрот", "реорган"]);

  if (inactiveStatus) {
    blocks.push(`Статус компании: ${statusText}`);
  }
  if (liquidationDocs) {
    blocks.push("Есть признаки процедуры ликвидации");
  }
  if (bankruptcyStages.length > 0 || bankruptcyMessages.length > 0 || bankruptcyIntention || bankruptcySignEnd) {
    blocks.push("Идут или зафиксированы процедуры банкротства");
  }
  if (bankruptcyStage) {
    blocks.push(`Стадия банкротства: ${bankruptcyStage}`);
  }
  if (fsspSum > 1_000_000) {
    blocks.push(`Исполнительные производства на сумму ${formatMoney(fsspSum)}`);
  }

  if (blocks.length === 0) {
    if (hasTaxDebt) {
      warnings.push("Есть налоговая задолженность по данным ФНС");
    }
    if (defendantCount > 0) {
      warnings.push(
        defendantSum > 0
          ? `Компания ответчик в ${defendantCount} судебных делах на сумму ${formatMoney(defendantSum)}`
          : `Компания ответчик в ${defendantCount} судебных делах`
      );
    }
    if (fsspSum > 100_000) {
      warnings.push(`Исполнительные производства на сумму ${formatMoney(fsspSum)}`);
    } else if (fsspCount > 0 && fsspSum > 0) {
      warnings.push(`Есть исполнительные производства (${fsspCount} шт.)`);
    }
    if (brief.summary?.yellowStatements) {
      warnings.push("Контур.Фокус отмечает жёлтые маркеры по компании");
    }
    if (companyAgeYears < 1 && (hasTaxDebt || defendantCount > 0)) {
      warnings.push("Компания работает менее 1 года — повышенный риск");
    }
  }

  let level: CompanyScoringLevel = "green";
  let title = "Можно работать";
  let summary = "Критичных рисков не выявлено";

  if (blocks.length > 0) {
    level = "red";
    title = "Стоп";
    summary = "Создание заявок с этим контрагентом не рекомендуется";
  } else if (warnings.length > 0) {
    level = "yellow";
    title = "Требует внимания";
    summary =
      warnings.length === 1
        ? warnings[0]
        : "Есть риски — рекомендуется работать с предоплатой или дополнительной проверкой";
  } else if (brief.summary?.greenStatements) {
    summary = "По данным Контур.Фокус компания выглядит благонадёжной";
  }

  if (statusText && includesAny(statusText, ["действ"])) {
    // keep as-is
  } else if (statusText && level === "green") {
    warnings.push(`Статус: ${statusText}`);
    level = "yellow";
    title = "Требует внимания";
    summary = "Статус компании требует ручной проверки";
  }

  return { level, title, summary, warnings, blocks };
}

export function buildRiskHint(scoring: CompanyScoring): string {
  const details = scoring.level === "red" ? scoring.blocks : scoring.warnings;
  return [scoring.title, scoring.summary, ...details].filter(Boolean).join(". ");
}

export const RISK_LEVEL_HINTS: Record<CompanyScoringLevel, string> = {
  green: "Можно работать: критичных рисков не выявлено",
  yellow: "Требует внимания: есть риски, рекомендуется предоплата или дополнительная проверка",
  red: "Стоп: создание заявок с этим контрагентом не рекомендуется",
};
