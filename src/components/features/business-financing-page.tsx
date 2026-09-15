"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  Activity,
  ChevronRight,
  FilePen,
  FileText,
  Fuel,
  Info,
  Landmark,
  RefreshCw,
  UserRound,
} from "lucide-react";
import { Button, Card, LoadingSpinner } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatCurrency, formatDateTime, cn } from "@/lib/utils";
import {
  BUSINESS_FINANCING_ALL_KIND_IDS,
  BUSINESS_FINANCING_DUPLICATE_WINDOW_MINUTES,
  BUSINESS_FINANCING_FORMATS,
  BUSINESS_FINANCING_PRODUCTS,
  DEFAULT_BUSINESS_FINANCING_FORMAT,
  calculateBusinessFinancing,
  financingFormatLabel,
  formatAmountPlain,
  formatAmountPreset,
  formatTermMonths,
  formatTermShort,
  getBusinessProduct,
  parseAmountInput,
  resolveBusinessPurpose,
  resolveFinancingFormat,
  type BusinessFinancingFormat,
  type BusinessFinancingKind,
  type BusinessFinancingPayload,
} from "@/lib/business-financing";
import { financingStageLabel, financingStageTone } from "@/lib/financing-status";

type AppRow = {
  id: string;
  kind: string;
  status: string;
  amount: number | null;
  termMonths: number | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
  adminComment: string | null;
  payloadJson: Partial<BusinessFinancingPayload> | null;
  createdAt: string;
  updatedAt: string;
};

type Partner = { id: string; name: string; logoUrl: string | null };

const PURPOSE_ICONS = {
  refresh: RefreshCw,
  landmark: Landmark,
  activity: Activity,
  fuel: Fuel,
} as const;

const PROCESS_STEPS = [
  {
    icon: FilePen,
    title: "1. Заявка РУСИНВЕСТ",
    lines: ["Вы заполняете параметры", "и отправляете заявку"],
  },
  {
    icon: UserRound,
    title: "2. Рассмотрение партнёром",
    lines: ["Партнёр анализирует заявку", "и оценивает возможности"],
  },
  {
    icon: FileText,
    title: "3. Предложение и договор",
    lines: ["Партнёр предлагает условия", "и оформляет договор"],
  },
];

const STAGE_TONE_CLASS: Record<string, string> = {
  new: "border-border bg-surface-hover text-muted-foreground",
  progress: "border-brand/25 bg-brand/10 text-brand",
  success: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  danger: "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300",
  muted: "border-border bg-surface-hover text-muted-foreground",
};

const FIELD_CLASS =
  "w-full rounded-xl border border-border bg-surface px-4 py-2.5 text-sm text-foreground shadow-sm transition-colors focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15";

const CHOICE_CLASS = "rounded-xl border text-sm font-medium transition-colors";
const CHOICE_ACTIVE = "border-brand bg-surface-hover text-brand";
const CHOICE_IDLE = "border-border bg-surface text-foreground hover:bg-surface-hover";

function StageBadge({ status, stage }: { status: string; stage?: string | null }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        STAGE_TONE_CLASS[financingStageTone(status, stage)]
      )}
    >
      {financingStageLabel(status, stage)}
    </span>
  );
}

const TIME_FORMAT = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  hour: "2-digit",
  minute: "2-digit",
});
const DAY_FORMAT = new Intl.DateTimeFormat("ru-RU", {
  timeZone: "Europe/Moscow",
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

/** «Сегодня, 13:45» / «Вчера, 09:10» / полная дата */
function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const today = new Date();
  const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
  const day = DAY_FORMAT.format(date);
  if (day === DAY_FORMAT.format(today)) return `Сегодня, ${TIME_FORMAT.format(date)}`;
  if (day === DAY_FORMAT.format(yesterday)) return `Вчера, ${TIME_FORMAT.format(date)}`;
  return formatDateTime(value);
}

function appNumber(app: AppRow): string {
  return app.payloadJson?.applicationNumber || app.id.slice(0, 8).toUpperCase();
}

function appPurposeLabel(app: AppRow): string {
  return getBusinessProduct(app.kind)?.label || app.payloadJson?.productLabel || app.kind;
}

export function BusinessFinancingPage({
  companyName,
  inn,
  fullName,
  phone,
  email,
}: {
  companyName: string;
  inn: string | null;
  fullName: string;
  role: string;
  phone: string;
  email: string;
}) {
  const [purposeId, setPurposeId] = useState<BusinessFinancingKind>("working_capital");
  const product = getBusinessProduct(purposeId) ?? BUSINESS_FINANCING_PRODUCTS[0];

  const [amount, setAmount] = useState(product.defaultAmount);
  const [amountDraft, setAmountDraft] = useState(formatAmountPlain(product.defaultAmount));
  const [termMonths, setTermMonths] = useState(product.defaultTermMonths);
  const [format, setFormat] = useState<BusinessFinancingFormat>(DEFAULT_BUSINESS_FINANCING_FORMAT);

  const [apps, setApps] = useState<AppRow[] | null>(null);
  const [partners, setPartners] = useState<Partner[] | null>(null);

  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [viewApp, setViewApp] = useState<AppRow | null>(null);

  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [duplicateWarning, setDuplicateWarning] = useState("");
  const [sentApp, setSentApp] = useState<AppRow | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const result = useMemo(
    () => calculateBusinessFinancing({ productId: purposeId, amount, termMonths, format }),
    [purposeId, amount, termMonths, format]
  );
  const quote = result.ok ? result.quote : null;

  const loadApps = useCallback(async () => {
    const kinds = BUSINESS_FINANCING_ALL_KIND_IDS.join(",");
    const res = await fetch(`/api/financing-applications?kinds=${encodeURIComponent(kinds)}`);
    const json = await res.json();
    setApps(res.ok ? json.applications || [] : []);
  }, []);

  useEffect(() => {
    void loadApps();
  }, [loadApps]);

  useEffect(() => {
    void fetch("/api/financing-partners")
      .then((res) => res.json())
      .then((json) => setPartners(Array.isArray(json.partners) ? json.partners : []))
      .catch(() => setPartners([]));
  }, []);

  const activePartners = partners ?? [];
  const hasPartnerRoute = activePartners.length > 0;
  const submitLabel = hasPartnerRoute ? "Подать заявку" : "Оставить предварительный запрос";

  /** Похожая заявка за последние 10 минут — предупреждаем и блокируем отправку */
  function findRecentDuplicate(): AppRow | null {
    if (!quote || !apps) return null;
    const windowStart = Date.now() - BUSINESS_FINANCING_DUPLICATE_WINDOW_MINUTES * 60 * 1000;
    return (
      apps.find((a) => {
        if (new Date(a.createdAt).getTime() < windowStart) return false;
        if (resolveBusinessPurpose(a.kind) !== quote.productId) return false;
        if (a.termMonths !== quote.termMonths) return false;
        if (a.amount !== quote.amount) return false;
        return resolveFinancingFormat(a.kind, a.payloadJson) === quote.format;
      }) ?? null
    );
  }

  function changeAmount(raw: string) {
    const parsed = parseAmountInput(raw);
    if (parsed == null) {
      setAmount(0);
      setAmountDraft("");
      return;
    }
    const next = Math.min(parsed, product.maxAmount);
    setAmount(next);
    setAmountDraft(formatAmountPlain(next));
  }

  function openConfirm() {
    if (!result.ok) return;
    setError("");
    const duplicate = findRecentDuplicate();
    setDuplicateWarning(
      duplicate
        ? `Похожая заявка уже отправлена — ${appNumber(duplicate)}. Дождитесь ответа или измените параметры.`
        : ""
    );
    setConsent(false);
    setSentApp(null);
    setIdempotencyKey(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`
    );
    setConfirmOpen(true);
  }

  async function submit() {
    if (!quote) return;
    if (!consent) {
      setError("Необходимо согласие на передачу заявки финансовым партнёрам");
      return;
    }
    setError("");
    setSaving(true);
    const res = await fetch("/api/financing-applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: quote.productId,
        financingFormat: quote.format,
        amount: quote.amount,
        termMonths: quote.termMonths,
        contactName: fullName,
        contactPhone: phone,
        contactEmail: email,
        consentPersonal: true,
        consentPartnerTransfer: true,
        idempotencyKey,
        partners: activePartners.map((p) => ({ id: p.id, name: p.name })),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (!res.ok) {
      if (json.code === "duplicate") setDuplicateWarning(json.error);
      else setError(json.error || "Не удалось отправить заявку");
      return;
    }
    const created = json.application as AppRow;
    setSentApp(created);
    // Журнал обновляем локально, без перезагрузки списка
    setApps((prev) => [created, ...(prev ?? []).filter((a) => a.id !== created.id)]);
  }

  const rateText = quote?.rateUnknown
    ? "Ставка уточняется после рассмотрения"
    : quote
      ? `${quote.annualRatePercent}% годовых`
      : "—";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <Image
            src="/logos/logo-mark.png"
            alt="РУСИНВЕСТ"
            width={40}
            height={40}
            className="mt-0.5 h-10 w-10 shrink-0 object-contain"
          />
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              Финансирование для перевозчиков
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Предварительный расчёт и заявки финансовым партнёрам
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* Блок 1. Параметры */}
        <Card>
          <h2 className="text-base font-semibold">Параметры финансирования</h2>

          <div className="mt-4 space-y-4">
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Сумма финансирования</p>
              <div className="relative">
                <input
                  inputMode="numeric"
                  value={amountDraft}
                  onChange={(e) => changeAmount(e.target.value)}
                  className={cn(FIELD_CLASS, "pr-10 font-semibold")}
                  aria-label="Сумма финансирования, рубли"
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                  ₽
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">
                {product.amountPresets.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmount(preset);
                      setAmountDraft(formatAmountPlain(preset));
                    }}
                    className={cn(
                      CHOICE_CLASS,
                      "px-2 py-2",
                      amount === preset ? CHOICE_ACTIVE : CHOICE_IDLE
                    )}
                  >
                    {formatAmountPreset(preset)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Срок финансирования</p>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                {product.termMonths.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTermMonths(m)}
                    className={cn(
                      CHOICE_CLASS,
                      "px-2 py-2",
                      termMonths === m ? CHOICE_ACTIVE : CHOICE_IDLE
                    )}
                  >
                    {formatTermMonths(m)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Цель финансирования</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BUSINESS_FINANCING_PRODUCTS.map((item) => {
                  const Icon = PURPOSE_ICONS[item.icon];
                  const active = item.id === purposeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPurposeId(item.id)}
                      title={item.shortDescription}
                      className={cn(
                        CHOICE_CLASS,
                        "flex min-h-[72px] flex-col items-center justify-center gap-1.5 px-2 py-2.5 text-center text-xs leading-tight",
                        active ? CHOICE_ACTIVE : CHOICE_IDLE
                      )}
                    >
                      <Icon size={18} strokeWidth={1.75} />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <label
                htmlFor="financing-format"
                className="w-24 shrink-0 text-xs font-medium text-muted-foreground"
              >
                Формат
              </label>
              <select
                id="financing-format"
                value={format}
                onChange={(e) => setFormat(e.target.value as BusinessFinancingFormat)}
                className={FIELD_CLASS}
              >
                {BUSINESS_FINANCING_FORMATS.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </Card>

        {/* Блок 2. Расчёт */}
        <Card className="flex flex-col">
          <h2 className="text-base font-semibold">Предварительный расчёт</h2>

          {!result.ok ? (
            <p className="mt-4 text-sm text-red-600">{result.message}</p>
          ) : (
            <div className="mt-3 flex flex-1 flex-col">
              <dl className="text-sm">
                <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2">
                  <dt className="text-muted-foreground">Сумма</dt>
                  <dd className="font-semibold">{formatCurrency(quote!.amount)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2">
                  <dt className="text-muted-foreground">Срок</dt>
                  <dd className="font-semibold">{formatTermMonths(quote!.termMonths)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2">
                  <dt className="text-muted-foreground">Ориентировочная ставка</dt>
                  <dd className={cn("font-semibold", quote!.rateUnknown && "text-muted-foreground")}>
                    {rateText}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 border-b border-border/60 py-2">
                  <dt className="text-muted-foreground">Ежемесячный платёж</dt>
                  <dd className="font-semibold">
                    {quote!.monthlyPayment != null ? (
                      formatCurrency(quote!.monthlyPayment)
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-3 pt-3">
                  <dt className="text-muted-foreground">Общая сумма к возврату</dt>
                  <dd className="text-lg font-bold text-brand">
                    {quote!.totalRepay != null ? (
                      formatCurrency(quote!.totalRepay)
                    ) : (
                      <span className="text-base font-semibold text-muted-foreground">—</span>
                    )}
                  </dd>
                </div>
              </dl>

              {quote!.schedule.length > 0 && (
                <button
                  type="button"
                  onClick={() => setScheduleOpen(true)}
                  className="mt-2 inline-flex w-fit items-center gap-1.5 text-sm font-medium text-brand hover:underline"
                >
                  <FileText size={14} /> График платежей
                </button>
              )}

              <div className="mt-4 flex items-start gap-2 rounded-xl border border-border bg-surface-hover/60 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
                <Info size={14} className="mt-0.5 shrink-0" />
                <span>
                  Расчёт предварительный. Итоговые условия определяет финансовый партнёр после
                  рассмотрения заявки.
                </span>
              </div>

              <Button className="mt-4 w-full" onClick={openConfirm}>
                {submitLabel}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* Блок 3. Порядок */}
      <Card>
        <div className="grid items-center gap-4 md:grid-cols-[1fr_auto_1fr_auto_1fr]">
          {PROCESS_STEPS.map((step, i) => (
            <div key={step.title} className="contents">
              {i > 0 && (
                <ChevronRight
                  size={18}
                  className="mx-auto hidden shrink-0 text-muted-foreground/60 md:block"
                />
              )}
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-hover text-muted-foreground">
                  <step.icon size={20} strokeWidth={1.75} />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">{step.title}</p>
                  <p className="text-xs leading-snug text-muted-foreground">
                    {step.lines[0]}
                    <br />
                    {step.lines[1]}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
        <p className="mt-4 flex items-center justify-center gap-1.5 border-t border-border/60 pt-3 text-center text-xs text-muted-foreground">
          <Info size={13} className="shrink-0" />
          РУСИНВЕСТ не является кредитором и передаёт заявку выбранному финансовому партнёру только с
          согласия пользователя.
        </p>
      </Card>

      {/* Блок 4. Мои заявки */}
      <Card noPadding>
        <h2 className="px-6 pb-3 pt-5 text-base font-semibold">Мои заявки</h2>
        {apps === null ? (
          <LoadingSpinner />
        ) : apps.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">
            Заявок пока нет. Отправьте заявку — она появится здесь со статусом «Новая».
          </p>
        ) : (
          <div className="overflow-x-auto pb-2">
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="border-y border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="px-6 py-2.5 font-medium">Номер</th>
                  <th className="px-3 py-2.5 font-medium">Дата</th>
                  <th className="px-3 py-2.5 font-medium">Цель</th>
                  <th className="px-3 py-2.5 font-medium">Сумма</th>
                  <th className="px-3 py-2.5 font-medium">Срок</th>
                  <th className="px-3 py-2.5 font-medium">Этап</th>
                  <th className="px-3 py-2.5 font-medium">Последнее обновление</th>
                  <th className="px-6 py-2.5 font-medium">Действие</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id} className="border-b border-border/50 last:border-0">
                    <td className="px-6 py-3 font-medium">{appNumber(a)}</td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">
                      {formatDateTime(a.createdAt)}
                    </td>
                    <td className="px-3 py-3">{appPurposeLabel(a)}</td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {a.amount != null ? formatCurrency(a.amount) : "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {a.termMonths ? formatTermShort(a.termMonths) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <StageBadge status={a.status} stage={a.payloadJson?.stage} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-muted-foreground">
                      {formatUpdatedAt(a.updatedAt || a.createdAt)}
                    </td>
                    <td className="px-6 py-3">
                      <button
                        type="button"
                        onClick={() => setViewApp(a)}
                        className="text-sm font-medium text-brand hover:underline"
                      >
                        Открыть
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Блок 5. Партнёры */}
      <Card>
        <h2 className="mb-3 text-base font-semibold">Финансовые партнёры</h2>
        {partners === null ? (
          <LoadingSpinner />
        ) : activePartners.length === 0 ? (
          <p className="text-sm text-muted-foreground">Финансовые партнёры подключаются</p>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
            {activePartners.map((partner) => (
              <div
                key={partner.id}
                className="flex min-h-[64px] items-center justify-center gap-2 rounded-xl border border-border bg-white px-3 py-3 text-center dark:bg-surface"
              >
                {partner.logoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={partner.logoUrl}
                    alt={partner.name}
                    className="max-h-9 max-w-full object-contain"
                  />
                ) : (
                  <span className="text-sm font-semibold">{partner.name}</span>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      <DialogModal
        open={scheduleOpen}
        onClose={() => setScheduleOpen(false)}
        title="График платежей"
        width={720}
        footer={
          <Button variant="secondary" onClick={() => setScheduleOpen(false)}>
            Закрыть
          </Button>
        }
      >
        {quote && (
          <>
            <div className="max-h-[55vh] overflow-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                    <th className="py-2 pr-3 font-medium">№</th>
                    <th className="py-2 pr-3 font-medium">Основной долг</th>
                    <th className="py-2 pr-3 font-medium">Проценты</th>
                    <th className="py-2 pr-3 font-medium">Сумма</th>
                    <th className="py-2 font-medium">Остаток</th>
                  </tr>
                </thead>
                <tbody>
                  {quote.schedule.map((row) => (
                    <tr key={row.period} className="border-b border-border/50 last:border-0">
                      <td className="py-2 pr-3">{row.period}</td>
                      <td className="py-2 pr-3">{formatCurrency(row.principal)}</td>
                      <td className="py-2 pr-3">{formatCurrency(row.interest)}</td>
                      <td className="py-2 pr-3 font-medium">{formatCurrency(row.payment)}</td>
                      <td className="py-2">{formatCurrency(row.remaining)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              График предварительный: рассчитан по аннуитетной схеме и может измениться после
              рассмотрения заявки финансовым партнёром.
            </p>
          </>
        )}
      </DialogModal>

      <DialogModal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={sentApp ? "Заявка отправлена" : "Подтверждение заявки"}
        width={560}
        footer={
          sentApp ? (
            <Button onClick={() => setConfirmOpen(false)}>Готово</Button>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
                Отмена
              </Button>
              <Button onClick={submit} disabled={saving || !consent || !!duplicateWarning}>
                {saving ? "Отправка…" : submitLabel}
              </Button>
            </>
          )
        }
      >
        {sentApp ? (
          <div className="space-y-2 text-sm">
            <p>
              Номер заявки: <span className="font-bold">{appNumber(sentApp)}</span>
            </p>
            <p className="flex items-center gap-2">
              Статус: <StageBadge status={sentApp.status} stage={sentApp.payloadJson?.stage} />
            </p>
            <p className="text-muted-foreground">
              Заявка появилась в списке «Мои заявки». Итоговые условия определяет финансовый партнёр
              после рассмотрения.
            </p>
          </div>
        ) : (
          quote && (
            <div className="space-y-3 text-sm">
              <dl className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="text-xs text-muted-foreground">Организация</dt>
                  <dd className="font-medium">{companyName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">ИНН</dt>
                  <dd className="font-medium">{inn || "не указан"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Контактное лицо</dt>
                  <dd className="font-medium">{fullName}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Телефон</dt>
                  <dd className="font-medium">{phone || "не указан"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">E-mail</dt>
                  <dd className="truncate font-medium">{email || "не указан"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Сумма</dt>
                  <dd className="font-medium">{formatCurrency(quote.amount)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Срок</dt>
                  <dd className="font-medium">{formatTermMonths(quote.termMonths)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Цель</dt>
                  <dd className="font-medium">{quote.productLabel}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Формат</dt>
                  <dd className="font-medium">{quote.formatLabel}</dd>
                </div>
              </dl>

              <div className="rounded-xl border border-border bg-surface-hover/60 px-3 py-2.5 text-xs">
                <p className="font-medium text-foreground">Расчёт</p>
                <p className="mt-1 text-muted-foreground">
                  Ставка: {rateText}
                  {quote.monthlyPayment != null && (
                    <> · платёж {formatCurrency(quote.monthlyPayment)}/мес</>
                  )}
                  {quote.totalRepay != null && <> · к возврату {formatCurrency(quote.totalRepay)}</>}
                </p>
              </div>

              <div>
                <p className="text-xs text-muted-foreground">Заявка будет передана</p>
                {hasPartnerRoute ? (
                  <p className="font-medium">{activePartners.map((p) => p.name).join(", ")}</p>
                ) : (
                  <p className="text-muted-foreground">
                    Финансовые партнёры подключаются. Запрос примет РУСИНВЕСТ и передаст партнёру
                    после подключения — с вашего согласия.
                  </p>
                )}
              </div>

              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  Согласен на передачу заявки и данных организации выбранным финансовым партнёрам для
                  рассмотрения.
                </span>
              </label>

              {duplicateWarning && (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                  {duplicateWarning}
                </p>
              )}
              {error && <p className="text-sm text-red-600">{error}</p>}
            </div>
          )
        )}
      </DialogModal>

      <DialogModal
        open={!!viewApp}
        onClose={() => setViewApp(null)}
        title="Заявка на финансирование"
        width={560}
        footer={
          <Button variant="secondary" onClick={() => setViewApp(null)}>
            Закрыть
          </Button>
        }
      >
        {viewApp && (
          <div className="space-y-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">{appNumber(viewApp)}</p>
              <StageBadge status={viewApp.status} stage={viewApp.payloadJson?.stage} />
            </div>
            <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-border p-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Дата</dt>
                <dd className="font-medium">{formatDateTime(viewApp.createdAt)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Цель</dt>
                <dd className="font-medium">{appPurposeLabel(viewApp)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Формат</dt>
                <dd className="font-medium">
                  {financingFormatLabel(resolveFinancingFormat(viewApp.kind, viewApp.payloadJson))}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Сумма</dt>
                <dd className="font-medium">
                  {viewApp.amount != null ? formatCurrency(viewApp.amount) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Срок</dt>
                <dd className="font-medium">
                  {viewApp.termMonths ? formatTermMonths(viewApp.termMonths) : "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Ставка</dt>
                <dd className="font-medium">
                  {viewApp.payloadJson?.annualRatePercent != null
                    ? `${viewApp.payloadJson.annualRatePercent}% годовых`
                    : "уточняется"}
                </dd>
              </div>
              {viewApp.payloadJson?.monthlyPayment != null && (
                <div>
                  <dt className="text-xs text-muted-foreground">Платёж (расчёт)</dt>
                  <dd className="font-medium">{formatCurrency(viewApp.payloadJson.monthlyPayment)}</dd>
                </div>
              )}
              {viewApp.payloadJson?.totalRepay != null && (
                <div>
                  <dt className="text-xs text-muted-foreground">К возврату (расчёт)</dt>
                  <dd className="font-medium">{formatCurrency(viewApp.payloadJson.totalRepay)}</dd>
                </div>
              )}
            </dl>

            <div>
              <p className="text-xs text-muted-foreground">Финансовый партнёр</p>
              <p>
                {viewApp.payloadJson?.partnerNames?.length
                  ? viewApp.payloadJson.partnerNames.join(", ")
                  : "Партнёр ещё не назначен"}
              </p>
            </div>

            {!!viewApp.payloadJson?.history?.length && (
              <div>
                <p className="mb-1.5 text-xs text-muted-foreground">История</p>
                <ul className="space-y-1.5">
                  {viewApp.payloadJson.history.map((entry, i) => (
                    <li key={`${entry.at}-${i}`} className="flex flex-wrap gap-x-2 text-xs">
                      <span className="text-muted-foreground">{formatDateTime(entry.at)}</span>
                      <span className="font-medium">{entry.label}</span>
                      {entry.comment && <span className="text-muted-foreground">— {entry.comment}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {viewApp.notes && (
              <div>
                <p className="text-xs text-muted-foreground">Комментарий к заявке</p>
                <p className="whitespace-pre-wrap">{viewApp.notes}</p>
              </div>
            )}
            {viewApp.adminComment && (
              <div className="rounded-xl border border-brand/25 bg-brand/5 p-3">
                <p className="text-xs text-muted-foreground">Комментарий РУСИНВЕСТ</p>
                <p className="whitespace-pre-wrap">{viewApp.adminComment}</p>
              </div>
            )}
          </div>
        )}
      </DialogModal>
    </div>
  );
}
