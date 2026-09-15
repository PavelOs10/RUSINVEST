"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Calendar,
  Check,
  Mail,
  MailCheck,
  MailWarning,
  Phone,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { Badge, Button, EmptyState, Tabs, Textarea } from "@/components/ui";
import { COMPANY_STATUS_LABELS, ROLE_LABELS } from "@/lib/constants";

const COMPANY_TYPE_LABELS: Record<string, string> = {
  carrier: "Перевозчик",
  shipper: "Заказчик",
};

type RegistrationUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: string;
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  createdAt: string;
};

export type RegistrationCompany = {
  id: string;
  companyName: string;
  companyType: string;
  inn?: string | null;
  city?: string | null;
  address?: string | null;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  status: string;
  rejectionReason?: string | null;
  approvedAt?: string | null;
  approvedBy?: { fullName: string } | null;
  profileFillAllowed?: boolean;
  dataRequestNote?: string | null;
  createdAt: string;
  users: RegistrationUser[];
};

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    timeZone: "Europe/Moscow",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function EmailBadge({ user }: { user: RegistrationUser }) {
  if (user.emailVerified) {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm text-emerald-600 dark:text-emerald-400">
        <MailCheck size={15} />
        Почта подтверждена
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm text-amber-600 dark:text-amber-400">
      <MailWarning size={15} />
      Почта не подтверждена
    </span>
  );
}

function RegistrationCard({
  company,
  onApprove,
  onReject,
  onRequestData,
  onApproveUser,
  onRejectUser,
  busy,
}: {
  company: RegistrationCompany;
  onApprove: (id: string) => void;
  onReject: (id: string, reason: string) => void;
  onRequestData: (id: string) => void;
  onApproveUser: (id: string) => void;
  onRejectUser: (id: string) => void;
  busy: boolean;
}) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const owner = company.users[0];
  const joinRequests = company.status === "active"
    ? company.users.filter((user) => user.status === "pending_approval")
    : [];

  return (
    <div className="rounded-2xl border border-border bg-surface shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-6 py-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-brand/10 p-2.5 text-brand shrink-0">
            <Building2 size={20} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-semibold text-foreground">{company.companyName}</h3>
              <Badge status={company.status} label={COMPANY_STATUS_LABELS[company.status] || company.status} />
              <span className="text-xs text-muted-foreground">
                {COMPANY_TYPE_LABELS[company.companyType] || company.companyType}
              </span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Calendar size={13} />
              Заявка подана {formatDateTime(company.createdAt)}
            </p>
          </div>
        </div>

        {company.status === "pending_approval" && !rejecting && (
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => onRequestData(company.id)} disabled={busy}>
              Запросить данные
            </Button>
            <Button size="sm" variant="danger" onClick={() => setRejecting(true)} disabled={busy}>
              <X size={15} />
              Отклонить
            </Button>
            <Button size="sm" onClick={() => onApprove(company.id)} disabled={busy}>
              <Check size={15} />
              Одобрить доступ
            </Button>
          </div>
        )}
      </div>

      {joinRequests.length > 0 && (
        <div className="border-t border-border px-6 py-5">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Запросы доступа к существующей компании
          </h4>
          <div className="space-y-3">
            {joinRequests.map((user) => (
              <div key={user.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
                <div className="text-sm">
                  <p className="font-medium">{user.fullName}</p>
                  <p className="text-muted-foreground">{user.email} · {user.phone}</p>
                  <EmailBadge user={user} />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => onRejectUser(user.id)}>
                    Отклонить
                  </Button>
                  <Button size="sm" disabled={busy || !user.emailVerified} onClick={() => onApproveUser(user.id)}>
                    Одобрить доступ
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-6 px-6 py-5 sm:grid-cols-2">
        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Данные компании</h4>
          <dl className="space-y-1.5 text-sm">
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted-foreground">ИНН</dt>
              <dd className="font-medium">{company.inn || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted-foreground">Город</dt>
              <dd>{company.city || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted-foreground">Адрес</dt>
              <dd>{company.address || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted-foreground">Тел. компании</dt>
              <dd>{company.phone || "—"}</dd>
            </div>
            <div className="flex gap-2">
              <dt className="w-28 shrink-0 text-muted-foreground">Email компании</dt>
              <dd>{company.email || "—"}</dd>
            </div>
          </dl>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Контактное лицо (владелец учётной записи)</h4>
          {owner ? (
            <dl className="space-y-1.5 text-sm">
              <div className="flex items-center gap-2">
                <User size={14} className="text-muted-foreground" />
                <span className="font-medium">{owner.fullName}</span>
                <span className="text-xs text-muted-foreground">· {ROLE_LABELS[owner.role] || owner.role}</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail size={14} className="text-muted-foreground" />
                <span>{owner.email}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone size={14} className="text-muted-foreground" />
                <span>{owner.phone}</span>
              </div>
              <div className="pt-1">
                <EmailBadge user={owner} />
              </div>
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">Пользователь не найден</p>
          )}
        </div>
      </div>

      {company.profileFillAllowed && company.status === "pending_approval" && (
        <div className="mx-6 mb-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Вход для заполнения профиля открыт, операционный допуск закрыт.
          {company.dataRequestNote ? ` Запрос: ${company.dataRequestNote}` : ""}
        </div>
      )}
      {company.status === "rejected" && (
        <div className="mx-6 mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          <p className="font-medium">Заявка отклонена{company.approvedBy ? ` — ${company.approvedBy.fullName}` : ""}</p>
          {company.rejectionReason && <p className="mt-1">{company.rejectionReason}</p>}
        </div>
      )}

      {company.status === "active" && company.approvedBy && (
        <div className="mx-6 mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          Доступ одобрен: {company.approvedBy.fullName}
          {company.approvedAt ? `, ${formatDateTime(company.approvedAt)}` : ""}
        </div>
      )}

      {rejecting && (
        <div className="mx-6 mb-5 space-y-3 rounded-xl border border-border bg-surface-hover/50 p-4">
          <Textarea
            label="Причина отклонения (будет доступна только администратору)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Например: неверные реквизиты компании, не подтверждён ИНН…"
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="danger"
              disabled={busy}
              onClick={() => {
                onReject(company.id, reason);
                setRejecting(false);
                setReason("");
              }}
            >
              Подтвердить отклонение
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setRejecting(false)}>
              Отмена
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RegistrationsReviewPanel({ companies }: { companies: RegistrationCompany[] }) {
  const router = useRouter();
  const [tab, setTab] = useState("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const counts = useMemo(
    () => ({
      pending: companies.filter(
        (c) => c.status === "pending_approval" || c.users.some((user) => user.status === "pending_approval")
      ).length,
      active: companies.filter((c) => c.status === "active").length,
      rejected: companies.filter((c) => c.status === "rejected").length,
    }),
    [companies]
  );

  const filtered = useMemo(() => {
    if (tab === "pending") {
      return companies.filter(
        (c) => c.status === "pending_approval" || c.users.some((user) => user.status === "pending_approval")
      );
    }
    if (tab === "active") return companies.filter((c) => c.status === "active");
    if (tab === "rejected") return companies.filter((c) => c.status === "rejected");
    return companies;
  }, [companies, tab]);

  async function handleApprove(id: string) {
    setBusyId(id);
    setError("");
    const res = await fetch(`/api/companies/${id}/approve`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось одобрить заявку");
      setBusyId(null);
      return;
    }
    router.refresh();
    setBusyId(null);
  }

  async function handleRequestData(id: string) {
    const note = prompt("Что нужно дополнить в профиле?");
    if (note === null) return;
    if (!note.trim()) {
      setError("Укажите, какие данные запросить");
      return;
    }
    setBusyId(id);
    setError("");
    const res = await fetch(`/api/companies/${id}/request-data`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: note.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось запросить данные");
      setBusyId(null);
      return;
    }
    router.refresh();
    setBusyId(null);
  }

  async function handleReject(id: string, reason: string) {
    setBusyId(id);
    setError("");
    const res = await fetch(`/api/companies/${id}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось отклонить заявку");
      setBusyId(null);
      return;
    }
    router.refresh();
    setBusyId(null);
  }

  async function updateJoinRequest(id: string, status: "active" | "blocked", rejectionReason?: string) {
    setBusyId(id);
    setError("");
    const res = await fetch(`/api/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, rejectionReason }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось обработать запрос доступа");
    router.refresh();
    setBusyId(null);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Заявки на регистрацию</h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          Проверка данных перевозчиков и заказчиков, зарегистрировавшихся самостоятельно на странице входа
        </p>
      </div>

      <Tabs
        tabs={[
          { id: "pending", label: "На проверке", count: counts.pending },
          { id: "active", label: "Одобренные", count: counts.active },
          { id: "rejected", label: "Отклонённые", count: counts.rejected },
        ]}
        active={tab}
        onChange={setTab}
      />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ShieldCheck size={32} />}
          title={tab === "pending" ? "Нет заявок на проверке" : "Список пуст"}
          description="Здесь появятся компании, которые прошли самостоятельную регистрацию на странице входа"
        />
      ) : (
        <div className="space-y-4">
          {filtered.map((company) => (
            <RegistrationCard
              key={company.id}
              company={company}
              onApprove={handleApprove}
              onReject={handleReject}
              onRequestData={handleRequestData}
              onApproveUser={(id) => updateJoinRequest(id, "active")}
              onRejectUser={(id) => {
                const reason = prompt("Укажите причину отклонения запроса доступа:");
                if (reason === null) return;
                if (reason.trim().length < 5) {
                  setError("Причина должна содержать не менее 5 символов");
                  return;
                }
                void updateJoinRequest(id, "blocked", reason.trim());
              }}
              busy={busyId === company.id || company.users.some((user) => user.id === busyId)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
