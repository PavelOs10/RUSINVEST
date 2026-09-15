"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Wallet, Truck, Eye, MessageSquare } from "lucide-react";
import { Button, Input, Card, EmptyState, LoadingSpinner, Tabs, Badge } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { maskPhoneInput } from "@/lib/formatters";
import {
  FINANCING_ACTIVE_STATUSES,
  financingStatusLabel,
} from "@/lib/financing-status";

type App = {
  id: string;
  status: string;
  amount: number | null;
  termMonths: number | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  notes: string | null;
  adminComment: string | null;
  createdAt: string;
  updatedAt?: string;
};

function statusTone(status: string): "under_review" | "completed" | "cancelled" | "pending" {
  if (status === "approved" || status === "completed" || status === "done") return "completed";
  if (status === "rejected" || status === "cancelled") return "cancelled";
  if (status === "in_review") return "under_review";
  return "pending";
}

export function FinancingExpressPage() {
  const [tab, setTab] = useState("active");
  const [items, setItems] = useState<App[] | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [viewApp, setViewApp] = useState<App | null>(null);
  const [amount, setAmount] = useState("100000");
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [consent1, setConsent1] = useState(false);
  const [consent2, setConsent2] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/financing-applications?kind=express");
    const json = await res.json();
    setItems(res.ok ? json.applications || [] : []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = (items || []).filter((a) =>
    tab === "active"
      ? FINANCING_ACTIVE_STATUSES.includes(a.status)
      : !FINANCING_ACTIVE_STATUSES.includes(a.status)
  );

  async function submit() {
    setError("");
    if (!consent1 || !consent2) {
      setError("Необходимо принять оба согласия");
      return;
    }
    if (!contactName.trim() || !contactPhone.trim()) {
      setError("Укажите контакт и телефон");
      return;
    }
    setSaving(true);
    const res = await fetch("/api/financing-applications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "express",
        amount: Number(amount),
        contactName,
        contactPhone,
        contactEmail,
        termMonths: 1,
        payloadJson: { consentPersonal: consent1, consentOffer: consent2 },
      }),
    });
    setSaving(false);
    if (!res.ok) {
      setError((await res.json()).error || "Ошибка отправки");
      return;
    }
    setCreateOpen(false);
    setConsent1(false);
    setConsent2(false);
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Деньги на рейс</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Быстрое финансирование логистических расходов с возвратом из рейсов
          </p>
        </div>
        <Button
          className="bg-amber-400 text-slate-900 hover:bg-amber-300"
          onClick={() => setCreateOpen(true)}
        >
          <Plus size={16} /> Создать заявку
        </Button>
      </div>

      <Tabs
        tabs={[
          { id: "active", label: "Активные" },
          { id: "archive", label: "Архив" },
        ]}
        active={tab}
        onChange={setTab}
      />

      {items === null ? (
        <LoadingSpinner />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState
            title={tab === "active" ? "У вас пока нет активных заявок" : "Архив пуст"}
            description={
              tab === "active"
                ? "Оформите экспресс-финансирование на ГСМ, ремонт или срочные платежи"
                : "Здесь появятся одобренные, отклонённые и закрытые заявки"
            }
            icon={
              <div className="relative">
                <Truck className="h-12 w-12 text-brand/40" />
                <Wallet className="absolute -bottom-1 -right-2 h-7 w-7 text-amber-500" />
              </div>
            }
            action={
              tab === "active" ? (
                <Button onClick={() => setCreateOpen(true)}>Создать заявку</Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <Card noPadding>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase text-muted-foreground">
                <th className="px-4 py-2">Дата</th>
                <th className="px-4 py-2">Сумма</th>
                <th className="px-4 py-2">Контакт</th>
                <th className="px-4 py-2">Статус</th>
                <th className="px-4 py-2">Ответ</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((a) => (
                <tr
                  key={a.id}
                  className="border-b border-border/50 cursor-pointer hover:bg-surface-hover"
                  onClick={() => setViewApp(a)}
                >
                  <td className="px-4 py-3">{formatDateTime(a.createdAt)}</td>
                  <td className="px-4 py-3">{a.amount != null ? formatCurrency(a.amount) : "—"}</td>
                  <td className="px-4 py-3">
                    {a.contactName || "—"}
                    {a.contactPhone && <div className="text-xs text-muted-foreground">{a.contactPhone}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <Badge status={statusTone(a.status)} label={financingStatusLabel(a.status)} />
                  </td>
                  <td className="px-4 py-3 max-w-[200px]">
                    {a.adminComment ? (
                      <span className="inline-flex items-start gap-1 text-xs text-foreground">
                        <MessageSquare size={12} className="mt-0.5 shrink-0 text-brand" />
                        <span className="line-clamp-2">{a.adminComment}</span>
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setViewApp(a);
                      }}
                    >
                      <Eye size={14} /> Открыть
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <ResizableModal
        open={!!viewApp}
        onClose={() => setViewApp(null)}
        title="Заявка на экспресс-финансирование"
        storageKey="express-view"
        footer={
          <Button variant="secondary" onClick={() => setViewApp(null)}>
            Закрыть
          </Button>
        }
      >
        {viewApp && (
          <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge status={statusTone(viewApp.status)} label={financingStatusLabel(viewApp.status)} />
              <span className="text-muted-foreground">{formatDateTime(viewApp.createdAt)}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-elevated p-4">
              <div>
                <p className="text-xs text-muted-foreground">Сумма</p>
                <p className="font-semibold">
                  {viewApp.amount != null ? formatCurrency(viewApp.amount) : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Срок</p>
                <p className="font-semibold">{viewApp.termMonths ? `${viewApp.termMonths} мес.` : "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Контакт</p>
                <p className="font-medium">{viewApp.contactName || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Телефон</p>
                <p className="font-medium">{viewApp.contactPhone || "—"}</p>
              </div>
              {viewApp.contactEmail && (
                <div className="col-span-2">
                  <p className="text-xs text-muted-foreground">E-mail</p>
                  <p className="font-medium">{viewApp.contactEmail}</p>
                </div>
              )}
            </div>

            {viewApp.notes && (
              <div className="rounded-xl border border-border p-4">
                <p className="text-xs font-medium text-muted-foreground mb-1">Ваше примечание</p>
                <p>{viewApp.notes}</p>
              </div>
            )}

            <div
              className={`rounded-xl border p-4 ${
                viewApp.adminComment
                  ? "border-brand/30 bg-brand/5"
                  : "border-border bg-surface-elevated"
              }`}
            >
              <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <MessageSquare size={12} /> Ответ администратора
              </p>
              {viewApp.adminComment ? (
                <p className="whitespace-pre-wrap text-foreground">{viewApp.adminComment}</p>
              ) : (
                <p className="text-muted-foreground">Ответа пока нет</p>
              )}
            </div>
          </div>
        )}
      </ResizableModal>

      <ResizableModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Заявки → Создание"
        storageKey="express-create"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={saving}>
              {saving ? "Отправка…" : "Отправить заявку"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-surface-hover/40 p-4 text-sm">
            <p className="font-medium">Деньги на рейс от РУСИНВЕСТ</p>
            <p className="mt-1 text-muted-foreground">
              Средства поступают на номинальный счёт. Возврат — платежами с будущих рейсов. Срок рассмотрения обычно
              до 1 рабочего дня.
            </p>
          </div>
          <Input label="Сумма, ₽" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <Input label="Контактное лицо *" value={contactName} onChange={(e) => setContactName(e.target.value)} />
          <Input
            label="Телефон *"
            value={contactPhone}
            onChange={(e) => setContactPhone(maskPhoneInput(e.target.value))}
          />
          <Input
            label="Email"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
          />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consent1} onChange={(e) => setConsent1(e.target.checked)} className="mt-1" />
            Согласие на обработку персональных данных
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={consent2} onChange={(e) => setConsent2(e.target.checked)} className="mt-1" />
            Согласие с условиями сервиса РУСИНВЕСТ
          </label>
          {error && <p className="text-sm text-red-500">{error}</p>}
        </div>
      </ResizableModal>
    </div>
  );
}
