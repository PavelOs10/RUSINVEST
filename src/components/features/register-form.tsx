"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Mail,
  MailCheck,
  Package,
  Search,
  Truck,
  User,
} from "lucide-react";
import { Button, Input, Select } from "@/components/ui";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { PasswordStrength } from "@/components/ui/password-strength";
import { maskPhoneInput, normalizePhone, isValidPhone } from "@/lib/formatters";
import { fetchWithTimeout, FetchTimeoutError, cn } from "@/lib/utils";
import { VOLUME_OPTIONS } from "@/lib/status-semantics";
import { passwordPolicyError } from "@/lib/password-policy";
import {
  CONSENT_VERSION,
  buildAuthReturnTarget,
  type AuthReturnTarget,
  type RegistrationContext,
} from "@/lib/public-auth";

type AccountType = "carrier" | "shipper";

type FormState = {
  companyType: AccountType;
  inn: string;
  companyName: string;
  city: string;
  address: string;
  companyPhone: string;
  companyEmail: string;
  userFullName: string;
  userEmail: string;
  userPhone: string;
  userPassword: string;
  userPasswordConfirm: string;
  approxVolume: string;
  fleetSize: string;
  consent: boolean;
};

const EMPTY_FORM: FormState = {
  companyType: "shipper",
  inn: "",
  companyName: "",
  city: "",
  address: "",
  companyPhone: "",
  companyEmail: "",
  userFullName: "",
  userEmail: "",
  userPhone: "",
  userPassword: "",
  userPasswordConfirm: "",
  approxVolume: "",
  fleetSize: "",
  consent: false,
};

// Правка 4.4 — Заказчик слева, Перевозчик справа; обновлённые формулировки ролей.
const ACCOUNT_TYPES: { value: AccountType; label: string; hint: string; icon: typeof Truck }[] = [
  { value: "shipper", label: "Я — Заказчик", hint: "Есть регулярные перевозки. Ищу постоянных перевозчиков", icon: Package },
  {
    value: "carrier",
    label: "Я — Перевозчик",
    hint: "Имею собственный автопарк и штат водителей. Ищу заказы на перевозку грузов.",
    icon: Truck,
  },
];

function SectionTitle({ index, title }: { index: number; title: string }) {
  return (
    <div className="flex items-center gap-2.5 mb-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand/10 text-xs font-bold text-brand">
        {index}
      </span>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
    </div>
  );
}

const CODE_LENGTH = 6;
const RESEND_COOLDOWN_SEC = 60;

function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete: (code: string) => void;
  disabled?: boolean;
}) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  const digits = value.split("");

  function setDigit(index: number, raw: string) {
    const cleaned = raw.replace(/\D/g, "");
    // Иногда автозаполнение (мобильная почта/менеджер паролей) подставляет весь
    // код целиком в одно поле — обрабатываем это так же, как вставку из буфера.
    if (cleaned.length > 1) {
      const filled = cleaned.slice(0, CODE_LENGTH);
      onChange(filled);
      if (filled.length === CODE_LENGTH) onComplete(filled);
      else refs.current[filled.length]?.focus();
      return;
    }

    const chars = Array.from({ length: CODE_LENGTH }, (_, i) => value[i] || "");
    chars[index] = cleaned;
    let filledLength = CODE_LENGTH;
    while (filledLength > 0 && chars[filledLength - 1] === "") filledLength--;
    onChange(chars.slice(0, filledLength).join(""));
    if (cleaned && index < CODE_LENGTH - 1) refs.current[index + 1]?.focus();
    if (chars.every((c) => c !== "")) onComplete(chars.join(""));
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, CODE_LENGTH);
    if (!pasted) return;
    e.preventDefault();
    onChange(pasted);
    if (pasted.length === CODE_LENGTH) onComplete(pasted);
    else refs.current[pasted.length]?.focus();
  }

  return (
    <div className="flex justify-center gap-2" onPaste={handlePaste}>
      {Array.from({ length: CODE_LENGTH }).map((_, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          maxLength={1}
          value={digits[i] || ""}
          disabled={disabled}
          onChange={(e) => setDigit(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          className="h-14 w-11 rounded-xl border border-border bg-surface text-center text-xl font-bold text-foreground outline-none transition-colors focus:border-brand focus:ring-2 focus:ring-brand/20 disabled:opacity-60"
        />
      ))}
    </div>
  );
}

function PendingNextStep({
  email,
  returnTarget,
  onBackToLogin,
}: {
  email: string;
  returnTarget: AuthReturnTarget | null;
  onBackToLogin: () => void;
}) {
  return (
    <>
      <div className="mt-4 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-5 text-left">
        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
          Осталось дождаться администратора
        </p>
        <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">
          Ваша заявка передана на проверку. Как только администратор сверит данные компании,
          вам откроется доступ к сервису — обычно это занимает не более 1 рабочего дня.
        </p>
      </div>
      <p className="mt-4 text-xs text-muted-foreground">
        Уведомление о статусе заявки придёт на <span className="font-medium text-foreground">{email}</span>.
        Попробуйте войти по вашим логину и паролю чуть позже.
      </p>

      {returnTarget ? (
        <div className="mt-5 rounded-2xl border border-border bg-surface-hover/50 p-4 text-left">
          <p className="text-sm font-semibold text-foreground">Пока ждёте проверку</p>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
            Кабинет ещё закрыт, но можно продолжить с безопасной страницы, с которой вы пришли.
          </p>
          <Link
            href={returnTarget.href}
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            {returnTarget.label}
          </Link>
        </div>
      ) : null}

      <Button type="button" className="mt-6 w-full" size="lg" onClick={onBackToLogin}>
        Вернуться к входу
      </Button>
    </>
  );
}

function SuccessScreen({
  email,
  onBackToLogin,
  returnTarget,
}: {
  email: string;
  onBackToLogin: () => void;
  returnTarget: AuthReturnTarget | null;
}) {
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verifyError, setVerifyError] = useState("");
  const [resending, setResending] = useState(false);
  const [resendHint, setResendHint] = useState("");
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleVerify = useCallback(
    async (fullCode: string) => {
      setVerifying(true);
      setVerifyError("");
      try {
        const res = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, code: fullCode }),
        });
        const data = await res.json();
        if (!res.ok) {
          setVerifyError(data.error || "Не удалось подтвердить почту");
          return;
        }
        setVerified(true);
      } catch {
        setVerifyError("Ошибка соединения");
      } finally {
        setVerifying(false);
      }
    },
    [email]
  );

  async function handleResend() {
    setResending(true);
    setResendHint("");
    setVerifyError("");
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResendHint(data.error || "Не удалось отправить код");
        return;
      }
      setCode("");
      setCooldown(RESEND_COOLDOWN_SEC);
      setResendHint("Новый код отправлен на почту");
    } catch {
      setResendHint("Ошибка соединения");
    } finally {
      setResending(false);
    }
  }

  if (verified) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
          <MailCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Код принят, почта подтверждена!</h2>
        <PendingNextStep email={email} returnTarget={returnTarget} onBackToLogin={onBackToLogin} />
      </div>
    );
  }

  return (
    <div className="text-center">
      <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
        <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
      </div>
      <h2 className="text-xl font-bold text-foreground">Заявка отправлена</h2>
      <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
        Мы получили данные компании и учётной записи <span className="font-medium text-foreground">{email}</span>.
        Администратор проверит реквизиты и откроет доступ к сервису — обычно это занимает не более 1 рабочего дня.
      </p>

      <div className="mt-6 rounded-2xl border border-border bg-surface-hover/50 p-5 text-left">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-brand/10 p-2 text-brand shrink-0">
            <Mail size={18} />
          </div>
          <div className="flex-1">
            <p className="text-sm font-semibold text-foreground">Подтверждение email</p>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
              Мы отправили 6-значный код на {email}. Введите его ниже, чтобы подтвердить адрес почты.
            </p>
          </div>
        </div>

        <div className="mt-5">
          <CodeInput value={code} onChange={setCode} onComplete={handleVerify} disabled={verifying} />
          {verifying && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 size={13} className="animate-spin" /> Проверка кода...
            </p>
          )}
          {verifyError && <p className="mt-3 text-center text-xs text-red-500">{verifyError}</p>}

          <div className="mt-4 text-center">
            {cooldown > 0 ? (
              <p className="text-xs text-muted-foreground">
                Отправить код повторно можно через {cooldown} с
              </p>
            ) : (
              <button
                type="button"
                onClick={handleResend}
                disabled={resending}
                className="text-xs font-medium text-brand hover:underline disabled:opacity-60"
              >
                {resending ? "Отправка..." : "Отправить код повторно"}
              </button>
            )}
            {resendHint && <p className="mt-1.5 text-xs text-muted-foreground">{resendHint}</p>}
          </div>
        </div>
      </div>

      <p className="mt-6 text-xs text-muted-foreground">
        Диспетчер и администратор увидят статус подтверждения почты в карточке пользователя.
      </p>

      {returnTarget ? (
        <div className="mt-5 rounded-2xl border border-border bg-surface-hover/50 p-4 text-left">
          <p className="text-sm font-semibold text-foreground">Пока идёт проверка</p>
          <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
            Кабинет откроется после одобрения. Можно продолжить с безопасной страницы, с которой вы пришли.
          </p>
          <Link
            href={returnTarget.href}
            className="mt-3 inline-flex w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          >
            {returnTarget.label}
          </Link>
        </div>
      ) : null}

      <Button type="button" className="mt-6 w-full" size="lg" onClick={onBackToLogin}>
        Вернуться к входу
      </Button>
    </div>
  );
}

export function RegisterForm({
  onSwitchToLogin,
  initialRole,
  registrationContext,
  returnTarget: returnTargetProp,
}: {
  onSwitchToLogin: () => void;
  initialRole?: AccountType;
  registrationContext?: RegistrationContext;
  returnTarget?: AuthReturnTarget | null;
}) {
  const [form, setForm] = useState<FormState>({
    ...EMPTY_FORM,
    companyType: initialRole === "carrier" ? "carrier" : "shipper",
  });
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupHint, setLookupHint] = useState("");
  const [joiningExistingCompany, setJoiningExistingCompany] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState<{ email: string } | null>(null);
  const lastLookupInn = useRef("");
  const [emailHint, setEmailHint] = useState("");
  const [emailOk, setEmailOk] = useState<boolean | null>(null);
  const [step, setStep] = useState(0);
  const [mobile, setMobile] = useState(false);

  const returnTarget =
    returnTargetProp ??
    buildAuthReturnTarget({
      role: form.companyType,
      orderId: registrationContext?.orderId,
      calculationId: registrationContext?.calculationId,
      returnUrl: registrationContext?.returnUrl,
    });

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const apply = () => setMobile(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const lookupByInn = useCallback(async (innInput: string) => {
    const inn = innInput.replace(/\D/g, "");
    if (inn.length !== 10 && inn.length !== 12) return;
    if (lastLookupInn.current === inn) return;

    setLookupLoading(true);
    setLookupHint("");
    setJoiningExistingCompany(false);
    try {
      const res = await fetchWithTimeout(`/api/public/company-lookup?inn=${encodeURIComponent(inn)}`);
      const data = await res.json();
      if (!res.ok) {
        setLookupHint(data.error || "Не удалось найти компанию по ИНН");
        return;
      }
      lastLookupInn.current = inn;
      setForm((prev) => ({
        ...prev,
        inn,
        companyName: data.companyName || prev.companyName,
        city: data.city || prev.city,
        address: data.address || prev.address,
        userFullName: prev.userFullName || data.contactPerson || "",
        companyPhone: prev.companyPhone || (data.phone ? maskPhoneInput(data.phone) : ""),
        userPhone: prev.userPhone || (data.phone ? maskPhoneInput(data.phone) : ""),
        companyEmail: prev.companyEmail || data.email || "",
      }));
      if (data.occupied) {
        setJoiningExistingCompany(Boolean(data.joinAllowed));
        setLookupHint(data.occupiedMessage || "Этот ИНН уже зарегистрирован на платформе");
        return;
      }
      setLookupHint(
        data.companyName
          ? `Найдено: ${data.companyName}${data.status ? ` · ${data.status}` : ""}`
          : "Данные компании подтянуты — проверьте и дополните при необходимости"
      );
    } catch (error) {
      setLookupHint(
        error instanceof FetchTimeoutError
          ? "Справочник долго не отвечает — заполните данные компании вручную"
          : "Не удалось выполнить запрос. Проверьте интернет-соединение"
      );
    } finally {
      setLookupLoading(false);
    }
  }, []);

  useEffect(() => {
    const inn = form.inn.replace(/\D/g, "");
    if (inn.length !== 10 && inn.length !== 12) {
      if (inn.length > 0 && inn.length < 10) {
        queueMicrotask(() => setLookupHint("ИНН: 10 цифр для юрлица или 12 для ИП"));
      }
      return;
    }
    if (lastLookupInn.current === inn) return;
    const timer = setTimeout(() => void lookupByInn(inn), 500);
    return () => clearTimeout(timer);
  }, [form.inn, lookupByInn]);

  useEffect(() => {
    const email = form.userEmail.trim().toLowerCase();
    if (!email) {
      queueMicrotask(() => {
        setEmailHint("");
        setEmailOk(null);
      });
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      queueMicrotask(() => {
        setEmailHint("Некорректный формат email");
        setEmailOk(false);
      });
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/check-email?email=${encodeURIComponent(email)}`);
        const data = await res.json();
        setEmailOk(Boolean(data.available));
        setEmailHint(data.message || "");
      } catch {
        setEmailHint("");
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [form.userEmail]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function validateStep(index: number) {
    if (index === 1) {
      const inn = form.inn.replace(/\D/g, "");
      if (inn.length !== 10 && inn.length !== 12) return "Укажите корректный ИНН";
      if (!form.companyName.trim()) return "Укажите название компании";
      if (lookupHint.includes("уже зарегистрирован") && !joiningExistingCompany) {
        return "Компания уже зарегистрирована, но запрос доступа сейчас недоступен";
      }
    }
    if (index === 2) {
      if (!form.userFullName.trim()) return "Укажите ФИО";
      if (emailOk === false) return emailHint || "Проверьте email";
      if (!/^\S+@\S+\.\S+$/.test(form.userEmail)) return "Укажите корректный email";
      if (!isValidPhone(form.userPhone)) return "Укажите корректный номер телефона";
      const pwdErr = passwordPolicyError(form.userPassword);
      if (pwdErr) return pwdErr;
      if (form.userPassword !== form.userPasswordConfirm) return "Пароли не совпадают";
      if (!form.consent) return "Необходимо подтвердить согласие на обработку персональных данных";
    }
    return "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mobile && step < 2) {
      const stepError = validateStep(step);
      if (stepError) {
        setError(stepError);
        return;
      }
      setStep((s) => s + 1);
      return;
    }
    const lastError = validateStep(1) || validateStep(2);
    if (lastError) {
      setError(lastError);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyType: form.companyType,
          inn: form.inn,
          companyName: form.companyName,
          city: form.city,
          address: form.address,
          companyPhone: form.companyPhone,
          companyEmail: form.companyEmail,
          userFullName: form.userFullName,
          userEmail: form.userEmail,
          userPhone: normalizePhone(form.userPhone),
          userPassword: form.userPassword,
          approxVolume: form.companyType === "shipper" ? form.approxVolume || undefined : undefined,
          fleetSize: form.companyType === "carrier" ? form.fleetSize || undefined : undefined,
          personalDataConsent: true,
          consentVersion: CONSENT_VERSION,
          registrationContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось отправить заявку");
        return;
      }
      // pending_approval блокирует кабинет — не редиректим автоматически.
      setSuccess({ email: data.user.email });
    } catch {
      setError("Ошибка соединения");
    } finally {
      setSaving(false);
    }
  }

  if (success) {
    return (
      <SuccessScreen
        email={success.email}
        onBackToLogin={onSwitchToLogin}
        returnTarget={returnTarget}
      />
    );
  }

  const showRole = !mobile || step === 0;
  const showCompany = !mobile || step === 1;
  const showAccess = !mobile || step === 2;

  return (
    <div>
      <div className="mb-5 flex items-start gap-3.5">
        <div className="rounded-2xl bg-brand/10 p-3 text-brand shrink-0">
          <Building2 size={22} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground">Регистрация компании</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Доступ откроется после проверки данных администратором
          </p>
        </div>
      </div>

      {mobile && (
        <div className="mb-5 flex items-center gap-2">
          {["Роль", "Компания", "Доступ"].map((label, i) => (
            <div key={label} className="flex flex-1 items-center gap-2">
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                  i === step ? "bg-brand text-white" : i < step ? "bg-emerald-500 text-white" : "bg-border text-muted-foreground"
                }`}
              >
                {i + 1}
              </span>
              <span className={`text-xs ${i === step ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                {label}
              </span>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {showRole && (
          <div>
            <SectionTitle index={1} title="Тип аккаунта" />
            <div
              role="radiogroup"
              aria-label="Тип аккаунта"
              className="grid grid-cols-2 gap-3"
              onKeyDown={(e) => {
                if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "ArrowUp" && e.key !== "ArrowDown") {
                  return;
                }
                e.preventDefault();
                const next = form.companyType === "shipper" ? "carrier" : "shipper";
                update("companyType", next);
                const el = e.currentTarget.querySelector<HTMLButtonElement>(`[data-role="${next}"]`);
                el?.focus();
              }}
            >
              {ACCOUNT_TYPES.map(({ value, label, hint, icon: Icon }) => {
                const active = form.companyType === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    data-role={value}
                    aria-checked={active}
                    aria-pressed={active}
                    tabIndex={active ? 0 : -1}
                    onClick={() => update("companyType", value)}
                    className={cn(
                      "rounded-2xl border p-4 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40",
                      active
                        ? "border-brand bg-brand/5 ring-2 ring-brand/20 shadow-sm"
                        : "border-border bg-surface hover:border-brand/40"
                    )}
                  >
                    <Icon size={20} className={active ? "text-brand" : "text-muted-foreground"} aria-hidden />
                    <p className={cn("mt-2 text-sm font-semibold", active ? "text-brand" : "text-foreground")}>
                      {label}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-snug">{hint}</p>
                  </button>
                );
              })}
            </div>
            {form.companyType === "shipper" ? (
              <div className="mt-3">
                <Select
                  label="Примерный объём перевозок"
                  optional
                  options={[{ value: "", label: "Не указан" }, ...VOLUME_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]}
                  value={form.approxVolume}
                  onChange={(e) => update("approxVolume", e.target.value)}
                />
              </div>
            ) : (
              <div className="mt-3">
                <Input
                  label="Количество единиц техники"
                  optional
                  inputMode="numeric"
                  value={form.fleetSize}
                  onChange={(e) => update("fleetSize", e.target.value.replace(/\D/g, ""))}
                  placeholder="Например, 5"
                />
              </div>
            )}
          </div>
        )}

        {showCompany && (
          <div>
            <SectionTitle index={2} title="Данные компании" />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <Input
                    label="ИНН"
                    inputMode="numeric"
                    value={form.inn}
                    onChange={(e) => {
                      const inn = e.target.value.replace(/\D/g, "").slice(0, 12);
                      if (inn !== form.inn) lastLookupInn.current = "";
                      update("inn", inn);
                    }}
                    placeholder="10 или 12 цифр — заполнится автоматически"
                    required
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void lookupByInn(form.inn)}
                  disabled={lookupLoading}
                >
                  {lookupLoading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  {lookupLoading ? "Поиск..." : "Найти по ИНН"}
                </Button>
              </div>
              {lookupHint && (
                <p className={`sm:col-span-2 -mt-1.5 text-xs ${
                  joiningExistingCompany
                    ? "text-amber-700 dark:text-amber-300"
                    : lookupHint.includes("уже зарегистрирован")
                      ? "text-red-600 dark:text-red-400"
                      : "text-muted-foreground"
                }`}>
                  {lookupHint}
                </p>
              )}
              <div className="sm:col-span-2">
                <Input
                  label="Название компании"
                  value={form.companyName}
                  onChange={(e) => update("companyName", e.target.value)}
                  required
                />
              </div>
              <CityAutocomplete label="Город" optional value={form.city} onChange={(v) => update("city", v)} />
              <Input
                label="Адрес"
                optional
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
              />
              <Input
                label="Телефон компании"
                optional
                value={form.companyPhone}
                onChange={(e) => update("companyPhone", maskPhoneInput(e.target.value) || e.target.value)}
                placeholder="+7 (___) ___-__-__"
              />
              <Input
                label="Email компании"
                optional
                type="email"
                value={form.companyEmail}
                onChange={(e) => update("companyEmail", e.target.value)}
                placeholder="office@company.ru"
              />
            </div>
          </div>
        )}

        {showAccess && (
          <div>
            <SectionTitle index={3} title="Контакты и доступ" />
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <Input
                  label="ФИО контактного лица"
                  value={form.userFullName}
                  onChange={(e) => update("userFullName", e.target.value)}
                  icon={<User size={16} />}
                  required
                />
              </div>
              <div>
                <Input
                  label="Email (логин для входа)"
                  type="email"
                  value={form.userEmail}
                  onChange={(e) => update("userEmail", e.target.value)}
                  placeholder="user@company.ru"
                  icon={<Mail size={16} />}
                  autoComplete="username"
                  required
                  error={emailOk === false ? emailHint : undefined}
                />
                {emailOk && emailHint && <p className="mt-1 text-[11px] text-emerald-600">{emailHint}</p>}
              </div>
              <Input
                label="Телефон"
                value={form.userPhone}
                onChange={(e) => update("userPhone", maskPhoneInput(e.target.value) || e.target.value)}
                placeholder="+7 (___) ___-__-__"
                required
              />
              <div>
                <Input
                  label="Пароль"
                  type="password"
                  value={form.userPassword}
                  onChange={(e) => update("userPassword", e.target.value)}
                  autoComplete="new-password"
                  required
                />
                <div className="mt-2">
                  <PasswordStrength value={form.userPassword} />
                </div>
              </div>
              <Input
                label="Повторите пароль"
                type="password"
                value={form.userPasswordConfirm}
                onChange={(e) => update("userPasswordConfirm", e.target.value)}
                placeholder="Ещё раз"
                autoComplete="new-password"
                required
              />
            </div>

            <label className="mt-4 flex items-start gap-3 text-xs text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={form.consent}
                onChange={(e) => update("consent", e.target.checked)}
                required
              />
              <span>
                Подтверждаю согласие на{" "}
                <Link href="/privacy" target="_blank" className="text-brand hover:underline">
                  обработку персональных данных
                </Link>{" "}
                и достоверность указанных сведений о компании
              </span>
            </label>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-3">
          {mobile && step > 0 && (
            <Button type="button" variant="secondary" className="flex-1" onClick={() => { setError(""); setStep((s) => s - 1); }}>
              Назад
            </Button>
          )}
          <Button type="submit" className="flex-1" size="lg" disabled={saving || (showAccess && !form.consent)}>
            {saving
              ? "Отправка..."
              : mobile && step < 2
                ? "Далее"
                : joiningExistingCompany
                  ? "Запросить доступ"
                  : "Зарегистрироваться"}
          </Button>
        </div>

        <button
          type="button"
          onClick={onSwitchToLogin}
          className="w-full text-center text-sm text-muted-foreground hover:text-brand transition-colors"
        >
          Уже есть учётная запись? Войти
        </button>
      </form>
    </div>
  );
}
