"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Paperclip, Send } from "lucide-react";
import { Button, Card, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { cn, formatCurrency, formatDateTime } from "@/lib/utils";
import {
  LEASING_APP_STATUSES,
  leasingAppStatusLabel,
  type SerializedLeasingApplication,
} from "@/lib/leasing-apps";

const LEASING_PARTNER_BRANDS = [
  "Газпромбанк Лизинг",
  "Альфа-Лизинг",
  "Европлан",
  "СберЛизинг",
  "Совкомбанк Лизинг",
  "ВТБ Лизинг",
  "Балтийский лизинг",
  "КОНТРОЛ Лизинг",
  "Восток-Лизинг",
  "КАМАЗ-ЛИЗИНГ",
  "Интерлизинг",
  "РЕСО-Лизинг",
] as const;

type PartnerOption = {
  id: string;
  brand: string;
  name: string;
};

const emptyQuote = {
  partnerId: "",
  partnerName: "",
  sourceType: "manual",
  advancePct: "20",
  termMonths: "48",
  monthlyPayment: "",
  totalPayments: "",
  appreciationPct: "",
  buyoutPayment: "",
  insuranceAnnual: "",
  commissions: "",
  guarantors: "",
  approvalDays: "",
  extraConditions: "",
  validUntil: "",
  externalId: "",
};

export function AdminLeasingApplicationsPage() {
  const searchParams = useSearchParams();
  const [items, setItems] = useState<SerializedLeasingApplication[] | null>(null);
  const [selectedId, setSelectedId] = useState(searchParams.get("id") || "");
  const [quote, setQuote] = useState(emptyQuote);
  const [docTitle, setDocTitle] = useState("");
  const [docNote, setDocNote] = useState("");
  const [msg, setMsg] = useState("");
  const [msgFile, setMsgFile] = useState<File | null>(null);
  const [msgError, setMsgError] = useState("");
  const [status, setStatus] = useState("");
  const [saving, setSaving] = useState("");
  const [partners, setPartners] = useState<PartnerOption[]>([]);

  const load = useCallback(async () => {
    const res = await fetch("/api/leasing-applications?admin=1");
    const json = await res.json();
    setItems(res.ok ? json.applications || [] : []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void (async () => {
      const res = await fetch("/api/leasing-partners");
      const json = await res.json();
      const rows = (json.partners || []) as Array<{ id: string; brand?: string | null; name: string; isActive?: boolean }>;
      const active = rows
        .filter((p) => p.isActive !== false)
        .map((p) => ({
          id: p.id,
          brand: p.brand || p.name,
          name: p.name,
        }))
        .sort((a, b) => {
          const ia = LEASING_PARTNER_BRANDS.indexOf(a.brand as (typeof LEASING_PARTNER_BRANDS)[number]);
          const ib = LEASING_PARTNER_BRANDS.indexOf(b.brand as (typeof LEASING_PARTNER_BRANDS)[number]);
          return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.brand.localeCompare(b.brand, "ru");
        });
      setPartners(active);
    })();
  }, []);

  const selected = useMemo(
    () => (items || []).find((a) => a.id === selectedId) || (items || [])[0] || null,
    [items, selectedId]
  );

  useEffect(() => {
    if (selected) setStatus(selected.status);
  }, [selected?.id, selected?.status]);

  useEffect(() => {
    setMsg("");
    setMsgFile(null);
    setMsgError("");
  }, [selected?.id]);

  async function patchStatus() {
    if (!selected) return;
    setSaving("status");
    const res = await fetch(`/api/leasing-applications/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    setSaving("");
    if (res.ok) await load();
    else alert((await res.json()).error || "Ошибка");
  }

  async function addQuote() {
    if (!selected) return;
    setSaving("quote");
    const res = await fetch(`/api/leasing-applications/${selected.id}/quotes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...quote,
        partnerName: quote.partnerName,
        partnerId: quote.partnerId || null,
        advancePct: Number(quote.advancePct),
        termMonths: Number(quote.termMonths),
        monthlyPayment: Number(quote.monthlyPayment),
        totalPayments: quote.totalPayments ? Number(quote.totalPayments) : null,
        appreciationPct: quote.appreciationPct ? Number(quote.appreciationPct) : null,
        buyoutPayment: quote.buyoutPayment ? Number(quote.buyoutPayment) : null,
        insuranceAnnual: quote.insuranceAnnual ? Number(quote.insuranceAnnual) : null,
        commissions: quote.commissions ? Number(quote.commissions) : null,
        approvalDays: quote.approvalDays ? Number(quote.approvalDays) : null,
        validUntil: quote.validUntil || null,
        externalId: quote.externalId || null,
      }),
    });
    setSaving("");
    if (res.ok) {
      setQuote(emptyQuote);
      await load();
    } else alert((await res.json()).error || "Ошибка");
  }

  async function requestDoc() {
    if (!selected || !docTitle.trim()) return;
    setSaving("doc");
    const res = await fetch(`/api/leasing-applications/${selected.id}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "request", title: docTitle, note: docNote }),
    });
    setSaving("");
    if (res.ok) {
      setDocTitle("");
      setDocNote("");
      await load();
    } else alert((await res.json()).error || "Ошибка");
  }

  async function reviewDoc(documentId: string, next: "accepted" | "required") {
    if (!selected) return;
    const res = await fetch(`/api/leasing-applications/${selected.id}/documents`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", documentId, status: next }),
    });
    if (res.ok) await load();
  }

  async function sendMsg() {
    if (!selected) return;
    if (!msg.trim() && !msgFile) {
      setMsgError("Введите текст ответа или прикрепите файл");
      return;
    }
    setSaving("msg");
    setMsgError("");
    const fd = new FormData();
    fd.set("body", msg);
    if (msgFile) fd.set("file", msgFile);
    try {
      const res = await fetch(`/api/leasing-applications/${selected.id}/messages`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setMsgError(json?.error || "Не удалось отправить ответ перевозчику. Попробуйте ещё раз.");
        return;
      }
      setMsg("");
      setMsgFile(null);
      await load();
    } catch {
      setMsgError("Нет связи с сервером. Ответ не отправлен.");
    } finally {
      setSaving("");
    }
  }

  const partnerOptions =
    partners.length > 0
      ? partners.map((p) => ({ value: p.id, label: p.brand }))
      : LEASING_PARTNER_BRANDS.map((b) => ({ value: b, label: b }));

  if (items === null) return <LoadingSpinner />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Заявки на лизинг</h1>
        <p className="text-sm text-muted-foreground">
          Ручное ведение сделки: статус, предложения партнёров, запрос документов и переписка. Интерфейс тот же, что
          увидит перевозчик.
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-[320px_1fr]">
        <Card noPadding>
          <ul className="divide-y divide-border">
            {items.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(a.id)}
                  className={`w-full px-4 py-3 text-left text-sm hover:bg-surface-hover ${selected?.id === a.id ? "bg-brand/5" : ""}`}
                >
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold">{a.number}</span>
                    <span className="text-xs text-muted-foreground">{leasingAppStatusLabel(a.status)}</span>
                  </div>
                  <p className="truncate text-muted-foreground">{a.vehicleTitle}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {a.quotesCount} предл. · {formatDateTime(a.createdAt)}
                  </p>
                </button>
              </li>
            ))}
            {items.length === 0 && <li className="px-4 py-8 text-sm text-muted-foreground">Заявок пока нет</li>}
          </ul>
        </Card>

        {selected && (
          <div className="space-y-4">
            <Card>
              <div className="flex flex-wrap items-end gap-3">
                <div className="flex-1">
                  <p className="text-lg font-bold">
                    {selected.number} · {selected.vehicleTitle}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {selected.contactName} · {selected.contactPhone} · {money(selected.vehiclePrice)}
                  </p>
                </div>
                <Select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  options={LEASING_APP_STATUSES.map((s) => ({ value: s.value, label: s.label }))}
                />
                <Button onClick={() => void patchStatus()} disabled={saving === "status"}>
                  Сохранить статус
                </Button>
              </div>
            </Card>

            <Card title="Добавить предложение партнёра">
              <div className="grid gap-3 sm:grid-cols-3">
                <Select
                  label="Лизинговая компания *"
                  value={partners.length > 0 ? quote.partnerId : quote.partnerName}
                  onChange={(e) => {
                    const value = e.target.value;
                    if (partners.length > 0) {
                      const p = partners.find((x) => x.id === value);
                      setQuote({ ...quote, partnerId: value, partnerName: p?.brand || "" });
                    } else {
                      setQuote({ ...quote, partnerId: "", partnerName: value });
                    }
                  }}
                  options={[{ value: "", label: "Выберите компанию" }, ...partnerOptions]}
                />
                <Select
                  label="Источник"
                  value={quote.sourceType}
                  onChange={(e) => setQuote({ ...quote, sourceType: e.target.value })}
                  options={[
                    { value: "manual", label: "Вручную" },
                    { value: "partner_api", label: "API партнёра" },
                  ]}
                />
                <Input
                  label="Внешний ID"
                  value={quote.externalId}
                  onChange={(e) => setQuote({ ...quote, externalId: e.target.value })}
                />
                <Input
                  label="Аванс %"
                  value={quote.advancePct}
                  onChange={(e) => setQuote({ ...quote, advancePct: e.target.value })}
                />
                <Input
                  label="Срок, мес."
                  value={quote.termMonths}
                  onChange={(e) => setQuote({ ...quote, termMonths: e.target.value })}
                />
                <Input
                  label="Платёж, ₽ *"
                  value={quote.monthlyPayment}
                  onChange={(e) => setQuote({ ...quote, monthlyPayment: e.target.value })}
                />
                <Input
                  label="Всего выплат"
                  value={quote.totalPayments}
                  onChange={(e) => setQuote({ ...quote, totalPayments: e.target.value })}
                />
                <Input
                  label="Удорожание %"
                  value={quote.appreciationPct}
                  onChange={(e) => setQuote({ ...quote, appreciationPct: e.target.value })}
                />
                <Input
                  label="Выкуп, ₽"
                  value={quote.buyoutPayment}
                  onChange={(e) => setQuote({ ...quote, buyoutPayment: e.target.value })}
                />
                <Input
                  label="Страхование / год"
                  value={quote.insuranceAnnual}
                  onChange={(e) => setQuote({ ...quote, insuranceAnnual: e.target.value })}
                />
                <Input
                  label="Комиссии"
                  value={quote.commissions}
                  onChange={(e) => setQuote({ ...quote, commissions: e.target.value })}
                />
                <Input
                  label="Одобрение, дн."
                  value={quote.approvalDays}
                  onChange={(e) => setQuote({ ...quote, approvalDays: e.target.value })}
                />
                <Input
                  label="Действует до"
                  type="date"
                  value={quote.validUntil}
                  onChange={(e) => setQuote({ ...quote, validUntil: e.target.value })}
                />
                <Input
                  className="sm:col-span-3"
                  label="Поручители / обеспечение"
                  value={quote.guarantors}
                  onChange={(e) => setQuote({ ...quote, guarantors: e.target.value })}
                />
                <Textarea
                  className="sm:col-span-3"
                  label="Дополнительные условия"
                  value={quote.extraConditions}
                  onChange={(e) => setQuote({ ...quote, extraConditions: e.target.value })}
                />
              </div>
              <div className="mt-3">
                <Button onClick={() => void addQuote()} disabled={saving === "quote"}>
                  Добавить предложение
                </Button>
              </div>
              {selected.quotes.length > 0 && (
                <ul className="mt-4 space-y-1 text-sm">
                  {selected.quotes.map((q) => (
                    <li key={q.id}>
                      {q.partnerName}: {formatCurrency(q.monthlyPayment)} / мес. · аванс {q.advancePct}% · {q.termMonths}{" "}
                      мес.
                      {q.isSelected ? " · выбрано" : ""}
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Документы">
              <ul className="space-y-2 text-sm">
                {selected.documents.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {d.title} — {d.status}
                      {d.requiredByPartner ? " (запрос партнёра)" : ""}
                    </span>
                    <span className="flex gap-2">
                      {d.status !== "accepted" && (
                        <Button size="sm" variant="secondary" onClick={() => void reviewDoc(d.id, "accepted")}>
                          Принять
                        </Button>
                      )}
                      {d.status !== "required" && (
                        <Button size="sm" variant="ghost" onClick={() => void reviewDoc(d.id, "required")}>
                          Запросить заново
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <Input label="Запросить документ" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
                <Input label="Комментарий" value={docNote} onChange={(e) => setDocNote(e.target.value)} />
              </div>
              <Button className="mt-3" onClick={() => void requestDoc()} disabled={saving === "doc"}>
                Запросить у перевозчика
              </Button>
            </Card>

            <Card title="Коммуникация с перевозчиком">
              <p className="mb-3 rounded-xl border border-brand/20 bg-brand/5 px-3 py-2 text-xs text-foreground">
                Та же лента, что видит перевозчик в блоке «Сообщение менеджеру» по этой заявке. Ваш ответ появится у него сразу.
              </p>
              <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-xl border border-border bg-surface-hover/40 p-3">
                {selected.messages.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    Сообщений пока нет — напишите перевозчику первым, ответ появится в этой ленте.
                  </p>
                )}
                {selected.messages.map((m) => {
                  const mine = m.authorRole === "admin" || m.authorRole === "manager";
                  return (
                    <div
                      key={m.id}
                      className={cn(
                        "max-w-[85%] rounded-2xl px-3 py-2 text-sm",
                        mine ? "ml-auto bg-brand text-white" : "border border-border bg-surface"
                      )}
                    >
                      <p className="text-[11px] opacity-80">
                        {m.authorName} · {formatDateTime(m.createdAt)}
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap">{m.body}</p>
                      {m.hasFile && (
                        <a
                          className="mt-1 inline-flex items-center gap-1 text-[11px] underline"
                          href={`/api/leasing-applications/${selected.id}/files?kind=message&fileId=${m.id}&inline=0`}
                        >
                          <Paperclip size={12} /> {m.fileName}
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex items-end gap-2 pb-24">
                <div className="flex-1">
                  <Textarea
                    value={msg}
                    onChange={(e) => {
                      setMsg(e.target.value);
                      if (msgError) setMsgError("");
                    }}
                    placeholder="Ответ перевозчику…"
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
                  disabled={saving === "msg"}
                  aria-label="Отправить сообщение"
                  onClick={() => void sendMsg()}
                >
                  <Send size={16} />
                </Button>
              </div>
              {msgFile && <p className="text-xs text-muted-foreground">Вложение: {msgFile.name}</p>}
              {msgError && (
                <p role="alert" className="mt-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                  {msgError}
                </p>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function money(v: number | null) {
  return v == null ? "—" : formatCurrency(v);
}
