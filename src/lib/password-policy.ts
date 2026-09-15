const DEFAULT_MIN_LENGTH = 8;

/** Политика пароля задаётся настройками безопасности (ТЗ 21.1.9). */
export type PasswordPolicy = {
  minLength: number;
  requireLetter: boolean;
  requireDigit: boolean;
};

export function getPasswordPolicy(): PasswordPolicy {
  return {
    minLength: Number(process.env.PASSWORD_MIN_LENGTH || DEFAULT_MIN_LENGTH) || 8,
    requireLetter: process.env.PASSWORD_REQUIRE_LETTER !== "false",
    requireDigit: process.env.PASSWORD_REQUIRE_DIGIT !== "false",
  };
}

export type PasswordCheck = {
  ok: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  hints: string[];
};

export function evaluatePassword(password: string, policy = getPasswordPolicy()): PasswordCheck {
  const hints: string[] = [];
  if (password.length < policy.minLength) {
    hints.push(`не менее ${policy.minLength} символов`);
  }
  if (policy.requireLetter && !/[A-Za-zА-Яа-яЁё]/.test(password)) {
    hints.push("хотя бы одна буква");
  }
  if (policy.requireDigit && !/\d/.test(password)) {
    hints.push("хотя бы одна цифра");
  }

  let score: PasswordCheck["score"] = 0;
  if (password.length >= policy.minLength) score = 1;
  if (score && /[A-Za-zА-Яа-яЁё]/.test(password) && /\d/.test(password)) score = 2;
  if (score >= 2 && /[^A-Za-zА-Яа-яЁё0-9]/.test(password)) score = 3;
  if (score >= 3 && password.length >= Math.max(12, policy.minLength + 4)) score = 4;

  const labels = ["Слабый", "Слабый", "Средний", "Надёжный", "Отличный"] as const;
  return {
    ok: hints.length === 0 && password.length >= policy.minLength,
    score,
    label: password ? labels[score] : "",
    hints,
  };
}

export function passwordPolicyError(password: string, policy = getPasswordPolicy()) {
  const check = evaluatePassword(password, policy);
  if (check.ok) return null;
  return `Пароль: ${check.hints.join(", ")}`;
}
