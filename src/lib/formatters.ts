/**
 * Общие форматтеры и маски ввода (единый источник истины).
 * Используются в формах водителя, ТС, заявок, компаний.
 * Все функции чистые: принимают "сырое" значение, возвращают отформатированное.
 */

const CYRILLIC_PLATE_LETTERS = "АВЕКМНОРСТУХ";
const LATIN_TO_CYRILLIC: Record<string, string> = {
  A: "А", B: "В", E: "Е", K: "К", M: "М", H: "Н",
  O: "О", P: "Р", C: "С", T: "Т", Y: "У", X: "Х",
};

/* ------------------------------------------------------------------ */
/* Телефон                                                             */
/* ------------------------------------------------------------------ */

/** Только цифры номера в формате 7XXXXXXXXXX (11 цифр, РФ). */
export function normalizePhone(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (!digits) return "";
  // 8XXXXXXXXXX -> 7XXXXXXXXXX
  if (digits[0] === "8") digits = "7" + digits.slice(1);
  // XXXXXXXXXX (10) -> 7XXXXXXXXXX
  if (digits.length === 10 && digits[0] !== "7") digits = "7" + digits;
  if (digits[0] !== "7") digits = "7" + digits;
  return digits.slice(0, 11);
}

/** Маска для отображения/ввода: +7 (XXX) XXX-XX-XX */
export function maskPhoneInput(value: string): string {
  const d = normalizePhone(value);
  if (!d) return "";
  const rest = d.slice(1); // без ведущей 7
  let out = "+7";
  if (rest.length > 0) out += " (" + rest.slice(0, 3);
  if (rest.length >= 3) out += ")";
  if (rest.length > 3) out += " " + rest.slice(3, 6);
  if (rest.length > 6) out += "-" + rest.slice(6, 8);
  if (rest.length > 8) out += "-" + rest.slice(8, 10);
  return out;
}

export function isValidPhone(value: string): boolean {
  return normalizePhone(value).length === 11;
}

/* ------------------------------------------------------------------ */
/* Паспорт РФ                                                          */
/* ------------------------------------------------------------------ */

/** Серия паспорта: "NN NN" (4 цифры с пробелом). */
export function maskPassportSeries(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)} ${d.slice(2)}`;
}

/** Номер паспорта: "NNN NNN" (6 цифр с пробелом). */
export function maskPassportNumber(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 6);
  if (d.length <= 3) return d;
  return `${d.slice(0, 3)} ${d.slice(3)}`;
}

/** Код подразделения: "NNN-NNN". */
export function maskDivisionCode(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 6);
  if (d.length <= 3) return d;
  return `${d.slice(0, 3)}-${d.slice(3)}`;
}

/** СНИЛС: "XXX-XXX-XXX XX" (11 цифр). */
export function maskSnils(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}-${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6, 9)} ${d.slice(9)}`;
}

/* ------------------------------------------------------------------ */
/* Водительское удостоверение                                          */
/* ------------------------------------------------------------------ */

/** Серия ВУ: "NN NN". */
export function maskLicenseSeries(value: string): string {
  const d = value.replace(/\D/g, "").slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)} ${d.slice(2)}`;
}

/** Номер ВУ: "NNNNNN" (6 цифр). */
export function maskLicenseNumber(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}

/* ------------------------------------------------------------------ */
/* СТС                                                                 */
/* ------------------------------------------------------------------ */

/** Серия СТС: "00 АА" (2 цифры + пробел + 2 буквы), в верхнем регистре. */
export function maskStsSeries(value: string): string {
  const normalized = value
    .toUpperCase()
    .split("")
    .map((ch) => LATIN_TO_CYRILLIC[ch] || ch)
    .join("")
    .replace(/[^0-9А-Я]/g, "");

  const digits = (normalized.match(/^\d+/)?.[0] ?? "").slice(0, 2);
  const letters = normalized.slice(digits.length).replace(/[^А-Я]/g, "").slice(0, 2);
  if (digits.length === 2 && letters.length > 0) return `${digits} ${letters}`;
  return digits + letters;
}

/** Номер СТС: 6 цифр. */
export function maskStsNumber(value: string): string {
  return value.replace(/\D/g, "").slice(0, 6);
}

/* ------------------------------------------------------------------ */
/* Госномер РФ (ТС и прицеп)                                           */
/* ------------------------------------------------------------------ */

/**
 * Госномер РФ: приводим латиницу к кириллице, верхний регистр,
 * оставляем только допустимые символы. Формат: Х 999 ХХ 999.
 */
export function normalizePlate(value: string): string {
  return value
    .toUpperCase()
    .replace(/\s/g, "")
    .split("")
    .map((ch) => LATIN_TO_CYRILLIC[ch] || ch)
    .filter((ch) => CYRILLIC_PLATE_LETTERS.includes(ch) || /[0-9]/.test(ch))
    .join("");
}

/** Отображение госномера тягача/авто: "Х 999 ХХ 99(9)". */
export function maskPlateRu(value: string): string {
  const raw = normalizePlate(value).slice(0, 9); // 1 буква + 3 цифры + 2 буквы + 2-3 региона
  // Разбор по позициям: L DDD LL RRR
  const letter1 = raw.slice(0, 1).replace(/[0-9]/g, "");
  let rest = letter1 ? raw.slice(1) : raw;
  const digits = rest.match(/^\d{0,3}/)?.[0] ?? "";
  rest = rest.slice(digits.length);
  const letters2 = rest.match(/^[А-Я]{0,2}/)?.[0] ?? "";
  rest = rest.slice(letters2.length);
  const region = rest.replace(/\D/g, "").slice(0, 3);
  return [letter1, digits, letters2, region].filter(Boolean).join(" ");
}

/** Госномер прицепа: "ХХ 9999 99(9)" (2 буквы + 4 цифры + регион). */
export function maskTrailerPlateRu(value: string): string {
  const raw = normalizePlate(value).slice(0, 9);
  const letters = raw.match(/^[А-Я]{0,2}/)?.[0] ?? "";
  let rest = raw.slice(letters.length);
  const digits = rest.match(/^\d{0,4}/)?.[0] ?? "";
  rest = rest.slice(digits.length);
  const region = rest.replace(/\D/g, "").slice(0, 3);
  return [letters, digits, region].filter(Boolean).join(" ");
}

export function isValidPlateRu(value: string): boolean {
  const raw = normalizePlate(value);
  // 1 буква + 3 цифры + 2 буквы + 2-3 цифры региона
  return /^[АВЕКМНОРСТУХ]\d{3}[АВЕКМНОРСТУХ]{2}\d{2,3}$/.test(raw);
}

/* ------------------------------------------------------------------ */
/* Номер контейнера (ISO 6346)                                         */
/* ------------------------------------------------------------------ */

/** Формат: 4 буквы (owner+category) + 6 цифр + 1 контрольная цифра. */
export function normalizeContainerNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 11);
}

/**
 * Маска ввода номеров контейнеров: на каждый номер строго 4 буквы + 7 цифр
 * (MSCU1234565). Лишние символы отбрасываются. Разделитель — пробел/запятая.
 */
export function maskContainerNumbersInput(value: string): string {
  const upper = value.toUpperCase();
  const parts: string[] = [];
  let token = "";
  let letters = 0;
  let digits = 0;

  const pushToken = () => {
    if (token) parts.push(token);
    token = "";
    letters = 0;
    digits = 0;
  };

  for (const ch of upper) {
    if (/[\s,;]/.test(ch)) {
      if (token) {
        pushToken();
        parts.push(ch === "," ? ", " : " ");
      } else if (parts.length && !/[\s,]$/.test(parts[parts.length - 1] || "")) {
        parts.push(ch === "," ? ", " : " ");
      }
      continue;
    }
    if (/[A-Z]/.test(ch)) {
      if (digits > 0) continue; // после цифр буквы в том же номере запрещены
      if (letters >= 4) continue;
      token += ch;
      letters += 1;
      continue;
    }
    if (/\d/.test(ch)) {
      if (letters < 4) continue; // цифры только после 4 букв
      if (digits >= 7) continue;
      token += ch;
      digits += 1;
    }
  }
  if (token) parts.push(token);
  return parts.join("").replace(/\s{2,}/g, " ").replace(/,\s*,/g, ", ").trimStart();
}

/** Расчёт контрольной цифры ISO 6346. Возвращает 0-9 или null при ошибке. */
export function containerCheckDigit(value: string): number | null {
  const raw = normalizeContainerNumber(value);
  if (!/^[A-Z]{4}\d{6}/.test(raw)) return null;
  // Таблица значений букв (пропуская кратные 11: 11,22,33)
  const letterValue = (ch: string): number => {
    const base = ch.charCodeAt(0) - 65; // A=0
    let val = 10 + base;
    // компенсация исключаемых значений 11,22,33
    if (val >= 11) val += Math.floor((val - 11) / 10) + 1;
    return val;
  };
  const chars = raw.slice(0, 10).split("");
  let sum = 0;
  chars.forEach((ch, i) => {
    const v = /[A-Z]/.test(ch) ? letterValue(ch) : Number(ch);
    sum += v * Math.pow(2, i);
  });
  const check = sum % 11;
  return check === 10 ? 0 : check;
}

/** Полная валидация номера контейнера (структура + контрольная цифра). */
export function isValidContainerNumber(value: string): boolean {
  const raw = normalizeContainerNumber(value);
  if (!/^[A-Z]{4}\d{7}$/.test(raw)) return false;
  const expected = containerCheckDigit(raw);
  if (expected === null) return false;
  return Number(raw[10]) === expected;
}

/* ------------------------------------------------------------------ */
/* ИНН                                                                 */
/* ------------------------------------------------------------------ */

export function maskInn(value: string): string {
  return value.replace(/\D/g, "").slice(0, 12);
}

export function isValidInn(value: string): boolean {
  const d = maskInn(value);
  return d.length === 10 || d.length === 12;
}

/** ИНН физического лица (водителя): ровно 12 цифр. */
export function isValidPersonInn(value: string): boolean {
  return maskInn(value).length === 12;
}
