"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Landmark, Settings2, Wallet, XCircle } from "lucide-react";
import { Badge, Button, Card, Input, LoadingSpinner, Select, Textarea } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatCurrency, formatDateTime } from "@/lib/utils";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import {
  DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES,
  DEFAULT_TRIP_MONEY_RESERVE_STATUSES,
  TRIP_MONEY_PAYMENT_SOURCES,
  TRIP_MONEY_REQUEST_STATUSES,
  TRIP_MONEY_STATUS_TONE,
  tripMoneyCategoryLabel,
  tripMoneyStatusLabel,
  type TripMoneySettingsDto,
} from "@/lib/trip-money";

type AdminRequest = {
  id: string;
  number: string;
  status: string;
  amount: number;
  category: string;
  supplierName: string;
  supplierInn: string | null;
  paymentPurpose: string;
  comment: string | null;
  createdAt: string;
  companyName: string;
  tripNumber: string;
  tripStatus: string;
  route: string;
  tripId: string;
  hasBasisFile: boolean;
  basisFileName: string | null;
  basisUrl: string | null;
  rejectionReason: string | null;
  needsDataComment: string | null;
};

export function AdminTripMoneyPage() {
  const [tab, setTab] = useState<"queue" | "limits" | "settings">("queue");
  const [items, setItems] = useState<AdminRequest[] | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [settings, setSettings] = useState<TripMoneySettingsDto | null>(null);
  const [statusFilter, setStatusFilter] = useState("pending_review");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<AdminRequest | null>(null);
  const [comment, setComment] = useState("");
  const [paymentSource, setPaymentSource] = useState("bank_transfer");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const sp = new URLSearchParams();
    if (statusFilter) sp.set("status", statusFilter);
    if (search.trim()) sp.set("search", search.trim());
    const res = await fetch(`/api/trip-money/admin?${sp}`);
    const json = await res.json();
    setItems(json.requests || []);
    setPendingCount(json.pendingCount || 0);
    setSettings(json.settings);
  }, [statusFilter, search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: string, extra?: Record<string, string>) {
    if (!selected) return;
    setSaving(true);
    const res = await fetch(`/api/trip-money/admin/requests/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, comment, paymentSource, ...extra }),
    });
    setSaving(false);
    if (!res.ok) {
      alert((await res.json()).error || "Ошибка");
      return;
    }
    setSelected(null);
    setComment("");
    void load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Деньги на рейс</h1>
          <p className="text-sm text-muted-foreground">
            Согласование расходов и оплата поставщикам. Каждая выплата связана с заявкой. Свободные средства перевозчику не перечисляются.
          </p>
        </div>
        <span className="rounded-full bg-amber-50 px-3 py-1 text-sm font-medium text-amber-800 ring-1 ring-amber-200">
          В работе: {pendingCount}
        </span>
      </div>

      <div className="flex gap-2">
        {[
          { id: "queue", label: "Очередь заявок", icon: Wallet },
          { id: "limits", label: "Лимиты по рейсам", icon: Landmark },
          { id: "settings", label: "Настройки", icon: Settings2 },
        ].map((t) => (
          <Button key={t.id} variant={tab === t.id ? "primary" : "secondary"} onClick={() => setTab(t.id as typeof tab)}>
            <t.icon size={16} /> {t.label}
          </Button>
        ))}
      </div>

      {tab === "queue" && (
        <Card>
          <div className="mb-4 flex flex-wrap gap-3">
            <Input placeholder="Поиск по номеру, поставщику, рейсу" value={search} onChange={(e) => setSearch(e.target.value)} />
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              options={[
                { value: "", label: "Все статусы" },
                ...TRIP_MONEY_REQUEST_STATUSES.map((s) => ({ value: s.value, label: s.label })),
              ]}
            />
          </div>
          {items === null ? (
            <LoadingSpinner />
          ) : items.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">Заявок нет</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="text-left text-xs uppercase text-muted-foreground">
                    <th className="px-2 py-2">Заявка</th>
                    <th className="px-2 py-2">Компания / рейс</th>
                    <th className="px-2 py-2">Категория</th>
                    <th className="px-2 py-2">Поставщик</th>
                    <th className="px-2 py-2 text-right">Сумма</th>
                    <th className="px-2 py-2">Статус</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((r) => (
                    <tr
                      key={r.id}
                      className="cursor-pointer border-t border-border/60 hover:bg-surface-hover"
                      onClick={() => {
                        setSelected(r);
                        setComment(r.needsDataComment || r.rejectionReason || "");
                      }}
                    >
                      <td className="px-2 py-2.5">
                        <div className="font-medium">{r.number}</div>
                        <div className="text-[11px] text-muted-foreground">{formatDateTime(r.createdAt)}</div>
                      </td>
                      <td className="px-2 py-2.5">
                        <div>{r.companyName}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {r.tripNumber} · {r.route}
                        </div>
                      </td>
                      <td className="px-2 py-2.5">{tripMoneyCategoryLabel(r.category)}</td>
                      <td className="px-2 py-2.5">{r.supplierName}</td>
                      <td className="px-2 py-2.5 text-right font-medium">{formatCurrency(r.amount)}</td>
                      <td className="px-2 py-2.5">
                        <Badge status={TRIP_MONEY_STATUS_TONE[r.status] || r.status} label={tripMoneyStatusLabel(r.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === "limits" && <LimitsPanel />}
      {tab === "settings" && settings && <SettingsPanel initial={settings} onSaved={setSettings} />}

      <DialogModal
        open={!!selected}
        onClose={() => setSelected(null)}
        title={selected ? `Заявка ${selected.number}` : ""}
        width={640}
        footer={
          selected && (
            <div className="flex flex-wrap justify-end gap-2">
              {["pending_review", "needs_data"].includes(selected.status) && (
                <>
                  <Button variant="secondary" disabled={saving} onClick={() => void act("needs_data")}>
                    Нужны данные
                  </Button>
                  <Button variant="danger" disabled={saving} onClick={() => void act("reject")}>
                    <XCircle size={16} /> Отклонить
                  </Button>
                  <Button disabled={saving} onClick={() => void act("approve")}>
                    <Check size={16} /> К оплате
                  </Button>
                </>
              )}
              {selected.status === "to_pay" && (
                <Button disabled={saving} onClick={() => void act("pay")}>
                  <Wallet size={16} /> Оплатить поставщику
                </Button>
              )}
              {selected.status === "paid" && (
                <Button variant="danger" disabled={saving} onClick={() => void act("refund", { reason: comment })}>
                  Возврат / отмена оплаты
                </Button>
              )}
            </div>
          )
        }
      >
        {selected && (
          <div className="space-y-3 text-sm">
            <p>
              {selected.companyName} · рейс {selected.tripNumber} ({selected.route}) ·{" "}
              {TRIP_STATUS_LABELS[selected.tripStatus] || selected.tripStatus}
            </p>
            <p>
              {tripMoneyCategoryLabel(selected.category)} · {selected.supplierName} · {formatCurrency(selected.amount)}
            </p>
            <p className="text-muted-foreground">{selected.paymentPurpose}</p>
            {selected.hasBasisFile && (
              <a className="text-brand hover:underline" href={`/api/trip-money/files/${selected.id}?kind=basis`}>
                Скачать документ-основание ({selected.basisFileName})
              </a>
            )}
            {selected.basisUrl && (
              <a className="block text-brand hover:underline" href={selected.basisUrl} target="_blank" rel="noreferrer">
                Ссылка-основание
              </a>
            )}
            {selected.status === "to_pay" && (
              <Select
                label="Канал оплаты"
                value={paymentSource}
                onChange={(e) => setPaymentSource(e.target.value)}
                options={TRIP_MONEY_PAYMENT_SOURCES.map((s) => ({ value: s.value, label: s.label }))}
              />
            )}
            <Textarea
              label="Комментарий / причина"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
        )}
      </DialogModal>
    </div>
  );
}

function LimitsPanel() {
  const [search, setSearch] = useState("");
  const [trips, setTrips] = useState<Array<{
    tripId: string;
    orderNumber: string;
    companyName: string;
    route: string;
    status: string;
    accrued: number;
    approved: number | null;
    enabled: boolean;
  }> | null>(null);
  const [amountById, setAmountById] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/trip-money/admin/limits?search=${encodeURIComponent(search)}`);
    const json = await res.json();
    setTrips(json.trips || []);
    const next: Record<string, string> = {};
    for (const t of json.trips || []) {
      next[t.tripId] = t.approved != null ? String(t.approved) : "";
    }
    setAmountById(next);
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(tripId: string) {
    const res = await fetch("/api/trip-money/admin/limits", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tripId, approvedAmount: Number(amountById[tripId] || 0), enabled: true }),
    });
    if (!res.ok) alert((await res.json()).error || "Ошибка");
    else void load();
  }

  if (!trips) return <LoadingSpinner />;

  return (
    <Card title="Лимит задаёт РУСИНВЕСТ, перевозчик его не вводит">
      <div className="mb-4">
        <Input placeholder="Поиск рейса" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-muted-foreground">
              <th className="px-2 py-2">Рейс</th>
              <th className="px-2 py-2">Перевозчик</th>
              <th className="px-2 py-2">Начислено</th>
              <th className="px-2 py-2">Одобренный лимит</th>
              <th className="px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {trips.map((t) => (
              <tr key={t.tripId} className="border-t border-border/60">
                <td className="px-2 py-2">
                  <div className="font-medium">{t.orderNumber}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {t.route} · {TRIP_STATUS_LABELS[t.status] || t.status}
                  </div>
                </td>
                <td className="px-2 py-2">{t.companyName}</td>
                <td className="px-2 py-2">{formatCurrency(t.accrued)}</td>
                <td className="px-2 py-2">
                  <input
                    className="w-36 rounded-lg border border-border px-2 py-1.5 text-sm"
                    value={amountById[t.tripId] || ""}
                    onChange={(e) => setAmountById((s) => ({ ...s, [t.tripId]: e.target.value }))}
                  />
                </td>
                <td className="px-2 py-2">
                  <Button size="sm" onClick={() => void save(t.tripId)}>
                    Сохранить
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SettingsPanel({
  initial,
  onSaved,
}: {
  initial: TripMoneySettingsDto;
  onSaved: (s: TripMoneySettingsDto) => void;
}) {
  const [form, setForm] = useState(initial);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    const res = await fetch("/api/trip-money/admin", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    setSaving(false);
    const json = await res.json();
    if (!res.ok) {
      alert(json.error || "Ошибка");
      return;
    }
    onSaved(json.settings);
  }

  function toggle(list: string[], value: string) {
    return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
  }

  return (
    <Card title="Бизнес-настройки модуля">
      <div className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Какие статусы резервируют лимит и максимальный лимит относительно ставки задаются здесь. Формулу в коде
          зашивать нельзя.
        </p>
        <div>
          <p className="mb-2 font-medium">Статусы, резервирующие лимит</p>
          <div className="flex flex-wrap gap-2">
            {TRIP_MONEY_REQUEST_STATUSES.map((s) => (
              <label key={s.value} className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1">
                <input
                  type="checkbox"
                  checked={form.reserveStatuses.includes(s.value)}
                  onChange={() =>
                    setForm({ ...form, reserveStatuses: toggle(form.reserveStatuses, s.value) })
                  }
                />
                {s.label}
              </label>
            ))}
          </div>
        </div>
        <Input
          label="Максимальный лимит, % от ставки рейса (пусто = только ручной лимит)"
          value={form.maxLimitPercentOfRate == null ? "" : String(form.maxLimitPercentOfRate)}
          onChange={(e) =>
            setForm({
              ...form,
              maxLimitPercentOfRate: e.target.value === "" ? null : Number(e.target.value),
            })
          }
        />
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={form.allowOverLimitApproval}
            onChange={(e) => setForm({ ...form, allowOverLimitApproval: e.target.checked })}
          />
          Разрешить индивидуальное согласование сверх остатка
        </label>
        <Input
          label="Плательщик (юридическое лицо)"
          value={form.payerLegalName || ""}
          onChange={(e) => setForm({ ...form, payerLegalName: e.target.value })}
        />
        <Input label="ИНН плательщика" value={form.payerInn || ""} onChange={(e) => setForm({ ...form, payerInn: e.target.value })} />
        <div>
          <p className="mb-2 font-medium">Статусы рейса, для которых сервис доступен</p>
          <div className="flex flex-wrap gap-2">
            {DEFAULT_TRIP_MONEY_ELIGIBLE_STATUSES.map((s) => (
              <label key={s} className="flex items-center gap-1.5 rounded-lg border border-border px-2 py-1">
                <input
                  type="checkbox"
                  checked={form.eligibleTripStatuses.includes(s)}
                  onChange={() =>
                    setForm({ ...form, eligibleTripStatuses: toggle(form.eligibleTripStatuses, s) })
                  }
                />
                {TRIP_STATUS_LABELS[s] || s}
              </label>
            ))}
          </div>
        </div>
        <Button onClick={() => void save()} disabled={saving}>
          {saving ? "Сохранение…" : "Сохранить настройки"}
        </Button>
        <p className="text-xs text-muted-foreground">
          По умолчанию резерв: {DEFAULT_TRIP_MONEY_RESERVE_STATUSES.map(tripMoneyStatusLabel).join(", ")}.
        </p>
      </div>
    </Card>
  );
}
