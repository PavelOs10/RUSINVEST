"use client";

import { FormEvent, useEffect, useId, useRef, useState } from "react";
import { Calculator as CalcIcon, Route } from "lucide-react";
import { CityInput } from "@/components/city-input";
import { APP_REGISTER_URL, CalculateApiError, calculateRoute } from "@/lib/api";
import {
  CONTAINER_TYPES,
  CONSENT_TYPE,
  FORM_SOURCE,
  firstError,
  maxTransportDate,
  operationalToday,
  validateCalculatorInput,
  type CalculatorField,
  type CalculatorFieldErrors,
} from "@/lib/calculator-schema";
import { POLICY_VERSION } from "@/lib/consent";
import { goals, trackGoal } from "@/lib/metrika";
import { getSessionId, randomId } from "@/lib/session";
import type { CalculateResponse } from "@/lib/types";
import { appendUtm, getStoredUtm } from "@/lib/utm";
import { cn } from "@/lib/utils";

const FIELD_IDS: Record<CalculatorField, string> = {
  from: "calc-from",
  to: "calc-to",
  containerType: "calc-container",
  weightTons: "calc-weight",
  transportDate: "calc-date",
  name: "calc-name",
  phone: "calc-phone",
  email: "calc-email",
  consent: "calc-consent",
};

export function Calculator() {
  const formId = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [containerType, setContainerType] = useState(CONTAINER_TYPES[0].value);
  const [weightTons, setWeightTons] = useState("20");
  const [transportDate, setTransportDate] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<CalculatorFieldErrors>({});
  const [formError, setFormError] = useState("");
  const [correlationId, setCorrelationId] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CalculateResponse | null>(null);
  const [minDate, setMinDate] = useState("");
  const [maxDate, setMaxDate] = useState("");
  const idempotencyRef = useRef(randomId());
  const consentAcceptedAtRef = useRef<string | null>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setMinDate(operationalToday());
      setMaxDate(maxTransportDate());
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  function clearField(field: CalculatorField) {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function focusField(field: CalculatorField) {
    const el = document.getElementById(FIELD_IDS[field]);
    if (el instanceof HTMLElement) el.focus();
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError("");
    setCorrelationId("");

    const parsedWeight = weightTons.trim() ? Number(weightTons.replace(",", ".")) : NaN;
    const validation = validateCalculatorInput({
      from,
      to,
      containerType,
      weightTons: Number.isFinite(parsedWeight) ? parsedWeight : weightTons,
      transportDate,
      name,
      phone,
      email,
      consent,
    });

    if (!validation.ok) {
      setFieldErrors(validation.errors);
      const first = firstError(validation.errors);
      if (first) focusField(first);
      return;
    }

    setFieldErrors({});
    setLoading(true);

    const consentAcceptedAt = consentAcceptedAtRef.current || new Date().toISOString();
    consentAcceptedAtRef.current = consentAcceptedAt;
    const idempotencyKey = idempotencyRef.current;
    const utm = getStoredUtm();

    try {
      const data = await calculateRoute({
        from: validation.value.from,
        to: validation.value.to,
        containerType: validation.value.containerType,
        weightTons: validation.value.weightTons,
        transportDate: validation.value.transportDate,
        name: validation.value.name,
        phone: validation.value.phone,
        email: validation.value.email || undefined,
        consent: true,
        sessionId: getSessionId(),
        source: "calculator",
        formSource: FORM_SOURCE,
        consentAcceptedAt,
        policyVersion: POLICY_VERSION,
        consentType: CONSENT_TYPE,
        idempotencyKey,
        utm: Object.keys(utm).length ? utm : undefined,
        pageUrl: typeof window !== "undefined" ? window.location.href : undefined,
      });

      setResult(data);
      idempotencyRef.current = randomId();
      trackGoal(goals.calculatorSuccess, {
        calculationId: data.calculationId,
        containerType: validation.value.containerType,
        code: "ok",
      });
    } catch (err) {
      setResult(null);
      if (err instanceof CalculateApiError) {
        if (err.fields) setFieldErrors(err.fields);
        setFormError(err.message);
        setCorrelationId(err.correlationId || "");
        const first = err.fields ? firstError(err.fields) : null;
        if (first) focusField(first);
        trackGoal(goals.calculatorError, {
          code: err.code || "request_failed",
          correlationId: err.correlationId,
          status: err.status,
        });
      } else {
        setFormError(err instanceof Error ? err.message : "Ошибка отправки запроса");
        trackGoal(goals.calculatorError, { code: "request_failed" });
      }
    } finally {
      setLoading(false);
    }
  };

  const selectedContainer =
    CONTAINER_TYPES.find((option) => option.value === containerType) || CONTAINER_TYPES[0];

  return (
    <section id="calculator" className="section-pad scroll-mt-24 bg-steel text-white">
      <div className="mx-auto max-w-[82rem]">
        <div className="max-w-2xl">
          <p className="eyebrow !text-brand-light">Запрос ставки</p>
          <h2 className="mt-5 font-display text-[2.25rem] font-medium leading-[1.04] tracking-[-0.045em] text-white md:text-5xl">
            Получить ставку от диспетчера
            <span className="block text-white/40">без вымышленной цены</span>
          </h2>
          <p className="mt-4 text-[0.98rem] leading-relaxed text-white/55 md:text-[1.05rem]">
            Оставьте параметры перевозки. Запрос сохранится в платформе, а диспетчер подтвердит ставку по
            действующим условиям.
          </p>
        </div>

        <div className="mt-12 grid items-stretch border border-white/15 lg:grid-cols-[1.35fr_0.9fr]">
          <form
            id={formId}
            onSubmit={onSubmit}
            noValidate
            className="bg-[#f1f1eb] p-6 text-ink md:p-9 lg:p-12"
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <CityInput
                  id={FIELD_IDS.from}
                  label="Откуда"
                  value={from}
                  onChange={(value) => {
                    setFrom(value);
                    clearField("from");
                  }}
                  placeholder="Москва"
                  invalid={Boolean(fieldErrors.from)}
                  describedBy={fieldErrors.from ? `${FIELD_IDS.from}-error` : undefined}
                />
                {fieldErrors.from ? (
                  <p id={`${FIELD_IDS.from}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.from}
                  </p>
                ) : null}
              </div>

              <div>
                <CityInput
                  id={FIELD_IDS.to}
                  label="Куда"
                  value={to}
                  onChange={(value) => {
                    setTo(value);
                    clearField("to");
                  }}
                  placeholder="Санкт-Петербург"
                  invalid={Boolean(fieldErrors.to)}
                  describedBy={fieldErrors.to ? `${FIELD_IDS.to}-error` : undefined}
                />
                {fieldErrors.to ? (
                  <p id={`${FIELD_IDS.to}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.to}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={FIELD_IDS.containerType}>
                  Тип контейнера
                </label>
                <select
                  id={FIELD_IDS.containerType}
                  className={cn("input-field", fieldErrors.containerType && "border-brand")}
                  value={containerType}
                  aria-invalid={Boolean(fieldErrors.containerType)}
                  aria-describedby={
                    fieldErrors.containerType ? `${FIELD_IDS.containerType}-error` : undefined
                  }
                  onChange={(e) => {
                    setContainerType(e.target.value);
                    clearField("containerType");
                    clearField("weightTons");
                  }}
                >
                  {CONTAINER_TYPES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                {fieldErrors.containerType ? (
                  <p
                    id={`${FIELD_IDS.containerType}-error`}
                    role="alert"
                    className="mt-1.5 text-sm text-brand"
                  >
                    {fieldErrors.containerType}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={FIELD_IDS.weightTons}>
                  Вес, тонн
                </label>
                <input
                  id={FIELD_IDS.weightTons}
                  type="number"
                  min={0.1}
                  max={selectedContainer.maxWeightTons}
                  step={0.1}
                  className={cn("input-field", fieldErrors.weightTons && "border-brand")}
                  value={weightTons}
                  aria-invalid={Boolean(fieldErrors.weightTons)}
                  aria-describedby={
                    fieldErrors.weightTons ? `${FIELD_IDS.weightTons}-error` : undefined
                  }
                  onChange={(e) => {
                    setWeightTons(e.target.value);
                    clearField("weightTons");
                  }}
                />
                {fieldErrors.weightTons ? (
                  <p id={`${FIELD_IDS.weightTons}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.weightTons}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs text-muted">
                    До {selectedContainer.maxWeightTons} т для «{selectedContainer.label}»
                  </p>
                )}
              </div>

              <div>
                <label
                  className="mb-1.5 block text-sm font-medium text-ink-soft"
                  htmlFor={FIELD_IDS.transportDate}
                >
                  Дата перевозки
                </label>
                <input
                  id={FIELD_IDS.transportDate}
                  type="date"
                  className={cn("input-field", fieldErrors.transportDate && "border-brand")}
                  value={transportDate}
                  min={minDate || undefined}
                  max={maxDate || undefined}
                  aria-invalid={Boolean(fieldErrors.transportDate)}
                  aria-describedby={
                    fieldErrors.transportDate ? `${FIELD_IDS.transportDate}-error` : undefined
                  }
                  onChange={(e) => {
                    setTransportDate(e.target.value);
                    clearField("transportDate");
                  }}
                />
                {fieldErrors.transportDate ? (
                  <p
                    id={`${FIELD_IDS.transportDate}-error`}
                    role="alert"
                    className="mt-1.5 text-sm text-brand"
                  >
                    {fieldErrors.transportDate}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={FIELD_IDS.name}>
                  Имя
                </label>
                <input
                  id={FIELD_IDS.name}
                  className={cn("input-field", fieldErrors.name && "border-brand")}
                  value={name}
                  maxLength={120}
                  autoComplete="name"
                  aria-invalid={Boolean(fieldErrors.name)}
                  aria-describedby={fieldErrors.name ? `${FIELD_IDS.name}-error` : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearField("name");
                  }}
                />
                {fieldErrors.name ? (
                  <p id={`${FIELD_IDS.name}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.name}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={FIELD_IDS.phone}>
                  Телефон
                </label>
                <input
                  id={FIELD_IDS.phone}
                  type="tel"
                  className={cn("input-field", fieldErrors.phone && "border-brand")}
                  value={phone}
                  maxLength={24}
                  autoComplete="tel"
                  aria-invalid={Boolean(fieldErrors.phone)}
                  aria-describedby={fieldErrors.phone ? `${FIELD_IDS.phone}-error` : undefined}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    clearField("phone");
                  }}
                />
                {fieldErrors.phone ? (
                  <p id={`${FIELD_IDS.phone}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.phone}
                  </p>
                ) : null}
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-ink-soft" htmlFor={FIELD_IDS.email}>
                  Email <span className="font-normal text-muted">(необязательно)</span>
                </label>
                <input
                  id={FIELD_IDS.email}
                  type="email"
                  className={cn("input-field", fieldErrors.email && "border-brand")}
                  value={email}
                  maxLength={160}
                  autoComplete="email"
                  aria-invalid={Boolean(fieldErrors.email)}
                  aria-describedby={fieldErrors.email ? `${FIELD_IDS.email}-error` : undefined}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearField("email");
                  }}
                />
                {fieldErrors.email ? (
                  <p id={`${FIELD_IDS.email}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-4">
              <label className="flex items-start gap-2 text-xs text-ink-soft" htmlFor={FIELD_IDS.consent}>
                <input
                  id={FIELD_IDS.consent}
                  type="checkbox"
                  className="mt-0.5"
                  checked={consent}
                  aria-invalid={Boolean(fieldErrors.consent)}
                  aria-describedby={fieldErrors.consent ? `${FIELD_IDS.consent}-error` : undefined}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setConsent(next);
                    clearField("consent");
                    consentAcceptedAtRef.current = next ? new Date().toISOString() : null;
                  }}
                />
                <span>
                  Согласен на обработку персональных данных согласно{" "}
                  <a
                    href="/privacy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    политике
                  </a>
                  .
                </span>
              </label>
              {fieldErrors.consent ? (
                <p id={`${FIELD_IDS.consent}-error`} role="alert" className="mt-1.5 text-sm text-brand">
                  {fieldErrors.consent}
                </p>
              ) : null}
            </div>

            {formError ? (
              <p role="alert" className="mt-4 text-sm text-brand">
                {formError}
                {correlationId ? (
                  <span className="mt-1 block text-xs text-ink-soft">Код обращения: {correlationId}</span>
                ) : null}
              </p>
            ) : null}

            <button
              type="submit"
              className="btn-primary mt-6 h-12 w-full px-6 text-[0.95rem] sm:w-auto"
              disabled={loading}
            >
              <CalcIcon className="h-4 w-4" />
              {loading ? "Отправляем…" : "Получить ставку"}
            </button>
          </form>

          <div className="route-grid relative flex min-h-[22rem] overflow-hidden border-t border-white/15 bg-[#111412] p-7 text-white lg:border-l lg:border-t-0 md:p-10">
            <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full bg-brand/30 blur-3xl" />
            <svg className="absolute inset-0 h-full w-full opacity-35" viewBox="0 0 500 360" fill="none" aria-hidden>
              <path
                className="route-line"
                d="M-20 310 C100 285, 92 105, 235 145 S355 315, 530 35"
                stroke="#c14336"
                strokeWidth="2"
              />
              <circle cx="235" cy="145" r="5" fill="#f7f7f2" />
              <circle cx="235" cy="145" r="12" stroke="#f7f7f2" strokeOpacity=".35" />
            </svg>
            <div className="relative flex w-full flex-col justify-center">
              <div className="flex items-center gap-2 text-sm text-white/60">
                <Route className="h-4 w-4" />
                Результат запроса
              </div>

              {result ? (
                <div className="mt-6 space-y-5">
                  <div>
                    <p className="text-sm text-white/55">Запрос принят</p>
                    <p className="mt-2 font-display text-2xl font-medium tracking-[-0.04em]">
                      {result.message}
                    </p>
                    <p className="mt-3 text-sm text-white/55">
                      Номер обращения:{" "}
                      <span className="font-semibold text-white">{result.calculationId}</span>
                    </p>
                  </div>
                  <a
                    href={appendUtm(
                      `${APP_REGISTER_URL}?role=shipper&source=calculator&calculationId=${encodeURIComponent(result.calculationId)}`,
                      getStoredUtm()
                    )}
                    className="inline-flex bg-white px-4 py-3 text-sm font-semibold text-ink"
                    onClick={() =>
                      trackGoal(goals.clickRegister, {
                        role: "shipper",
                        source: "calculator",
                        calculationId: result.calculationId,
                      })
                    }
                  >
                    Продолжить регистрацию заказчика
                  </a>
                </div>
              ) : (
                <div className="mt-6">
                  <p className="max-w-sm font-display text-2xl font-medium leading-snug md:text-3xl">
                    Передадим маршрут диспетчеру и сохраним запрос
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-white/55">
                    Цена появится только после расчёта по согласованному тарифу — случайные и
                    демонстрационные суммы не используются.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
