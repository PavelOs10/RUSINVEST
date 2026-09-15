export type ProfileCheck = { title: string; ok: boolean; action?: string };

export function parseJsonList(value: unknown): Array<Record<string, string>> {
  if (!Array.isArray(value)) return [];
  return value
    .filter((row) => row && typeof row === "object")
    .map((row) => {
      const rec = row as Record<string, unknown>;
      return Object.fromEntries(
        Object.entries(rec).map(([k, v]) => [k, v == null ? "" : String(v)])
      );
    });
}

export function shipperProfileCompleteness(company: {
  inn?: string | null;
  kpp?: string | null;
  bankBik?: string | null;
  settlementAccount?: string | null;
  edoOperator?: string | null;
  edoId?: string | null;
  signersJson?: unknown;
  sitesJson?: unknown;
  contactPerson?: string | null;
  phone?: string | null;
  standardRequirements?: string | null;
}) {
  const signers = parseJsonList(company.signersJson);
  const sites = parseJsonList(company.sitesJson);
  const checks: ProfileCheck[] = [
    {
      title: "Реквизиты компании",
      ok: Boolean(company.inn),
      action: "Укажите ИНН — заявки и счета заполнятся сами",
    },
    {
      title: "Банковские реквизиты",
      ok: Boolean(company.bankBik && company.settlementAccount),
      action: "Добавьте расчётный счёт и БИК для счетов и УПД",
    },
    {
      title: "ЭДО",
      ok: Boolean(company.edoOperator && company.edoId),
      action: "Укажите оператора и идентификатор ЭДО",
    },
    {
      title: "Подписанты",
      ok: signers.some((s) => s.name),
      action: "Добавьте подписанта для закрывающих документов",
    },
    {
      title: "Площадки / адреса",
      ok: sites.some((s) => s.address || s.name),
      action: "Сохраните типовые адреса погрузки и выгрузки",
    },
    {
      title: "Контакт логиста",
      ok: Boolean(company.contactPerson && company.phone),
      action: "Контакт подставится в новые заявки",
    },
  ];
  const filled = checks.filter((c) => c.ok).length;
  return {
    checks,
    filled,
    total: checks.length,
    percent: Math.round((filled / checks.length) * 100),
    signers,
    sites,
  };
}

export const COMPANY_PROFILE_AUDIT_FIELDS = [
  "companyName",
  "inn",
  "kpp",
  "ogrn",
  "bankBik",
  "settlementAccount",
  "correspondentAccount",
] as const;
