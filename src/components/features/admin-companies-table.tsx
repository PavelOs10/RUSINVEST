"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Ban, Loader2, Pencil, RefreshCw, ShieldCheck, ShieldOff, Star, Trash2 } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";
import { HoverTooltip } from "@/components/ui/hover-tooltip";
import { RISK_LEVEL_HINTS } from "@/lib/company-scoring";
import { COMPANY_STATUS_LABELS } from "@/lib/constants";
import { AdminCompanyForm } from "@/components/features/admin-company-form";

const TABLE_ID = "admin-companies";

const COMPANY_TYPE_LABELS: Record<string, string> = {
  platform_operator: "Оператор",
  shipper: "Заказчик",
  carrier: "Перевозчик",
  shipping_line: "Морская линия",
  mixed: "Смешанная",
};

const TYPE_FILTER_OPTIONS = [
  { value: "", label: "Все типы" },
  { value: "shipper", label: "Заказчик" },
  { value: "carrier", label: "Перевозчик" },
  { value: "mixed", label: "Смешанная" },
  { value: "platform_operator", label: "Оператор" },
  { value: "shipping_line", label: "Морская линия" },
];

const STATUS_FILTER_OPTIONS = [
  { value: "", label: "Все статусы" },
  { value: "active", label: "Активна" },
  { value: "pending_approval", label: "На проверке" },
  { value: "rejected", label: "Отклонена" },
  { value: "archived", label: "Архив" },
];

const RISK_DOT_COLORS: Record<string, string> = {
  green: "bg-emerald-500",
  yellow: "bg-amber-500",
  red: "bg-red-500",
};

export type AdminCompanyRow = {
  id: string;
  companyName: string;
  companyType: string;
  inn?: string | null;
  city?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  vatMode?: string | null;
  manager?: string | null;
  managerContact?: string | null;
  status: string;
  riskLevel?: string | null;
  riskHint?: string | null;
  rating?: number | null;
  isBlacklisted?: boolean;
  blacklistReason?: string | null;
  accessState?: string | null;
  accessReason?: string | null;
  profileFillAllowed?: boolean;
  profileNeedsReview?: boolean;
  _count: { users: number };
};

function RatingIndicator({ rating }: { rating?: number | null }) {
  if (rating == null) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  return (
    <span className="inline-flex items-center gap-1 text-sm font-medium">
      <Star size={14} className="fill-amber-400 text-amber-400" />
      {rating.toLocaleString("ru-RU", { maximumFractionDigits: 1 })}
    </span>
  );
}

function ReliabilityIndicator({ level, hint }: { level?: string | null; hint?: string | null }) {
  if (!level || !RISK_DOT_COLORS[level]) {
    return (
      <HoverTooltip text="Надёжность не проверялась. Нажмите «Обновить», чтобы проверить через Контур.Фокус">
        <span
          className="inline-block h-3.5 w-3.5 cursor-help rounded-full bg-slate-300 dark:bg-slate-600"
          aria-label="Надёжность не проверялась"
        />
      </HoverTooltip>
    );
  }

  const tooltip = hint || RISK_LEVEL_HINTS[level as keyof typeof RISK_LEVEL_HINTS] || level;

  return (
    <HoverTooltip text={tooltip}>
      <span
        className={`inline-block h-3.5 w-3.5 cursor-help rounded-full ${RISK_DOT_COLORS[level]}`}
        aria-label={tooltip}
      />
    </HoverTooltip>
  );
}

const MANUAL_LEVEL_PROMPT =
  "Контур.Фокус недоступен. Укажите уровень вручную: green (зелёный), yellow (жёлтый) или red (красный). Оставьте пустым для отмены.";

export function AdminCompaniesTable({ companies }: { companies: AdminCompanyRow[] }) {
  const router = useRouter();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [cityFilter, setCityFilter] = useState("");
  const [search, setSearch] = useState("");
  const cols = useResizableColumns(TABLE_ID, {
    name: 16,
    type: 10,
    inn: 9,
    city: 8,
    manager: 11,
    risk: 6,
    rating: 7,
    users: 7,
    status: 9,
    actions: 9,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);
  const w = cols.widths;
  const th = "pb-3 pr-4 text-muted-foreground";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const cityQ = cityFilter.trim().toLowerCase();
    return companies.filter((c) => {
      if (typeFilter && c.companyType !== typeFilter) return false;
      if (statusFilter && c.status !== statusFilter) return false;
      if (cityQ && !(c.city || "").toLowerCase().includes(cityQ)) return false;
      if (q) {
        const haystack = `${c.companyName} ${c.inn || ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [companies, typeFilter, statusFilter, cityFilter, search]);

  const [blacklistBusyId, setBlacklistBusyId] = useState<string | null>(null);
  const [riskBusyId, setRiskBusyId] = useState<string | null>(null);

  async function handleRefreshRisk(company: AdminCompanyRow, manualLevel?: string) {
    setRiskBusyId(company.id);
    try {
      const res = await fetch(`/api/companies/${company.id}/refresh-risk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(manualLevel ? { manualLevel } : {}),
      });
      const data = await res.json();

      if (!res.ok) {
        if (res.status === 502 && !manualLevel) {
          const input = prompt(MANUAL_LEVEL_PROMPT, company.riskLevel || "yellow");
          if (input === null || input.trim() === "") return;
          const level = input.trim().toLowerCase();
          if (!["green", "yellow", "red"].includes(level)) {
            alert("Допустимые значения: green, yellow, red");
            return;
          }

          const retry = await fetch(`/api/companies/${company.id}/refresh-risk`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ manualLevel: level }),
          });
          const retryData = await retry.json();
          if (!retry.ok) {
            alert(retryData.error || "Не удалось сохранить уровень надёжности");
            return;
          }
          router.refresh();
          return;
        }

        alert(data.error || "Не удалось обновить надёжность");
        return;
      }

      router.refresh();
    } catch {
      alert("Ошибка соединения при обновлении надёжности");
    } finally {
      setRiskBusyId(null);
    }
  }

  async function handleSetAccess(company: AdminCompanyRow, accessState: "operational" | "restricted_new_ops" | "emergency_blocked") {
    let reason = company.accessReason || company.blacklistReason || "";
    if (accessState !== "operational") {
      const input = prompt(
        accessState === "emergency_blocked"
          ? "Причина экстренной блокировки (вход закроется):"
          : "Причина ограничения новых операций (текущие рейсы можно завершать):",
        reason
      );
      if (input === null) return;
      reason = input.trim();
      if (!reason) {
        alert("Укажите причину");
        return;
      }
    }
    setBlacklistBusyId(company.id);
    const res = await fetch(`/api/companies/${company.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accessState, accessReason: reason }),
    });
    const data = await res.json();
    setBlacklistBusyId(null);
    if (!res.ok) {
      alert(data.error || "Ошибка обновления доступа");
      return;
    }
    router.refresh();
  }

  async function handleToggleBlacklist(company: AdminCompanyRow) {
    const blocked = company.accessState === "emergency_blocked" || company.isBlacklisted;
    await handleSetAccess(company, blocked ? "operational" : "emergency_blocked");
  }

  async function handleDelete(company: AdminCompanyRow) {
    if (company.companyType === "platform_operator") return;
    if (!confirm(`Удалить компанию «${company.companyName}»?`)) return;

    setDeletingId(company.id);
    const res = await fetch(`/api/companies/${company.id}`, { method: "DELETE" });
    const data = await res.json();

    if (!res.ok) {
      alert(data.error || "Ошибка удаления");
      setDeletingId(null);
      return;
    }

    router.refresh();
    setDeletingId(null);
  }

  const pendingCount = useMemo(
    () => companies.filter((c) => c.status === "pending_approval").length,
    [companies]
  );

  return (
    <div className="space-y-3">
      {pendingCount > 0 && (
        <Link
          href="/admin/registrations"
          className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 transition-colors hover:bg-amber-100 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200 dark:hover:bg-amber-500/20"
        >
          <ShieldCheck size={18} className="shrink-0" />
          <span>
            {pendingCount === 1
              ? "1 заявка на регистрацию ожидает проверки"
              : `${pendingCount} заявки(-ок) на регистрацию ожидают проверки`}
          </span>
          <span className="ml-auto font-medium underline underline-offset-2">Перейти к проверке →</span>
        </Link>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[180px] flex-1">
          <Input
            label="Поиск"
            placeholder="Название или ИНН"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="w-44">
          <Select
            label="Тип"
            options={TYPE_FILTER_OPTIONS}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          />
        </div>
        <div className="w-40">
          <Select
            label="Статус"
            options={STATUS_FILTER_OPTIONS}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          />
        </div>
        <div className="w-44">
          <Input
            label="Город"
            placeholder="Город"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="overflow-x-auto">
        <table
          data-table-id={TABLE_ID}
          className="w-full table-fixed min-w-[960px]"
          style={{ fontSize: `${fontSizePx}px` }}
        >
          <colgroup>
            {Object.entries(w).map(([k, pct]) => (
              <col key={k} style={{ width: `${pct}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-border text-left">
              <ResizableTh colKey="name" width={w.name} onResizeStart={cols.startResize} className={th}>Название</ResizableTh>
              <ResizableTh colKey="type" width={w.type} onResizeStart={cols.startResize} className={th}>Тип</ResizableTh>
              <ResizableTh colKey="inn" width={w.inn} onResizeStart={cols.startResize} className={th}>ИНН</ResizableTh>
              <ResizableTh colKey="city" width={w.city} onResizeStart={cols.startResize} className={th}>Город</ResizableTh>
              <ResizableTh colKey="manager" width={w.manager} onResizeStart={cols.startResize} className={th}>Менеджер</ResizableTh>
              <ResizableTh colKey="risk" width={w.risk} onResizeStart={cols.startResize} className={th}>Надёжность</ResizableTh>
              <ResizableTh colKey="rating" width={w.rating} onResizeStart={cols.startResize} className={th}>Рейтинг</ResizableTh>
              <ResizableTh colKey="users" width={w.users} onResizeStart={cols.startResize} className={th}>Пользователи</ResizableTh>
              <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
              <ResizableTh colKey="actions" width={w.actions} onResizeStart={cols.startResize} className={th} />
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-muted-foreground">
                  Компании не найдены
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className={`border-b border-border/50 ${c.accessState === "emergency_blocked" || c.isBlacklisted ? "bg-red-500/5" : c.accessState === "restricted_new_ops" ? "bg-amber-500/5" : ""}`}>
                  <td className="py-3 pr-4 font-medium">
                    <span className="inline-flex items-center gap-1.5">
                      {c.companyName}
                      {c.profileNeedsReview && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                          реквизиты на проверке
                        </span>
                      )}
                      {(c.accessState === "emergency_blocked" || c.isBlacklisted) && (
                        <HoverTooltip text={c.accessReason || c.blacklistReason || "Экстренная блокировка"}>
                          <span className="inline-flex items-center gap-1 rounded-full border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
                            <Ban size={10} /> Блок
                          </span>
                        </HoverTooltip>
                      )}
                      {c.accessState === "restricted_new_ops" && (
                        <HoverTooltip text={c.accessReason || "Новые операции ограничены"}>
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                            Огр.
                          </span>
                        </HoverTooltip>
                      )}
                    </span>
                  </td>
                  <td className="py-3 pr-4">{COMPANY_TYPE_LABELS[c.companyType] || c.companyType}</td>
                  <td className="py-3 pr-4">{c.inn || "—"}</td>
                  <td className="py-3 pr-4">{c.city || "—"}</td>
                  <td className="py-3 pr-4">
                    {c.manager ? (
                      <span>
                        {c.manager}
                        {c.managerContact ? (
                          <span className="block text-xs text-muted-foreground">{c.managerContact}</span>
                        ) : null}
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-3 pr-4">
                    <div className="flex items-center gap-1.5">
                      <ReliabilityIndicator level={c.riskLevel} hint={c.riskHint} />
                      <button
                        type="button"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground disabled:opacity-50"
                        title="Обновить надёжность (Контур.Фокус)"
                        disabled={riskBusyId === c.id || !c.inn}
                        onClick={() => void handleRefreshRisk(c)}
                      >
                        {riskBusyId === c.id ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <RefreshCw size={12} />
                        )}
                      </button>
                    </div>
                  </td>
                  <td className="py-3 pr-4">
                    <RatingIndicator rating={c.rating} />
                  </td>
                  <td className="py-3 pr-4">{c._count.users}</td>
                  <td className="py-3 pr-4">
                    <Badge status={c.status} label={COMPANY_STATUS_LABELS[c.status] || c.status} />
                  </td>
                  <td className="py-3">
                    <div className="flex items-center gap-1">
                      {c.profileNeedsReview && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Реквизиты проверены"
                          onClick={async () => {
                            const res = await fetch(`/api/companies/${c.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ profileNeedsReview: false }),
                            });
                            if (!res.ok) {
                              const data = await res.json();
                              alert(data.error || "Не удалось снять отметку");
                              return;
                            }
                            router.refresh();
                          }}
                        >
                          <ShieldCheck size={16} className="text-amber-600" />
                        </Button>
                      )}
                      <AdminCompanyForm
                        company={c}
                        trigger={(openForm) => (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={openForm}
                            title="Редактировать компанию"
                          >
                            <Pencil size={16} />
                          </Button>
                        )}
                      />
                      {c.companyType !== "platform_operator" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={c.accessState === "restricted_new_ops" ? "text-amber-700" : "text-muted-foreground"}
                          disabled={blacklistBusyId === c.id}
                          onClick={() =>
                            void handleSetAccess(
                              c,
                              c.accessState === "restricted_new_ops" ? "operational" : "restricted_new_ops"
                            )
                          }
                          title={
                            c.accessState === "restricted_new_ops"
                              ? "Снять ограничение новых операций"
                              : "Ограничить новые операции"
                          }
                        >
                          <ShieldOff size={16} />
                        </Button>
                      )}
                      {c.companyType !== "platform_operator" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={c.accessState === "emergency_blocked" || c.isBlacklisted ? "text-red-600" : "text-muted-foreground"}
                          disabled={blacklistBusyId === c.id}
                          onClick={() => void handleToggleBlacklist(c)}
                          title={c.accessState === "emergency_blocked" || c.isBlacklisted ? "Снять экстренную блокировку" : "Экстренная блокировка"}
                        >
                          <Ban size={16} />
                        </Button>
                      )}
                      {c.status === "rejected" || c.status === "archived" ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          title="Восстановить без дубля"
                          onClick={async () => {
                            if (!confirm("Восстановить компанию для заполнения профиля?")) return;
                            const res = await fetch(`/api/companies/${c.id}/reactivate`, {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ operational: false }),
                            });
                            if (!res.ok) {
                              const data = await res.json();
                              alert(data.error || "Не удалось восстановить");
                              return;
                            }
                            router.refresh();
                          }}
                        >
                          Восст.
                        </Button>
                      ) : null}
                      {c.companyType !== "platform_operator" && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                          disabled={deletingId === c.id}
                          onClick={() => void handleDelete(c)}
                          title="Удалить компанию"
                        >
                          <Trash2 size={16} />
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
