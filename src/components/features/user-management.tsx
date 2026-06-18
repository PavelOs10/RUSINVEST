"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, UserPlus } from "lucide-react";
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
import { ROLE_LABELS } from "@/lib/constants";
import {
  ALL_MANAGEABLE_ROLES,
  DISPATCHER_MANAGEABLE_ROLES,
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
  status: string;
  companyId: string;
  company: { companyName: string; companyType: string };
}

interface FormState {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  role: string;
  companyId: string;
  status: string;
}

const EMPTY_FORM: FormState = {
  fullName: "",
  email: "",
  phone: "",
  password: "",
  role: "shipper",
  companyId: "",
  status: "active",
};

export function UserManagement({
  actorRole,
  title,
  subtitle,
}: {
  actorRole: "admin" | "dispatcher";
  title: string;
  subtitle: string;
}) {
  const manageableRoles =
    actorRole === "admin" ? ALL_MANAGEABLE_ROLES : DISPATCHER_MANAGEABLE_ROLES;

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
  const tableId = actorRole === "admin" ? "admin-users" : "dispatcher-users";
  const cols = useResizableColumns(tableId, {
    name: 16, email: 18, phone: 12, role: 12, company: 18, status: 10, actions: 10,
  });
  const { fontSizePx } = useTableFontSize(tableId, 12);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (roleFilter) params.set("role", roleFilter);
    const res = await fetch(`/api/users?${params}`);
    const data = await res.json();
    setUsers(Array.isArray(data) ? data : []);
    setLoading(false);
  }, [search, roleFilter]);

  useEffect(() => {
    fetch("/api/companies")
      .then((r) => r.json())
      .then((data) => setCompanies(Array.isArray(data) ? data : []));
  }, []);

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
    });
    setError("");
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditingId(null);
    setError("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");

    const payload: Record<string, string> = {
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
      role: form.role,
      companyId: form.companyId,
      status: form.status,
    };
    if (form.password) payload.password = form.password;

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
    if (!confirm(`Удалить пользователя ${user.fullName}?`)) return;

    const res = await fetch(`/api/users/${user.id}`, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Ошибка удаления");
      return;
    }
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

      <div className="flex flex-wrap gap-3">
        <Select
          options={[
            { value: "", label: "Все роли" },
            ...manageableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
          ]}
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className="w-48"
        />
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
              options={manageableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
              value={form.role}
              onChange={(e) =>
                setForm({ ...form, role: e.target.value, companyId: "" })
              }
              required
            />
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
            {error && (
              <div className="sm:col-span-2 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
                {error}
              </div>
            )}
            <div className="sm:col-span-2 flex gap-3">
              <Button type="submit" disabled={saving}>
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
            title="Пользователи не найдены"
            description="Измените параметры поиска или добавьте нового пользователя"
            action={
              <Button onClick={openCreate}>
                <UserPlus size={18} />
                Добавить пользователя
              </Button>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table
              data-table-id={tableId}
              className="w-full table-fixed min-w-[800px]"
              style={{ fontSize: `${fontSizePx}px` }}
            >
              <colgroup>
                {Object.entries(cols.widths).map(([k, pct]) => (
                  <col key={k} style={{ width: `${pct}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <ResizableTh colKey="name" width={cols.widths.name} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">ФИО</ResizableTh>
                  <ResizableTh colKey="email" width={cols.widths.email} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">Email</ResizableTh>
                  <ResizableTh colKey="phone" width={cols.widths.phone} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">Телефон</ResizableTh>
                  <ResizableTh colKey="role" width={cols.widths.role} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">Роль</ResizableTh>
                  <ResizableTh colKey="company" width={cols.widths.company} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">Компания</ResizableTh>
                  <ResizableTh colKey="status" width={cols.widths.status} onResizeStart={cols.startResize} className="px-6 py-4 font-medium">Статус</ResizableTh>
                  <ResizableTh colKey="actions" width={cols.widths.actions} onResizeStart={cols.startResize} className="px-6 py-4 font-medium text-right">Действия</ResizableTh>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id} className="border-b border-border/50 hover:bg-surface-hover/50">
                    <td className="px-6 py-4 font-medium">{user.fullName}</td>
                    <td className="px-6 py-4">{user.email}</td>
                    <td className="px-6 py-4 whitespace-nowrap">{user.phone}</td>
                    <td className="px-6 py-4">{ROLE_LABELS[user.role]}</td>
                    <td className="px-6 py-4">{user.company.companyName}</td>
                    <td className="px-6 py-4">
                      <Badge
                        status={user.status}
                        label={user.status === "active" ? "Активен" : "Заблокирован"}
                      />
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(user)}>
                          <Pencil size={16} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => handleDelete(user)}>
                          <Trash2 size={16} className="text-red-500" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TableCard>
    </div>
  );
}
