export const IDENTITY_DOCUMENT_TYPES = [
  { value: "passport_rf", label: "Паспорт РФ" },
  { value: "passport_foreign", label: "Загранпаспорт" },
  { value: "driver_license", label: "Водительское удостоверение" },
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
  const value = rating ?? 4.5;
  return `${value.toFixed(1)}/5`;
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

function formatDateRu(value?: string | Date | null) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("ru-RU");
}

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
  truck?: { makeModel?: string | null; displayName?: string | null; truckNumber?: string } | null;
  trailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
}) {
  const fio = buildDriverFullName(params);
  const lines: string[] = ["Данные на водителя:", fio];

  if (params.inn?.trim()) lines.push(`ИНН: ${params.inn.trim()}`);
  if (params.snils?.trim()) lines.push(`СНИЛС: ${params.snils.trim()}`);
  if (params.citizenship?.trim()) lines.push(`Гражданство: ${params.citizenship.trim()}`);

  if (params.license?.number?.trim()) {
    lines.push(
      `ВУ (${params.license.country}): ${[params.license.series, params.license.number].filter(Boolean).join(" ")}, выдан ${formatDateRu(params.license.issueDate)}, до ${formatDateRu(params.license.expiryDate)}`
    );
  }

  for (const doc of params.identityDocuments.filter((d) => d.documentType !== "driver_license" && d.number?.trim())) {
    const label = getIdentityDocumentLabel(doc.documentType);
    const series = doc.series?.trim() || "";
    const number = doc.number?.trim() || "";
    const issued = formatDateRu(doc.issueDate);
    const by = doc.issuedBy?.trim() || "";
    const reg = doc.registrationAddress?.trim() || "";
    lines.push(
      `Документ (${label}): серия ${series}, номер ${number}${issued ? `, выдан ${issued}` : ""}${by ? `, ${by}` : ""}${reg ? `, прописка: ${reg}` : ""}`
    );
  }

  const doc = params.identityDocuments.find((d) => d.isPrimary && d.documentType !== "driver_license") || params.identityDocuments.find((d) => d.documentType !== "driver_license");

  const phoneLines = params.phones
    .filter((p) => p.phone.trim())
    .map((p) => `${p.phone.trim()}${p.label ? ` (${p.label})` : ""}`);
  if (phoneLines.length) {
    lines.push(`Номера телефонов: ${phoneLines.join("; ")}.`);
  }

  if (params.birthDate) {
    lines.push(`Дата рождения: ${formatDateRu(params.birthDate)}`);
  }
  const reg = doc?.registrationAddress?.trim();
  if (reg) lines.push(`Прописка: ${reg}`);

  const truckName = params.truck?.makeModel || params.truck?.displayName || "ТС";
  const truckPlate = params.truck?.truckNumber || "";
  const trailerPlate = params.trailer?.trailerNumber || params.trailer?.truckNumber || "";
  const plates = trailerPlate ? `${truckPlate}/${trailerPlate}` : truckPlate;
  if (truckPlate) {
    lines.push(`Данные по транспортному средству: ${truckName}, номер а/м:${plates}`);
  }

  return lines.join("\n");
}
