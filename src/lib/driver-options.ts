export const IDENTITY_DOCUMENT_TYPES = [
  { value: "passport_rf", label: "Паспорт РФ" },
  { value: "passport_foreign", label: "Загранпаспорт" },
  { value: "driver_license", label: "Водительское удостоверение" },
  { value: "medical_cert", label: "Медицинская справка / допуск" },
  { value: "skzi_card", label: "Карта СКЗИ / тахограф" },
  { value: "residence_permit", label: "Вид на жительство" },
  { value: "military_id", label: "Военный билет" },
  { value: "other", label: "Другой документ" },
] as const;

export type IdentityDocumentType = (typeof IDENTITY_DOCUMENT_TYPES)[number]["value"];

export function getIdentityDocumentLabel(type?: string | null) {
  return IDENTITY_DOCUMENT_TYPES.find((t) => t.value === type)?.label || type || "—";
}

export function buildDriverFullName(parts: {
  lastName?: string;
  firstName?: string;
  middleName?: string;
}) {
  return [parts.lastName, parts.firstName, parts.middleName]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(" ");
}

export function splitDriverFullName(fullName: string) {
  const parts = fullName.trim().split(/\s+/);
  return {
    lastName: parts[0] || "",
    firstName: parts[1] || "",
    middleName: parts.slice(2).join(" ") || "",
  };
}

export type DriverPhoneInput = { id?: string; phone: string; label?: string };
export type DriverIdentityDocInput = {
  id?: string;
  documentType: string;
  series?: string;
  number: string;
  divisionCode?: string;
  issueDate?: string;
  expiryDate?: string;
  issuedBy?: string;
  registrationAddress?: string;
  isPrimary?: boolean;
};

export type LicenseFormInput = {
  country: string;
  series: string;
  number: string;
  issueDate: string;
  expiryDate: string;
};

export const LICENSE_CATEGORY_OPTIONS = [
  "A", "A1", "B", "B1", "C", "C1", "D", "D1", "BE", "C1E", "CE", "D1E", "DE", "M", "Tm", "Tb",
] as const;

export type LicenseCategory = (typeof LICENSE_CATEGORY_OPTIONS)[number];

export const DRIVER_STATUS_OPTIONS = [
  { value: "active", label: "🟢 Свободен", description: "Может взять заказ" },
  { value: "on_trip", label: "🔵 В рейсе", description: "Не беспокоить" },
  { value: "maintenance", label: "Ремонт / ТО", description: "Машина в сервисе" },
  { value: "sick_leave", label: "Болеет / Отпуск", description: "Недоступен" },
] as const;

export const ASSIGNABLE_DRIVER_STATUSES = ["active"] as const;

export function getDriverStatusLabel(status?: string | null) {
  return DRIVER_STATUS_OPTIONS.find((s) => s.value === status)?.label || status || "—";
}

export function formatDriverRating(rating?: number | null) {
  if (rating == null) return "Новый";
  return `${rating.toFixed(1)}/5`;
}

export function maskDocumentNumber(series?: string | null, number?: string | null) {
  const raw = [series, number].filter(Boolean).join(" ").replace(/\s/g, "");
  if (raw.length < 6) return "****";
  const visible = raw.slice(0, 6);
  return `${visible.slice(0, 4)} ${visible.slice(4, 6)}****`;
}

export function maskPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6) return "+7 ***";
  return `+7 (${digits.slice(1, 4)}) ***-**-${digits.slice(-2)}`;
}

const LICENSE_WARNING_DAYS = 45;

export function getDriverLicense(
  docs?: Array<{ documentType?: string; series?: string | null; number?: string; issueDate?: string | Date | null; expiryDate?: string | Date | null; issuedBy?: string | null }> | null
) {
  return docs?.find((d) => d.documentType === "driver_license") || null;
}

export function getLicenseExpiryStatus(
  docs?: Array<{ documentType?: string; expiryDate?: string | Date | null }> | null
): "ok" | "soon" | "expired" | null {
  const license = getDriverLicense(docs);
  if (!license?.expiryDate) return null;
  const exp = new Date(license.expiryDate).getTime();
  if (Number.isNaN(exp)) return null;
  const now = Date.now();
  const warnMs = LICENSE_WARNING_DAYS * 24 * 60 * 60 * 1000;
  if (exp < now) return "expired";
  if (exp - now <= warnMs) return "soon";
  return "ok";
}

export function getDriverDocExpiryWarning(docs: Array<{ expiryDate?: string | Date | null; documentType?: string }>) {
  return getLicenseExpiryStatus(docs);
}

export function formatLicenseExpiry(expiryDate?: string | Date | null) {
  if (!expiryDate) return "—";
  const d = new Date(expiryDate);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("ru-RU");
}

export function isDriverAssignable(
  driver: { status?: string | null; identityDocuments?: Array<{ documentType?: string; expiryDate?: string | Date | null }> }
) {
  if (!ASSIGNABLE_DRIVER_STATUSES.includes((driver.status || "") as "active")) return false;
  return getLicenseExpiryStatus(driver.identityDocuments) !== "expired";
}

export const emptyIdentityDocument = (isPrimary = false): DriverIdentityDocInput => ({
  documentType: "passport_rf",
  series: "",
  number: "",
  divisionCode: "",
  issueDate: "",
  expiryDate: "",
  issuedBy: "",
  registrationAddress: "",
  isPrimary,
});

export const emptyLicenseForm = (): LicenseFormInput => ({
  country: "Россия",
  series: "",
  number: "",
  issueDate: "",
  expiryDate: "",
});

export function extractLicenseNumber(docs: DriverIdentityDocInput[]) {
  const license = docs.find((d) => d.documentType === "driver_license" && d.number.trim());
  if (!license) return null;
  return [license.series, license.number].filter(Boolean).join(" ").trim() || license.number;
}

export function licenseToDocument(license: LicenseFormInput): DriverIdentityDocInput | null {
  if (!license.number.trim()) return null;
  return {
    documentType: "driver_license",
    series: license.series,
    number: license.number,
    issueDate: license.issueDate,
    expiryDate: license.expiryDate,
    issuedBy: license.country,
    isPrimary: false,
  };
}

export function licenseFromDocuments(
  docs?: Array<{ documentType?: string; series?: string | null; number?: string; issueDate?: string | Date | null; expiryDate?: string | Date | null; issuedBy?: string | null }> | null
): LicenseFormInput {
  const license = getDriverLicense(docs);
  if (!license) return emptyLicenseForm();
  const toDate = (v?: string | Date | null) => {
    if (!v) return "";
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? "" : d.toISOString().split("T")[0];
  };
  return {
    country: license.issuedBy || "Россия",
    series: license.series || "",
    number: license.number || "",
    issueDate: toDate(license.issueDate),
    expiryDate: toDate(license.expiryDate),
  };
}

/** Дата в формате ДД.ММ.ГГГГ, не зависит от локали/таймзоны окружения. */
function formatDateRu(value?: string | Date | null): string {
  if (!value) return "";
  if (typeof value === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}.${mm}.${d.getFullYear()}`;
}

const dash = (value?: string | null) => (value?.trim() ? value.trim() : "—");

/**
 * Копируемый текст с данными водителя: ФИО → Паспорт → Права → ТС/Прицеп → Контакты.
 * Пустые поля выводятся как "—", пустые блоки полностью пропускаются.
 */
export function formatDriverClipboardText(params: {
  lastName: string;
  firstName: string;
  middleName?: string;
  birthDate?: string | null;
  inn?: string | null;
  snils?: string | null;
  citizenship?: string | null;
  phones: DriverPhoneInput[];
  identityDocuments: DriverIdentityDocInput[];
  license?: LicenseFormInput;
  licenseCategories?: string[];
  experienceYears?: number | string | null;
  truck?: { makeModel?: string | null; displayName?: string | null; truckNumber?: string } | null;
  trailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
}) {
  const fio = buildDriverFullName(params) || "—";
  const lines: string[] = [`ФИО: ${fio}`];
  if (params.birthDate) lines.push(`Дата рождения: ${formatDateRu(params.birthDate)}`);
  if (params.citizenship?.trim()) lines.push(`Гражданство: ${params.citizenship.trim()}`);
  if (params.inn?.trim()) lines.push(`ИНН: ${params.inn.trim()}`);
  if (params.snils?.trim()) lines.push(`СНИЛС: ${params.snils.trim()}`);

  const passport =
    params.identityDocuments.find((d) => d.isPrimary && d.documentType !== "driver_license" && d.number?.trim()) ||
    params.identityDocuments.find((d) => d.documentType !== "driver_license" && d.number?.trim());
  if (passport) {
    lines.push("", `Паспорт (${getIdentityDocumentLabel(passport.documentType)}):`);
    const seriesNumber = [passport.series?.trim(), passport.number?.trim()].filter(Boolean).join(" ");
    lines.push(`Серия и номер: ${dash(seriesNumber)}`);
    lines.push(`Дата выдачи: ${passport.issueDate ? formatDateRu(passport.issueDate) : "—"}`);
    lines.push(`Кем выдан: ${dash(passport.issuedBy)}`);
    if (passport.divisionCode?.trim()) lines.push(`Код подразделения: ${passport.divisionCode.trim()}`);
    lines.push(`Прописка: ${dash(passport.registrationAddress)}`);
  }

  if (params.license?.number?.trim()) {
    lines.push("", "Водительское удостоверение:");
    const seriesNumber = [params.license.series?.trim(), params.license.number?.trim()].filter(Boolean).join(" ");
    lines.push(`Серия и номер: ${dash(seriesNumber)}`);
    lines.push(`Дата выдачи: ${params.license.issueDate ? formatDateRu(params.license.issueDate) : "—"}`);
    lines.push(`Действует до: ${params.license.expiryDate ? formatDateRu(params.license.expiryDate) : "—"}`);
    if (params.licenseCategories?.length) lines.push(`Категории: ${params.licenseCategories.join(", ")}`);
    if (params.experienceYears) lines.push(`Стаж вождения: ${params.experienceYears} лет`);
  }

  const truckName = params.truck?.makeModel || params.truck?.displayName || "";
  const truckPlate = params.truck?.truckNumber?.trim() || "";
  const trailerPlate = params.trailer?.trailerNumber?.trim() || params.trailer?.truckNumber?.trim() || "";
  if (truckPlate || trailerPlate) {
    lines.push("", "ТС / Прицеп:");
    if (truckPlate) lines.push(`Тягач: ${[truckName, truckPlate].filter(Boolean).join(", ")}`);
    if (trailerPlate) lines.push(`Прицеп: ${trailerPlate}`);
  }

  const phoneLines = params.phones
    .filter((p) => p.phone.trim())
    .map((p) => `${p.phone.trim()}${p.label ? ` (${p.label})` : ""}`);
  if (phoneLines.length) {
    lines.push("", "Контакты:");
    lines.push(phoneLines.join("; "));
  }

  return lines.join("\n");
}
