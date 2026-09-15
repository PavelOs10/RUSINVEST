"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  FileText,
  Paperclip,
  Plus,
  Search,
  Send,
  Truck,
} from "lucide-react";
import { Badge, Button, EmptyState, LoadingSpinner, Tabs, Textarea } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatCurrency, formatDate, formatDateTime, cn } from "@/lib/utils";
import {
  LEASING_APP_STATUSES,
  LEASING_APP_TABS,
  LEASING_COMPARE_FIELDS,
  leasingAppStatusMeta,
  leasingDocStatusLabel,
  type LeasingAppTab,
  type SerializedLeasingApplication,
  type SerializedLeasingQuote,
} from "@/lib/leasing-apps";
import { LeasingOwnVehicleDialog } from "./leasing-own-vehicle-dialog";

function money(v: number | null | undefined) {
  if (v == null) return "—";
  return formatCurrency(v);
}

function moneyMonth(v: number | null | undefined) {
  if (v == null) return "—";
  return `${new Intl.NumberFormat("ru-RU").format(Math.round(v))} ₽/мес.`;
}

function pct(v: number | null | undefined) {
  if (v == null) return "—";
  return `${v}%`;
}

function compareValue(quote: SerializedLeasingQuote, key: string, kind: string) {
  const raw = quote[key as keyof SerializedLeasingQuote];
  if (raw == null || raw === "") return "—";
  if (kind === "money") return money(Number(raw));
  if (kind === "pct") return pct(Number(raw));
  if (kind === "months") return `${raw} мес.`;
  if (kind === "days") return `${raw} дн.`;
  return String(raw);
}

function fileUrl(appId: string, kind: "document" | "message" | "dealer", fileId?: string, inline = true) {
  const p = new URLSearchParams({ kind, inline: inline ? "1" : "0" });
  if (fileId) p.set("fileId", fileId);
  return `/api/leasing-applications/${appId}/files?${p}`;
}

export function FinancingLeasingAppsPage(props: {
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <LeasingAppsCabinet {...props} />
    </Suspense>
  );
}

function LeasingAppsCabinet({
  companyName,
  fullName,
  phone,
  email,
}: {
  companyName: string;
  fullName: string;
  phone: string;
  email: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("id") || "";
  const wantCreate = searchParams.get("create") === "own";

  const [items, setItems] = useState<SerializedLeasingApplication[] | null>(null);
  const [tab, setTab] = useState<LeasingAppTab>("active");
  const [query, setQuery] = useState("");
  const [statusChip, setStatusChip] = useState("");
  const [ownOpen, setOwnOpen] = useState(wantCreate);
  const [visible, setVisible] = useState(8);

  const load = useCallback(async () => {
    const res = await fetch("/api/leasing-applications");
    const json = await res.json();
    setItems(res.ok ? json.applications || [] : []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (wantCreate) setOwnOpen(true);
  }, [wantCreate]);

  function setSelected(id: string | null) {
    const qs = id ? `id=${encodeURIComponent(id)}` : "";
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const filtered = useMemo(() => {
    const list = items || [];
    const q = query.trim().toLowerCase();
    return list.filter((a) => {
      if (a.tab !== tab) return false;
      if (statusChip && a.status !== statusChip) return false;
      if (!q) return true;
      const hay = [a.number, a.vehicleTitle, a.vehicleBrand, a.vehicleModel, a.vehicleSku]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, tab, query, statusChip]);

  const selected = filtered.find((a) => a.id === selectedId) || filtered[0] || null;
  const selectedInTab = (items || []).some((a) => a.id === selectedId && a.tab === tab);
  const firstId = filtered[0]?.id;

  useEffect(() => {
    if (!firstId) return;
    if (selectedInTab) return;
    setSelected(firstId);
  }, [firstId, selectedInTab]);

  const chipCounts = useMemo(() => {
    const active = (items || []).filter((a) => a.tab === "active");
    return LEASING_APP_STATUSES.filter((s) => s.tab === "active").map((s) => ({
      ...s,
      count: active.filter((a) => a.status === s.value).length,
    }));
  }, [items]);

  const shown = filtered.slice(0, visible);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Заявки на лизинг</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Отслеживайте каждую лизинговую сделку: предложения, документы и общение с менеджером — в одном месте.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setOwnOpen(true)}>
            <FileText size={16} /> Своя техника / КП дилера
          </Button>
          <Button onClick={() => router.push("/carrier/financing/leasing")}>
            <Plus size={16} /> Выбрать технику из каталога
          </Button>
        </div>
      </div>

      {items === null ? (
        <LoadingSpinner />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface">
          <EmptyState
            title="У вас пока нет заявок на лизинг"
            description="Выберите технику из каталога «Авто в лизинг» — параметры подставятся сами. Или оформите заявку на свою технику и приложите КП дилера."
            icon={<Truck className="h-10 w-10 text-brand/50" />}
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button onClick={() => router.push("/carrier/financing/leasing")}>
                  Выбрать технику из каталога
                </Button>
                <Button variant="outline" onClick={() => setOwnOpen(true)}>
                  Оформить заявку на свою технику / предложение дилера
                </Button>
              </div>
            }
          />
        </div>
      ) : (
        <div className="grid items-start gap-4 xl:grid-cols-[minmax(320px,380px)_minmax(0,1fr)]">
          <aside className="rounded-2xl border border-border bg-surface">
            <div className="px-3 pt-2">
              <Tabs
                tabs={LEASING_APP_TABS.map((t) => ({
                  id: t.id,
                  label: t.label,
                  count: (items || []).filter((a) => a.tab === t.id).length,
                }))}
                active={tab}
                onChange={(id) => {
                  setTab(id as LeasingAppTab);
                  setStatusChip("");
                  setVisible(8);
                }}
              />
            </div>
            <div className="space-y-3 px-3 pb-3">
              <div className="relative">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Номер, марка, модель"
                  className="w-full rounded-xl border border-border bg-background py-2 pl-9 pr-3 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15"
                />
              </div>
              {tab === "active" && (
                <div className="flex flex-wrap gap-1.5">
                  {chipCounts.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setStatusChip((prev) => (prev === c.value ? "" : c.value))}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-medium transition",
                        statusChip === c.value
                          ? "border-sky-400 bg-sky-50 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200"
                          : c.count === 0
                            ? "border-border/70 text-muted-foreground/70"
                            : "border-border text-muted-foreground hover:border-brand/30 hover:text-foreground"
                      )}
                    >
                      {c.label} ({c.count})
                    </button>
                  ))}
                </div>
              )}
              {shown.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm text-muted-foreground">В этом разделе заявок нет</p>
              ) : (
                <div className="space-y-2">
                  {shown.map((a) => {
                    const active = selected?.id === a.id;
                    return (
                      <button
                        key={a.id}
                        type="button"
                        onClick={() => setSelected(a.id)}
                        className={cn(
                          "w-full rounded-2xl border p-3 text-left transition",
                          active
                            ? "border-sky-400 bg-sky-50/70 shadow-sm dark:bg-sky-500/10"
                            : "border-border hover:border-brand/30 hover:bg-surface-hover"
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={cn(
                              "mt-1 h-2.5 w-2.5 shrink-0 rounded-full",
                              active ? "bg-sky-500" : "bg-border"
                            )}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold">{a.number}</span>
                              <Badge status={leasingAppStatusMeta(a.status).tone} label={a.statusLabel} />
                            </div>
                            <p className="mt-1 truncate text-sm font-medium">{a.vehicleTitle}</p>
                            <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              <span>Стоимость: {money(a.vehiclePrice)}</span>
                              <span>
                                Аванс: {pct(a.advancePct)}
                                {a.vehiclePrice != null && a.advancePct != null
                                  ? ` (${money((a.vehiclePrice * a.advancePct) / 100)})`
                                  : ""}
                              </span>
                              <span>Срок: {a.termMonths ? `${a.termMonths} мес.` : "—"}</span>
                              <span>Платёж: {moneyMonth(a.desiredPayment)}</span>
                            </div>
                            <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                              <span>{formatDate(a.createdAt)}</span>
                              <span className={a.quotesCount ? "font-medium text-sky-700 dark:text-sky-300" : ""}>
                                {a.quotesCount
                                  ? `${a.quotesCount} ${a.quotesCount === 1 ? "предложение" : "предл."}`
                                  : "Нет предложений"}
                              </span>
                            </div>
                          </div>
                          {a.vehicleImageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={a.vehicleImageUrl}
                              alt=""
                              className="h-14 w-16 shrink-0 rounded-lg object-cover"
                            />
                          ) : (
                            <div className="flex h-14 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-hover">
                              <Truck size={16} className="text-muted-foreground" />
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="px-1 text-[11px] text-muted-foreground">
                Показано {shown.length} из {filtered.length} заявок
              </p>
              {filtered.length > visible && (
                <Button variant="secondary" className="w-full" onClick={() => setVisible((v) => v + 8)}>
                  Показать ещё
                </Button>
              )}
            </div>
          </aside>

          <DealCabinet
            app={selected}
            onRefresh={load}
            companyName={companyName}
          />
        </div>
      )}

      <LeasingOwnVehicleDialog
        open={ownOpen}
        onClose={() => {
          setOwnOpen(false);
          const next = new URLSearchParams(searchParams.toString());
          next.delete("create");
          const qs = next.toString();
          router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        }}
        onCreated={(id) => {
          void load().then(() => setSelected(id));
        }}
        companyName={companyName}
        fullName={fullName}
        phone={phone}
        email={email}
      />
    </div>
  );
}

function DealCabinet({
  app,
  onRefresh,
  companyName,
}: {
  app: SerializedLeasingApplication | null;
  onRefresh: () => Promise<void> | void;
  companyName: string;
}) {
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  const [quoteDetails, setQuoteDetails] = useState<SerializedLeasingQuote | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [msgFile, setMsgFile] = useState<File | null>(null);
  const [msgError, setMsgError] = useState("");
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    setCompareIds([]);
    setQuoteDetails(null);
    setMsg("");
    setMsgFile(null);
    setMsgError("");
  }, [app?.id]);

  if (!app) {
    return (
      <div className="flex min-h-[480px] items-center justify-center rounded-2xl border border-dashed border-border bg-surface px-6 text-center text-sm text-muted-foreground">
        Выберите заявку слева, чтобы открыть кабинет сделки
      </div>
    );
  }
  const deal = app;

  async function selectQuote(quoteId: string) {
    setBusy(quoteId);
    const res = await fetch(`/api/leasing-applications/${deal.id}/quotes/${quoteId}/select`, { method: "POST" });
    setBusy("");
    if (res.ok) await onRefresh();
    else alert((await res.json()).error || "Не удалось выбрать предложение");
  }

  async function uploadDoc(documentId: string, file: File) {
    const fd = new FormData();
    fd.set("documentId", documentId);
    fd.set("file", file);
    setBusy(documentId);
    const res = await fetch(`/api/leasing-applications/${deal.id}/documents`, { method: "POST", body: fd });
    setBusy("");
    if (res.ok) await onRefresh();
    else alert((await res.json()).error || "Не удалось загрузить документ");
  }

  async function sendMessage() {
    if (!msg.trim() && !msgFile) {
      setMsgError("Введите текст сообщения или прикрепите файл");
      return;
    }
    const fd = new FormData();
    fd.set("body", msg);
    if (msgFile) fd.set("file", msgFile);
    setBusy("msg");
    setMsgError("");
    try {
      const res = await fetch(`/api/leasing-applications/${deal.id}/messages`, { method: "POST", body: fd });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setMsgError(json?.error || "Не удалось отправить сообщение менеджеру. Попробуйте ещё раз.");
        return;
      }
      setMsg("");
      setMsgFile(null);
      await onRefresh();
    } catch {
      setMsgError("Нет связи с сервером. Сообщение не отправлено.");
    } finally {
      setBusy("");
    }
  }

  const lowestPay = Math.min(...app.quotes.map((q) => q.monthlyPayment), Number.POSITIVE_INFINITY);
  const missing = app.missingDocs;

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">
              {app.number} · {app.vehicleTitle}
            </h2>
            <Badge status={leasingAppStatusMeta(app.status).tone} label={app.statusLabel} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {app.sourceKind === "catalog" ? "Техника из каталога" : "Своя техника / КП дилера"}
            {app.vehicleSku ? ` · ${app.vehicleSku}` : ""}
            {app.city ? ` · ${app.city}` : ""}
            {` · ${companyName}`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Стоимость техники" value={money(app.vehiclePrice)} />
        <Stat
          label="Аванс"
          value={
            app.advancePct == null
              ? "—"
              : app.vehiclePrice != null
                ? `${pct(app.advancePct)} (${money((app.vehiclePrice * app.advancePct) / 100)})`
                : pct(app.advancePct)
          }
        />
        <Stat label="Срок" value={app.termMonths ? `${app.termMonths} мес.` : "—"} />
        <Stat label="Желаемый платёж" value={moneyMonth(app.desiredPayment)} accent />
      </div>

      <section>
        <h3 className="mb-3 text-sm font-semibold">Этапы сделки</h3>
        <ol className="flex gap-1 overflow-x-auto pb-1">
          {app.timeline.map((step, i) => (
            <li key={step.id} className="flex min-w-[7.5rem] flex-1 flex-col items-center">
              <div className="flex w-full items-center">
                <span
                  className={cn(
                    "h-0.5 flex-1",
                    i === 0 ? "bg-transparent" : step.state === "upcoming" ? "bg-border" : "bg-sky-400"
                  )}
                />
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-semibold",
                    step.state === "done" && "border-sky-500 bg-sky-500 text-white",
                    step.state === "current" && "border-sky-500 bg-white text-sky-700 ring-4 ring-sky-100 dark:bg-surface",
                    step.state === "upcoming" && "border-border bg-surface text-muted-foreground"
                  )}
                >
                  {step.state === "done" ? <Check size={12} /> : i + 1}
                </span>
                <span
                  className={cn(
                    "h-0.5 flex-1",
                    i === app.timeline.length - 1
                      ? "bg-transparent"
                      : step.state === "upcoming"
                        ? "bg-border"
                        : "bg-sky-400"
                  )}
                />
              </div>
              <p
                className={cn(
                  "mt-2 text-center text-[11px] leading-tight",
                  step.state === "current" ? "font-semibold text-sky-800 dark:text-sky-200" : "text-muted-foreground"
                )}
              >
                {step.label}
              </p>
              <p className="mt-0.5 text-center text-[10px] text-muted-foreground">
                {step.occurredAt ? formatDate(step.occurredAt) : step.state === "current" ? "сейчас" : "—"}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {missing.length > 0 && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="font-medium">Нужны документы</p>
          <ul className="mt-1 list-disc pl-4 text-[13px]">
            {missing.map((d) => (
              <li key={d.id}>
                {d.title}
                {d.requestedNote ? ` — ${d.requestedNote}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Предложения лизинговых компаний</h3>
          <div className="flex gap-2">
            {app.quotes.length >= 2 && (
              <Button
                size="sm"
                variant="secondary"
                disabled={compareIds.length < 2}
                onClick={() => setCompareOpen(true)}
              >
                Сравнить{compareIds.length ? ` (${compareIds.length})` : ""}
              </Button>
            )}
          </div>
        </div>
        {app.quotes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">
            Подтверждённых предложений партнёров пока нет. Ориентировочный платёж из каталога не является условием
            сделки — цифры появятся здесь, когда менеджер РУСИНВЕСТ или партнёр передаст реальное предложение.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-border bg-surface-hover/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="w-8 px-3 py-2" />
                  <th className="px-3 py-2">Компания</th>
                  <th className="px-3 py-2">Аванс</th>
                  <th className="px-3 py-2">Срок</th>
                  <th className="px-3 py-2">Платёж</th>
                  <th className="px-3 py-2">Удорожание</th>
                  <th className="px-3 py-2">Выкуп</th>
                  <th className="px-3 py-2">Страхование</th>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody>
                {app.quotes.map((q) => {
                  const best = q.monthlyPayment === lowestPay;
                  return (
                    <tr key={q.id} className={cn("border-b border-border/60", q.isSelected && "bg-emerald-50/60 dark:bg-emerald-500/10")}>
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={compareIds.includes(q.id)}
                          onChange={(e) =>
                            setCompareIds((prev) =>
                              e.target.checked ? [...prev, q.id] : prev.filter((id) => id !== q.id)
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2 font-medium">
                        {q.partnerName}
                        {q.isSelected && <span className="ml-2 text-[11px] text-emerald-700">выбрано</span>}
                        {q.validUntil && (
                          <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                            до {formatDate(q.validUntil)}
                          </p>
                        )}
                        {q.extraConditions && (
                          <p className="mt-0.5 line-clamp-2 text-[11px] font-normal text-muted-foreground">
                            {q.extraConditions}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2">{pct(q.advancePct)}</td>
                      <td className="px-3 py-2">{q.termMonths} мес.</td>
                      <td className={cn("px-3 py-2 font-semibold", best && "text-emerald-700")}>
                        {moneyMonth(q.monthlyPayment)}
                      </td>
                      <td className="px-3 py-2">{pct(q.appreciationPct)}</td>
                      <td className="px-3 py-2">{money(q.buyoutPayment)}</td>
                      <td className="px-3 py-2">{money(q.insuranceAnnual)}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            className="text-xs text-sky-700 hover:underline"
                            onClick={() => setQuoteDetails(q)}
                          >
                            Подробнее
                          </button>
                          {!q.isSelected && app.tab === "active" && (
                            <Button size="sm" disabled={busy === q.id} onClick={() => void selectQuote(q.id)}>
                              Выбрать
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">Документы</h3>
          <span className="text-xs text-muted-foreground">
            {app.docsReady} из {app.docsTotal} в комплекте
          </span>
        </div>
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {app.documents.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
              <FileText size={16} className="text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{d.title}</p>
                <p className="text-[11px] text-muted-foreground">
                  {d.origin === "company" ? "Из профиля компании · повторно не запрашивается" : d.fileName || "Файл не приложен"}
                  {d.requiredByPartner ? " · запрошен партнёром" : ""}
                  {d.requestedNote && d.status === "required" ? ` · ${d.requestedNote}` : ""}
                </p>
              </div>
              <Badge
                status={
                  d.status === "accepted"
                    ? "approved"
                    : d.status === "under_review"
                      ? "under_review"
                      : d.status === "uploaded"
                        ? "uploaded"
                        : "docs_pending"
                }
                label={leasingDocStatusLabel(d.status)}
              />
              {d.hasFile && (
                <span className="flex gap-2 text-xs">
                  <a
                    className="text-sky-700 hover:underline"
                    href={fileUrl(app.id, "document", d.id, true)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Открыть
                  </a>
                  <a className="text-sky-700 hover:underline" href={fileUrl(app.id, "document", d.id, false)}>
                    Скачать
                  </a>
                </span>
              )}
              {(d.status === "required" || d.status === "uploaded" || d.status === "under_review") && (
                <>
                  <input
                    ref={(el) => {
                      fileInputs.current[d.id] = el;
                    }}
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadDoc(d.id, f);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    size="sm"
                    variant={d.status === "required" ? "primary" : "secondary"}
                    disabled={busy === d.id}
                    onClick={() => fileInputs.current[d.id]?.click()}
                  >
                    {d.status === "required" ? "Загрузить" : "Новая версия"}
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
        {app.hasDealerOffer && (
          <a
            className="inline-flex text-xs text-sky-700 hover:underline"
            href={fileUrl(app.id, "dealer", undefined, true)}
            target="_blank"
            rel="noreferrer"
          >
            Коммерческое предложение дилера: {app.dealerOfferFileName}
          </a>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Сообщение менеджеру</h3>
        <p className="rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs text-foreground">
          Переписка с менеджером РУСИНВЕСТ по этой заявке. Сообщения видит менеджер в карточке заявки.
        </p>
        <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-surface-hover/40 p-3">
          {app.messages.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Напишите менеджеру — ответ появится в этой ленте.
            </p>
          )}
          {app.messages.map((m) => (
            <div
              key={m.id}
              className={cn(
                "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                m.authorRole === "carrier"
                  ? "ml-auto bg-brand text-white"
                  : "bg-surface border border-border"
              )}
            >
              <p className="text-[11px] opacity-80">
                {m.authorName} · {formatDateTime(m.createdAt)}
              </p>
              <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
              {m.hasFile && (
                <a
                  className="mt-1 inline-flex items-center gap-1 text-[11px] underline"
                  href={fileUrl(app.id, "message", m.id, false)}
                >
                  <Paperclip size={12} /> {m.fileName}
                </a>
              )}
            </div>
          ))}
        </div>
        {app.tab === "active" && (
          <div className="flex items-end gap-2 pb-24">
            <div className="flex-1">
              <Textarea
                value={msg}
                onChange={(e) => {
                  setMsg(e.target.value);
                  if (msgError) setMsgError("");
                }}
                placeholder="Сообщение менеджеру РУСИНВЕСТ…"
                className="min-h-[72px]"
              />
            </div>
            <label className="mb-1 cursor-pointer rounded-xl border border-border p-2.5 text-muted-foreground hover:text-foreground">
              <Paperclip size={16} />
              <input
                type="file"
                className="hidden"
                onChange={(e) => setMsgFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <Button
              className="mb-1"
              disabled={busy === "msg"}
              aria-label="Отправить сообщение"
              onClick={() => void sendMessage()}
            >
              <Send size={16} />
            </Button>
          </div>
        )}
        {msgFile && <p className="text-xs text-muted-foreground">Вложение: {msgFile.name}</p>}
        {msgError && (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {msgError}
          </p>
        )}
      </section>

      <DialogModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        title="Сравнение предложений"
        width={820}
        footer={<Button onClick={() => setCompareOpen(false)}>Закрыть</Button>}
      >
        <div className="max-h-[70vh] overflow-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left">
                <th className="py-2 pr-3">Параметр</th>
                {app.quotes
                  .filter((q) => compareIds.includes(q.id))
                  .map((q) => (
                    <th key={q.id} className="py-2 pr-3">
                      {q.partnerName}
                    </th>
                  ))}
              </tr>
            </thead>
            <tbody>
              {LEASING_COMPARE_FIELDS.map((f) => (
                <tr key={f.key} className="border-b border-border/60">
                  <td className="py-2 pr-3 text-muted-foreground">{f.label}</td>
                  {app.quotes
                    .filter((q) => compareIds.includes(q.id))
                    .map((q) => (
                      <td key={q.id} className="py-2 pr-3 font-medium">
                        {compareValue(q, f.key, f.kind)}
                      </td>
                    ))}
                </tr>
              ))}
              <tr>
                <td className="py-2 pr-3 text-muted-foreground">Доп. условия</td>
                {app.quotes
                  .filter((q) => compareIds.includes(q.id))
                  .map((q) => (
                    <td key={q.id} className="py-2 pr-3 text-xs">
                      {q.extraConditions || "—"}
                    </td>
                  ))}
              </tr>
            </tbody>
          </table>
        </div>
      </DialogModal>

      <DialogModal
        open={!!quoteDetails}
        onClose={() => setQuoteDetails(null)}
        title={quoteDetails ? quoteDetails.partnerName : "Предложение"}
        width={480}
        footer={
          quoteDetails && app.tab === "active" && !quoteDetails.isSelected ? (
            <Button onClick={() => { void selectQuote(quoteDetails.id); setQuoteDetails(null); }}>
              Выбрать предложение
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setQuoteDetails(null)}>
              Закрыть
            </Button>
          )
        }
      >
        {quoteDetails && (
          <div className="space-y-2 text-sm">
            <p>
              Источник: {quoteDetails.sourceType === "partner_api" ? "API партнёра" : "Ввод сотрудника РУСИНВЕСТ"}
            </p>
            {quoteDetails.validUntil && <p>Действует до {formatDate(quoteDetails.validUntil)}</p>}
            <p>Аванс {pct(quoteDetails.advancePct)} · {quoteDetails.termMonths} мес.</p>
            <p>Платёж {moneyMonth(quoteDetails.monthlyPayment)}</p>
            <p>Всего выплат {money(quoteDetails.totalPayments)}</p>
            <p>Удорожание {pct(quoteDetails.appreciationPct)}</p>
            <p>Выкуп {money(quoteDetails.buyoutPayment)}</p>
            <p>Страхование {money(quoteDetails.insuranceAnnual)}</p>
            <p>Комиссии {money(quoteDetails.commissions)}</p>
            <p>Поручители: {quoteDetails.guarantors || "не указаны"}</p>
            <p>Одобрение: {quoteDetails.approvalDays ? `${quoteDetails.approvalDays} дн.` : "—"}</p>
            {quoteDetails.extraConditions && (
              <p className="rounded-xl bg-surface-hover p-3 text-xs">{quoteDetails.extraConditions}</p>
            )}
          </div>
        )}
      </DialogModal>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-surface-hover/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("text-sm font-semibold", accent && "text-brand")}>{value}</p>
    </div>
  );
}
