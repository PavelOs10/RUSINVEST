"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Trash2, RotateCcw, ExternalLink, Search } from "lucide-react";
import { Button, Card, EmptyState, Input, LoadingSpinner, PageHeader, Select } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { formatDateTime } from "@/lib/utils";
import { daysUntilTrashPurge, DEFAULT_TRASH_RETENTION_DAYS } from "@/lib/trash-retention";

const DELETION_REASONS = [
  { value: "error", label: "Ошибка" },
  { value: "duplicate", label: "Дубликат" },
  { value: "created_wrong", label: "Создан неправильно" },
  { value: "not_needed", label: "Не требуется" },
  { value: "other", label: "Прочее" },
] as const;

type TrashTab = "all" | "documents" | "trips" | "other";

type TrashItem = {
  id: string;
  entityType: "order" | "document" | "invoice" | "fuel_refuel";
  typeLabel: string;
  tab: Exclude<TrashTab, "all">;
  name: string;
  counterparty: string | null;
  organization: string | null;
  deletedById: string | null;
  deletedByName: string | null;
  deletedAt: string | null;
  reason: string | null;
  comment: string | null;
  statusLabel: string;
  href: string;
  canRestore: boolean;
  canDeleteForever: boolean;
};

type TrashResponse = {
  items: TrashItem[];
  counts: Record<TrashTab, number>;
  who: string[];
  organizations: string[];
  canDeleteForever: boolean;
  showOrganization: boolean;
  retentionDays?: number;
  error?: string;
};

const TABS: Array<{ id: TrashTab; label: string }> = [
  { id: "all", label: "Все" },
  { id: "documents", label: "Документы" },
  { id: "trips", label: "Рейсы / заявки" },
  { id: "other", label: "Прочие" },
];

const TYPE_OPTIONS = [
  { value: "", label: "Все типы" },
  { value: "order", label: "Рейс / заявка" },
  { value: "document", label: "Документ" },
  { value: "invoice", label: "Счёт / УПД / акт" },
  { value: "fuel_refuel", label: "Заправка" },
];

export function MarkForDeletionDialog({
  open,
  onClose,
  title,
  objectLabel,
  saving,
  onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  objectLabel: string;
  saving?: boolean;
  onConfirm: (payload: { reason: string; comment: string }) => void;
}) {
  const [reason, setReason] = useState("error");
  const [comment, setComment] = useState("");

  useEffect(() => {
    if (open) {
      setReason("error");
      setComment("");
    }
  }, [open]);

  return (
    <DialogModal
      open={open}
      onClose={onClose}
      title={title || "Пометить на удаление?"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button
            disabled={saving || (reason === "other" && !comment.trim())}
            onClick={() => onConfirm({ reason, comment: comment.trim() })}
          >
            Пометить на удаление
          </Button>
        </>
      }
    >
      <p className="text-sm font-medium">{objectLabel}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        Документ исчезнет из рабочего списка и переместится в корзину. Его можно будет восстановить.
      </p>
      <div className="mt-4">
        <Select
          label="Причина"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          options={DELETION_REASONS.map((r) => ({ value: r.value, label: r.label }))}
        />
      </div>
      {reason === "other" && (
        <div className="mt-3">
          <Input label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      )}
    </DialogModal>
  );
}

export { daysUntilTrashPurge };

export function DeletionBanner({
  deletedAt,
  deletedByName,
  onRestore,
  restoring,
  retentionDays = DEFAULT_TRASH_RETENTION_DAYS,
}: {
  deletedAt?: string | null;
  deletedByName?: string | null;
  onRestore?: () => void;
  restoring?: boolean;
  retentionDays?: number;
}) {
  const days = daysUntilTrashPurge(deletedAt, retentionDays);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100">
      <p>
        🗑 Этот объект помечен на удаление
        {deletedAt ? ` ${formatDateTime(deletedAt)}` : ""}
        {deletedByName ? ` пользователем ${deletedByName}` : ""}.{" "}
        {days != null
          ? `Осталось ${days} дн. до очистки из корзины (срок хранения ${retentionDays} дней).`
          : `В корзине хранится ${retentionDays} дней, затем система удалит его окончательно.`}
      </p>
      {onRestore && (
        <Button size="sm" variant="secondary" disabled={restoring} onClick={onRestore}>
          Восстановить
        </Button>
      )}
    </div>
  );
}

export function TrashPage({ roleLabel }: { roleLabel?: string }) {
  const [tab, setTab] = useState<TrashTab>("all");
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [who, setWho] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mine, setMine] = useState(false);
  const [organization, setOrganization] = useState("");
  const [data, setData] = useState<TrashResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { action: "restore" | "delete"; ids: TrashItem[] }>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams();
    if (tab !== "all") sp.set("tab", tab);
    if (type) sp.set("type", type);
    if (q.trim()) sp.set("q", q.trim());
    if (who) sp.set("who", who);
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);
    if (mine) sp.set("mine", "1");
    if (organization) sp.set("organization", organization);
    try {
      const res = await fetch(`/api/trash?${sp.toString()}`, { cache: "no-store" });
      const json = (await res.json()) as TrashResponse;
      if (!res.ok) {
        setError(json.error || "Не удалось загрузить корзину");
        setData(null);
        return;
      }
      setData(json);
      setSelected({});
    } catch {
      setError("Не удалось загрузить корзину");
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [tab, type, q, who, from, to, mine, organization]);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items || [];
  const selectedItems = items.filter((item) => selected[`${item.entityType}:${item.id}`]);
  const allChecked = items.length > 0 && selectedItems.length === items.length;
  const retentionDays = data?.retentionDays || DEFAULT_TRASH_RETENTION_DAYS;
  const hasFilters = Boolean(type || q.trim() || who || from || to || mine || organization || tab !== "all");

  const whoOptions = useMemo(
    () => [{ value: "", label: "Кто пометил" }, ...(data?.who || []).map((name) => ({ value: name, label: name }))],
    [data?.who]
  );

  async function runAction(action: "restore" | "delete", rows: TrashItem[]) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/trash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: action === "restore" ? "restore" : "delete_forever",
          ids: rows.map((row) => ({ type: row.entityType, id: row.id })),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Не удалось выполнить действие");
        return;
      }
      setConfirm(null);
      await load();
    } catch {
      setError("Не удалось выполнить действие");
    } finally {
      setBusy(false);
    }
  }

  function resetFilters() {
    setTab("all");
    setType("");
    setQ("");
    setWho("");
    setFrom("");
    setTo("");
    setMine(false);
    setOrganization("");
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Корзина"
        subtitle={
          roleLabel
            ? `${roleLabel}: объекты, помеченные на удаление. Через ${retentionDays} дней система удалит их окончательно.`
            : `Здесь находятся объекты, помеченные на удаление. Через ${retentionDays} дней система удалит их окончательно. Вы можете восстановить их раньше.`
        }
      />

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              tab === t.id ? "border-brand bg-brand text-white" : "border-border bg-surface text-muted-foreground"
            }`}
          >
            {t.label}
            {data ? ` ${data.counts[t.id] ?? 0}` : ""}
          </button>
        ))}
      </div>

      <Card compact>
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[200px] flex-1">
            <Input icon={<Search size={16} />} placeholder="Поиск по номеру / названию" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Select value={type} onChange={(e) => setType(e.target.value)} options={TYPE_OPTIONS} />
          <Select value={who} onChange={(e) => setWho(e.target.value)} options={whoOptions} />
          <Input type="date" label="С" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" label="По" value={to} onChange={(e) => setTo(e.target.value)} />
          {data?.showOrganization && (
            <Select
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              options={[
                { value: "", label: "Организация" },
                ...(data.organizations || []).map((name) => ({ value: name, label: name })),
              ]}
            />
          )}
          <label className="mb-1 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
            Только мои
          </label>
        </div>
      </Card>

      {selectedItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
          <span className="text-sm font-medium">Выбрано: {selectedItems.length}</span>
          <Button size="sm" onClick={() => setConfirm({ action: "restore", ids: selectedItems })}>
            Восстановить
          </Button>
          {data?.canDeleteForever && (
            <Button size="sm" variant="danger" onClick={() => setConfirm({ action: "delete", ids: selectedItems })}>
              Удалить окончательно
            </Button>
          )}
        </div>
      )}

      {error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          {error}
        </p>
      )}

      {loading && (
        <div className="flex justify-center py-16">
          <LoadingSpinner />
        </div>
      )}

      {!loading && data && items.length === 0 && (
        <EmptyState
          icon={<Trash2 className="h-10 w-10 text-brand/40" />}
          title={hasFilters ? "По выбранным фильтрам ничего не найдено" : "В корзине пока нет объектов"}
          description={
            hasFilters
              ? "Измените фильтры или сбросьте их, чтобы увидеть остальные записи."
              : "Помеченные на удаление заявки, документы, счета и заправки появятся здесь."
          }
          action={
            hasFilters ? (
              <Button variant="secondary" onClick={resetFilters}>
                Сбросить фильтры
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && items.length > 0 && (
        <Card noPadding>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allChecked}
                      onChange={(e) => {
                        const next: Record<string, boolean> = {};
                        if (e.target.checked) {
                          for (const item of items) next[`${item.entityType}:${item.id}`] = true;
                        }
                        setSelected(next);
                      }}
                    />
                  </th>
                  <th className="py-3 pr-3">Тип</th>
                  <th className="py-3 pr-3">Наименование</th>
                  <th className="py-3 pr-3">Контрагент</th>
                  {data?.showOrganization && <th className="py-3 pr-3">Организация</th>}
                  <th className="py-3 pr-3">Кто удалил</th>
                  <th className="py-3 pr-3">Когда</th>
                  <th className="py-3 pr-3">До очистки</th>
                  <th className="py-3 pr-3">Причина</th>
                  <th className="py-3 pr-3">Статус</th>
                  <th className="px-4 py-3">Действия</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const key = `${item.entityType}:${item.id}`;
                  return (
                    <tr key={key} className="border-b border-border/60 align-top">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={Boolean(selected[key])}
                          onChange={(e) => setSelected((prev) => ({ ...prev, [key]: e.target.checked }))}
                        />
                      </td>
                      <td className="py-3 pr-3 text-muted-foreground">{item.typeLabel}</td>
                      <td className="py-3 pr-3 font-medium">{item.name}</td>
                      <td className="py-3 pr-3">{item.counterparty || "—"}</td>
                      {data?.showOrganization && <td className="py-3 pr-3">{item.organization || "—"}</td>}
                      <td className="py-3 pr-3">{item.deletedByName || "Нет данных"}</td>
                      <td className="py-3 pr-3 whitespace-nowrap">
                        {item.deletedAt ? formatDateTime(item.deletedAt) : "Нет данных"}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-muted-foreground">
                        {(() => {
                          const days = daysUntilTrashPurge(item.deletedAt, retentionDays);
                          if (days == null) return `${retentionDays} дн.`;
                          return days === 0 ? "сегодня" : `${days} дн.`;
                        })()}
                      </td>
                      <td className="py-3 pr-3">
                        {item.reason || "—"}
                        {item.comment ? <span className="block text-xs text-muted-foreground">{item.comment}</span> : null}
                      </td>
                      <td className="py-3 pr-3">{item.statusLabel}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Button size="sm" variant="secondary" onClick={() => setConfirm({ action: "restore", ids: [item] })}>
                            <RotateCcw size={14} /> Восстановить
                          </Button>
                          <Link href={item.href} className="inline-flex">
                            <Button size="sm" variant="ghost">
                              <ExternalLink size={14} /> Открыть
                            </Button>
                          </Link>
                          {item.canDeleteForever && (
                            <Button size="sm" variant="danger" onClick={() => setConfirm({ action: "delete", ids: [item] })}>
                              Удалить окончательно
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
        </Card>
      )}

      <DialogModal
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        title={confirm?.action === "delete" ? "Удалить окончательно?" : "Восстановить?"}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(null)}>
              Отмена
            </Button>
            <Button
              variant={confirm?.action === "delete" ? "danger" : "primary"}
              disabled={busy || !confirm}
              onClick={() => confirm && void runAction(confirm.action, confirm.ids)}
            >
              {confirm?.action === "delete" ? "Удалить окончательно" : "Восстановить"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">
          {confirm?.action === "delete"
            ? "Запись будет удалена безвозвратно. Это действие доступно только администратору."
            : "Объект вернётся в рабочий список. История пометки сохранится."}
        </p>
        <ul className="mt-3 space-y-1 text-sm">
          {(confirm?.ids || []).slice(0, 8).map((item) => (
            <li key={`${item.entityType}:${item.id}`}>
              {item.typeLabel} · {item.name}
            </li>
          ))}
          {(confirm?.ids.length || 0) > 8 ? <li>и ещё {confirm!.ids.length - 8}</li> : null}
        </ul>
      </DialogModal>
    </div>
  );
}
