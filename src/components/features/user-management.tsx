"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Shield, Trash2, UserPlus } from "lucide-react";
import { DialogModal } from "@/components/ui/dialog-modal";
import { Pagination } from "@/components/ui/pagination";
import { COMPANY_STAFF_ROLE_HINTS } from "@/lib/status-semantics";
import { SHIPPER_PERMISSION_MATRIX } from "@/lib/shipper-access";
import {
  Button,
  Input,
  Select,
  Badge,
  PageHeader,
  Card,
  EmptyState,
  LoadingSpinner,
} from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { ResizableTh } from "@/components/ui/resizable-th";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ROLE_LABELS, USER_STATUS_LABELS, companyStaffRoleLabel } from "@/lib/constants";
import {
  ALL_MANAGEABLE_ROLES,
  DISPATCHER_MANAGEABLE_ROLES,
  SHIPPER_COMPANY_MANAGEABLE_ROLES,
  CARRIER_COMPANY_MANAGEABLE_ROLES,
  companyTypesForRole,
} from "@/lib/user-management";

interface Company {
  id: string;
  companyName: string;
  companyType: string;
}

interface UserRow {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: string;
  staffRole?: string | null;
  status: string;
  companyId: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  company: { companyName: string; companyType: string; status: string };
  totpEnabled?: boolean;
  canOverrideTripResources?: boolean;
  canCreateOrders?: boolean;
  ownOrdersOnly?: boolean;
  customRoleLabel?: string | null;
  department?: string | null;
  permissionOverrides?: Record<string, boolean> | null;
  canManageFinance?: boolean;
}

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: string;
  companyId: string;
  status: string;
  staffRole: string;
  canOverrideTripResources: boolean;
  canCreateOrders: boolean;
  ownOrdersOnly: boolean;
  customRoleLabel: string;
  department: string;
  permissionOverrides: Record<string, "" | "true" | "false">;
  canManageFinance: boolean;
}

const EMPTY_FORM: FormState = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  role: "shipper",
  companyId: "",
  status: "active",
  staffRole: "director",
  canOverrideTripResources: false,
  canCreateOrders: true,
  ownOrdersOnly: false,
  customRoleLabel: "",
  department: "",
  permissionOverrides: {},
  canManageFinance: false,
};

export function UserManagement({
  actorRole,
  title,
  subtitle,
}: {
  actorRole: "admin" | "dispatcher" | "shipper" | "carrier_owner";
  title: string;
  subtitle: string;
}) {
  // P1: заказчик/перевозчик управляет сотрудниками только своей компании — без выбора
  // компании в форме и без доступа к чужим ролям (админ/диспетчер/другой тип компании).
  const companyScoped = actorRole === "shipper" || actorRole === "carrier_owner";
  const manageableRoles =
    actorRole === "admin"
      ? ALL_MANAGEABLE_ROLES
      : actorRole === "dispatcher"
        ? DISPATCHER_MANAGEABLE_ROLES
        : actorRole === "shipper"
          ? SHIPPER_COMPANY_MANAGEABLE_ROLES
          : CARRIER_COMPANY_MANAGEABLE_ROLES;

  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>({
    ...EMPTY_FORM,
    role: manageableRoles[0],
  });
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;
  const [confirmUser, setConfirmUser] = useState<UserRow | null>(null);
  const [securityUser, setSecurityUser] = useState<UserRow | null>(null);
  const [securitySessions, setSecuritySessions] = useState<Array<{ id: string; userAgent?: string | null; lastSeenAt: string; revokedAt?: string | null }>>([]);
  const [personalDataConsent, setPersonalDataConsent] = useState(false);
  const tableId = actorRole === "admin" ? "admin-users" : "dispatcher-users";
  const cols = useResizableColumns(tableId, {
    check: 4, name: 16, email: 22, phone: 12, role: 12, company: 14, status: 10, actions: 10,
  });
  const { fontSizePx } = useTableFontSize(tableId, 12);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (roleFilter) {
      if (companyScoped) params.set("staffRole", roleFilter);
      else params.set("role", roleFilter);
    }
    params.set("page", String(page));
    params.set("pageSize", String(pageSize));
    const res = await fetch(`/api/users?${params}`);
    const data = await res.json();
    if (Array.isArray(data)) {
      setUsers(data);
      setTotal(data.length);
    } else {
      setUsers(Array.isArray(data.items) ? data.items : []);
      setTotal(Number(data.total) || 0);
    }
    setLoading(false);
  }, [search, roleFilter, page]);

  useEffect(() => {
    if (companyScoped) return;
    fetch("/api/companies")
      .then((r) => r.json())
      .then((data) => setCompanies(Array.isArray(data) ? data : []));
  }, [companyScoped]);

  useEffect(() => {
    const timer = setTimeout(loadUsers, 300);
    return () => clearTimeout(timer);
  }, [loadUsers]);

  const filteredCompanies = useMemo(() => {
    const types = companyTypesForRole(form.role as import("@prisma/client").UserRole);
    return companies.filter((c) => types.includes(c.companyType as never));
  }, [companies, form.role]);

  function openCreate() {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, role: manageableRoles[0] });
    setPersonalDataConsent(false);
    setError("");
    setShowForm(true);
  }

  function openEdit(user: UserRow) {
    setEditingId(user.id);
    setForm({
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      password: "",
      role: user.role,
      companyId: user.companyId,
      status: user.status,
      staffRole: user.staffRole || (user.role === "driver_light" ? "driver" : "director"),
      canOverrideTripResources: Boolean(user.canOverrideTripResources),
      canCreateOrders: user.canCreateOrders !== false,
      ownOrdersOnly: Boolean(user.ownOrdersOnly),
      customRoleLabel: user.customRoleLabel || "",
      department: user.department || "",
      permissionOverrides: Object.fromEntries(
        SHIPPER_PERMISSION_MATRIX.map((row) => {
          const value = user.permissionOverrides?.[row.id];
          return [row.id, value === true ? "true" : value === false ? "false" : ""];
        })
      ),
      canManageFinance: user.canManageFinance === true,
    });
    setError("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setPersonalDataConsent(false);
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId && !personalDataConsent) {
      setError("Необходимо подтвердить согласие на обработку персональных данных");
      return;
    }
    setSaving(true);
    setError("");

    const payload: Record<string, unknown> = {
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
      role: form.role,
      status: form.status,
    };
    if (!companyScoped) payload.companyId = form.companyId;
    if (form.password) payload.password = form.password;
    if (!editingId) payload.personalDataConsent = "true";
    if (!editingId || form.password) payload.mustChangePassword = "true";
    if (companyScoped && form.staffRole) payload.staffRole = form.staffRole;
    if (actorRole === "admin") payload.canOverrideTripResources = form.canOverrideTripResources;
    if (actorRole === "shipper") payload.canCreateOrders = form.canCreateOrders;
    if (actorRole === "shipper") {
      payload.ownOrdersOnly = form.ownOrdersOnly;
      payload.customRoleLabel = form.customRoleLabel;
      payload.department = form.department;
      const overrides: Record<string, boolean> = {};
      for (const [key, value] of Object.entries(form.permissionOverrides)) {
        if (value === "true") overrides[key] = true;
        if (value === "false") overrides[key] = false;
      }
      payload.permissionOverrides = Object.keys(overrides).length ? overrides : null;
    }
    if (actorRole === "admin" && form.role === "dispatcher") {
      payload.canManageFinance = form.canManageFinance;
    }

    const res = await fetch(editingId ? `/api/users/${editingId}` : "/api/users", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Ошибка сохранения");
      setSaving(false);
      return;
    }

    closeForm();
    await loadUsers();
    setSaving(false);
  }

  async function handleDelete(user: UserRow) {
    setConfirmUser(user);
  }

  async function confirmDelete() {
    if (!confirmUser) return;
    const res = await fetch(`/api/users/${confirmUser.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Ошибка удаления");
      return;
    }
    setConfirmUser(null);
    setSelected((ids) => ids.filter((id) => id !== confirmUser.id));
    await loadUsers();
  }

  async function bulkStatus(action: "block" | "unblock") {
    if (!selected.length) return;
    const res = await fetch("/api/users/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: selected, action }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Не удалось выполнить действие");
      return;
    }
    setSelected([]);
    await loadUsers();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        subtitle={subtitle}
        search={search}
        onSearchChange={setSearch}
        action={
          <Button onClick={openCreate}>
            <UserPlus size={18} />
            Добавить пользователя
          </Button>
        }
      />

      {actorRole === "shipper" && (
        <Card>
          <h2 className="text-sm font-semibold">Матрица прав</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Одна компания на кабинет. Данные другого юрлица сюда не попадают. Сервер проверяет права, не только меню.
          </p>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Действие</th>
                  <th className="py-2 pr-3 font-medium">Директор</th>
                  <th className="py-2 pr-3 font-medium">Логист</th>
                  <th className="py-2 pr-3 font-medium">Администратор</th>
                  <th className="py-2 font-medium">Бухгалтер</th>
                </tr>
              </thead>
              <tbody>
                {SHIPPER_PERMISSION_MATRIX.map((row) => (
                  <tr key={row.id} className="border-b border-border/50">
                    <td className="py-2 pr-3">{row.label}</td>
                    <td className="py-2 pr-3">{row.director ? "да" : "нет"}</td>
                    <td className="py-2 pr-3">{row.dispatcher ? "да" : "нет"}</td>
                    <td className="py-2 pr-3">{row.administrator ? "да" : "нет"}</td>
                    <td className="py-2">{row.accountant ? "да" : "нет"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-3">
        <Select
          options={[
            { value: "", label: "Все роли" },
            ...(companyScoped
              ? (actorRole === "carrier_owner"
                  ? ["director", "dispatcher", "driver", "administrator"]
                  : actorRole === "shipper"
                    ? ["director", "dispatcher", "administrator", "accountant"]
                    : ["director", "dispatcher", "administrator"]
                ).map((r) => ({
                  value: r,
                  label: companyStaffRoleLabel(r, actorRole === "shipper" ? "shipper" : "carrier_owner"),
                }))
              : manageableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))),
          ]}
          value={roleFilter}
          onChange={(e) => {
            setPage(1);
            setRoleFilter(e.target.value);
          }}
          className="w-48"
        />
        {selected.length > 0 && actorRole === "admin" && (
          <>
            <Button type="button" variant="secondary" size="sm" onClick={() => void bulkStatus("block")}>
              Заблокировать выбранных ({selected.length})
            </Button>
            <Button type="button" variant="secondary" size="sm" onClick={() => void bulkStatus("unblock")}>
              Разблокировать
            </Button>
          </>
        )}
      </div>

      {showForm && (
        <Card
          title={editingId ? "Редактирование пользователя" : "Новый пользователь"}
          action={
            <Button variant="ghost" size="sm" onClick={closeForm}>
              Закрыть
            </Button>
          }
        >
          <form onSubmit={handleSubmit} className="grid gap-4 sm:grid-cols-2">
            <Input
              label="ФИО"
              value={form.fullName}
              onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              required
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <Input
              label="Телефон"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              required
            />
            <Input
              label={editingId ? "Новый пароль (необязательно)" : "Пароль"}
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={editingId ? "Оставьте пустым, чтобы не менять" : "demo123"}
              required={!editingId}
            />
            <Select
              label="Роль"
              options={
                companyScoped
                  ? (actorRole === "carrier_owner"
                      ? ["director", "dispatcher", "driver", "administrator"]
                      : actorRole === "shipper"
                        ? ["director", "dispatcher", "administrator", "accountant"]
                        : ["director", "dispatcher", "administrator"]
                    ).map((r) => ({
                      value: r,
                      label: companyStaffRoleLabel(r, actorRole === "shipper" ? "shipper" : "carrier_owner"),
                    }))
                  : manageableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))
              }
              value={companyScoped ? form.staffRole : form.role}
              onChange={(e) =>
                companyScoped
                  ? setForm({ ...form, staffRole: e.target.value })
                  : setForm({ ...form, role: e.target.value, companyId: "" })
              }
              required
            />
            {companyScoped && (
              <p className="text-xs text-muted-foreground sm:col-span-2">
                {COMPANY_STAFF_ROLE_HINTS[form.staffRole]}
              </p>
            )}
            {actorRole === "shipper" && form.staffRole === "accountant" && (
              <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.canCreateOrders}
                  onChange={(e) => setForm({ ...form, canCreateOrders: e.target.checked })}
                />
                <span>
                  Разрешить создавать заявки
                  <span className="block text-xs text-muted-foreground">
                    По умолчанию бухгалтер видит заявки и финансы, но не создаёт перевозки.
                  </span>
                </span>
              </label>
            )}
            {actorRole === "shipper" && (
              <>
                <Input
                  label="Своя должность"
                  value={form.customRoleLabel}
                  onChange={(e) => setForm({ ...form, customRoleLabel: e.target.value })}
                  placeholder="Например: логист филиала"
                />
                <Input
                  label="Отдел"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
                <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={form.ownOrdersOnly}
                    onChange={(e) => setForm({ ...form, ownOrdersOnly: e.target.checked })}
                  />
                  <span>
                    Только свои заявки
                    <span className="block text-xs text-muted-foreground">
                      Сотрудник видит заявки, документы и счета, которые создал сам.
                    </span>
                  </span>
                </label>
                <div className="sm:col-span-2 space-y-2">
                  <p className="text-sm font-medium">Права сверх должности</p>
                  {SHIPPER_PERMISSION_MATRIX.map((row) => (
                    <label key={row.id} className="flex items-center justify-between gap-3 text-sm">
                      <span>{row.label}</span>
                      <select
                        className="rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                        value={form.permissionOverrides[row.id] || ""}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            permissionOverrides: {
                              ...form.permissionOverrides,
                              [row.id]: e.target.value as "" | "true" | "false",
                            },
                          })
                        }
                      >
                        <option value="">По должности</option>
                        <option value="true">Разрешить</option>
                        <option value="false">Запретить</option>
                      </select>
                    </label>
                  ))}
                </div>
              </>
            )}
            {actorRole === "admin" && form.role === "dispatcher" && (
              <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.canManageFinance}
                  onChange={(e) => setForm({ ...form, canManageFinance: e.target.checked })}
                />
                <span>
                  Финансовое право диспетчера РУСИНВЕСТ
                  <span className="block text-xs text-muted-foreground">
                    Без явной галочки диспетчер не одобряет исключения по лимиту. Порог всё равно задаёт администратор.
                  </span>
                </span>
              </label>
            )}
            {!companyScoped && (
              <Select
                label="Компания"
                options={[
                  { value: "", label: "— выберите компанию —" },
                  ...filteredCompanies.map((c) => ({
                    value: c.id,
                    label: c.companyName,
                  })),
                ]}
                value={form.companyId}
                onChange={(e) => setForm({ ...form, companyId: e.target.value })}
                required
              />
            )}
            {actorRole !== "dispatcher" && (
            <Select
              label="Статус"
              options={[
                { value: "active", label: "Активен" },
                { value: "blocked", label: "Заблокирован" },
              ]}
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              required
            />
            )}
            {actorRole === "admin" && (form.role === "dispatcher" || form.role === "admin") && (
              <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={form.canOverrideTripResources}
                  onChange={(e) => setForm({ ...form, canOverrideTripResources: e.target.checked })}
                />
                <span>
                  Право принудительно менять ТС и водителя на рейсе перевозчика
                  <span className="block text-xs text-muted-foreground">
                    Требует причину и пишется в журнал. По умолчанию только у администратора.
                  </span>
                </span>
              </label>
            )}
            {!editingId && (
              <label className="sm:col-span-2 flex items-start gap-3 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={personalDataConsent}
                  onChange={(e) => setPersonalDataConsent(e.target.checked)}
                  required
                />
                <span>
                  Подтверждаю, что от пользователя получено{" "}
                  <Link href="/privacy" target="_blank" className="text-brand hover:underline">
                    согласие на обработку персональных данных
                  </Link>
                </span>
              </label>
            )}
            {error && (
              <div className="sm:col-span-2 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="sm:col-span-2 flex gap-3">
              <Button type="submit" disabled={saving || (!editingId && !personalDataConsent)}>
                {saving ? "Сохранение..." : editingId ? "Сохранить" : "Создать"}
              </Button>
              <Button type="button" variant="secondary" onClick={closeForm}>
                Отмена
              </Button>
            </div>
          </form>
        </Card>
      )}

      <TableCard tableId={tableId} title="Пользователи" noPadding defaultFontSize={12}>
        {loading ? (
          <div className="flex justify-center py-16">
            <LoadingSpinner />
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={<Plus size={32} />}
            title="Добавьте первого сотрудника"
            description="Создайте учётную запись с ролью директора, диспетчера, водителя или администратора"
            action={
              <Button onClick={openCreate}>
                <UserPlus size={18} />
                Добавить первого сотрудника
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table
              data-table-id={tableId}
              className="w-full table-fixed min-w-[920px]"
              style={{ fontSize: `${fontSizePx}px` }}
            >
              <colgroup>
                {Object.entries(cols.widths).map(([k, pct]) => (
                  <col key={k} style={{ width: `${pct}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <ResizableTh colKey="check" width={cols.widths.check} onResizeStart={cols.startResize} className="px-4 py-4">
                    <input
                      type="checkbox"
                      checked={users.length > 0 && selected.length === users.length}
                      onChange={(e) => setSelected(e.target.checked ? users.map((u) => u.id) : [])}
                    />
                  </ResizableTh>
                  <ResizableTh colKey="name" width={cols.widths.name} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">ФИО</ResizableTh>
                  <ResizableTh colKey="email" width={cols.widths.email} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">Email</ResizableTh>
                  <ResizableTh colKey="phone" width={cols.widths.phone} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">Телефон</ResizableTh>
                  <ResizableTh colKey="role" width={cols.widths.role} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">Роль</ResizableTh>
                  {!companyScoped && (
                    <ResizableTh colKey="company" width={cols.widths.company} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">Компания</ResizableTh>
                  )}
                  <ResizableTh colKey="status" width={cols.widths.status} onResizeStart={cols.startResize} className="px-4 py-4 font-medium">Статус</ResizableTh>
                  <ResizableTh colKey="actions" width={cols.widths.actions} onResizeStart={cols.startResize} className="px-4 py-4 font-medium text-right">Действия</ResizableTh>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b border-border/50 hover:bg-surface-hover/50">
                    <td className="px-4 py-4">
                      <input
                        type="checkbox"
                        checked={selected.includes(user.id)}
                        onChange={(e) =>
                          setSelected((prev) => (e.target.checked ? [...prev, user.id] : prev.filter((id) => id !== user.id)))
                        }
                      />
                    </td>
                    <td className="px-4 py-4 font-medium">{user.fullName}</td>
                    <td className="px-4 py-4">
                      <div className="flex flex-col gap-1">
                        <span>{user.email}</span>
                        {user.emailVerified ? (
                          <Badge status="approved" label="Подтверждён" />
                        ) : (
                          <Badge status="pending_approval" label="Не подтверждён" />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-4 whitespace-nowrap">{user.phone}</td>
                    <td className="px-4 py-4">
                      {user.staffRole
                        ? companyStaffRoleLabel(user.staffRole, user.role)
                        : ROLE_LABELS[user.role]}
                    </td>
                    {!companyScoped && <td className="px-4 py-4">{user.company.companyName}</td>}
                    <td className="px-4 py-4">
                      <Badge status={user.status} label={USER_STATUS_LABELS[user.status] || user.status} />
                    </td>
                    <td className="px-4 py-4">
                      <div className="flex justify-end gap-2">
                        {actorRole === "admin" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Сессии и 2FA"
                            onClick={async () => {
                              setSecurityUser(user);
                              const res = await fetch(`/api/users/${user.id}/sessions`);
                              const data = await res.json();
                              setSecuritySessions(data.sessions || []);
                            }}
                          >
                            <Shield size={16} />
                          </Button>
                        )}
                        <Button variant="ghost" size="sm" onClick={() => openEdit(user)}>
                          <Pencil size={16} />
                        </Button>
                        {actorRole !== "dispatcher" && (
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(user)}>
                          <Trash2 size={16} className="text-red-500" />
                        </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pagination page={page} totalPages={Math.max(1, Math.ceil(total / pageSize))} onPage={setPage} totalItems={total} />
          </div>
        )}
      </TableCard>

      <DialogModal
        open={Boolean(securityUser)}
        onClose={() => setSecurityUser(null)}
        title={securityUser ? `Безопасность: ${securityUser.fullName}` : "Безопасность"}
      >
        {securityUser && (
          <div className="space-y-3 text-sm">
            <p>2FA: {securityUser.totpEnabled ? "включена" : "выключена"}</p>
            <p className="text-xs text-muted-foreground">Тип компании не является ролью пользователя. Активный вход не значит, что компания проверена.</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await fetch(`/api/users/${securityUser.id}/sessions`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: "{}" });
                  const res = await fetch(`/api/users/${securityUser.id}/sessions`);
                  const data = await res.json();
                  setSecuritySessions(data.sessions || []);
                }}
              >
                Завершить все сессии
              </Button>
              {securityUser.totpEnabled && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={async () => {
                    if (!confirm("Сбросить 2FA? Secret повторно не показывается.")) return;
                    await fetch(`/api/users/${securityUser.id}/totp`, { method: "DELETE" });
                    setSecurityUser({ ...securityUser, totpEnabled: false });
                  }}
                >
                  Сбросить 2FA
                </Button>
              )}
            </div>
            <ul className="max-h-48 space-y-1 overflow-auto text-xs">
              {securitySessions.map((row) => (
                <li key={row.id} className="flex justify-between gap-2 border-b border-border/50 py-1">
                  <span className="truncate">{row.userAgent || row.id}</span>
                  <span>{row.revokedAt ? "отозвана" : new Date(row.lastSeenAt).toLocaleString("ru-RU")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </DialogModal>
      <DialogModal
        open={Boolean(confirmUser)}
        onClose={() => setConfirmUser(null)}
        title="Деактивировать сотрудника?"
      >
        {confirmUser && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Сотрудник <span className="font-semibold text-foreground">{confirmUser.fullName}</span> потеряет доступ к кабинету.
            Связанные рейсы и документы сохранятся. Если есть активные рейсы, удаление будет отклонено — используйте блокировку.
          </p>
        )}
      </DialogModal>
    </div>
  );
}
