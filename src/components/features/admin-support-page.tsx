"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Headphones, Loader2, Paperclip } from "lucide-react";
import { Button, Select } from "@/components/ui";
import {
  SupportChatComposer,
  SupportChatShell,
  SupportChatThread,
  SupportStatusBadge,
  formatChatTime,
  type SupportMessage,
  type SupportTicket,
} from "@/components/features/support-chat-ui";
import { cn } from "@/lib/utils";
import {
  SUPPORT_PRIORITIES,
  SUPPORT_REPLY_TEMPLATES,
  supportRelatedHref,
} from "@/lib/support-tickets";

export function AdminSupportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("id");

  const [statusFilter, setStatusFilter] = useState("");
  const [list, setList] = useState<SupportTicket[]>([]);
  const [detail, setDetail] = useState<SupportTicket | null>(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reply, setReply] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [replyTo, setReplyTo] = useState<SupportMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [internal, setInternal] = useState(false);
  const [error, setError] = useState("");

  const loadList = useCallback(async () => {
    setLoadingList(true);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
      const res = await fetch(`/api/callback-requests${qs}`);
      const data = await res.json();
      if (res.ok) setList(data.requests || []);
    } finally {
      setLoadingList(false);
    }
  }, [statusFilter]);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setError("");
    try {
      const res = await fetch(`/api/callback-requests/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось загрузить заявку");
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
      setReplyTo(null);
      setReply("");
      setFiles([]);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  const sortedList = useMemo(() => {
    const rank: Record<string, number> = { new: 0, in_progress: 1, done: 2 };
    return [...list].sort((a, b) => {
      const ra = rank[a.status] ?? 9;
      const rb = rank[b.status] ?? 9;
      if (ra !== rb) return ra - rb;
      return (
        new Date(b.updatedAt || b.createdAt).getTime() -
        new Date(a.updatedAt || a.createdAt).getTime()
      );
    });
  }, [list]);

  function selectRequest(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("id", id);
    router.replace(`/admin/support?${params.toString()}`);
  }

  async function changeStatus(status: string) {
    if (!detail) return;
    let closeResult: string | undefined;
    if (status === "done") {
      const input = prompt("Результат закрытия (обязательно):", detail.closeResult || "");
      if (input === null) return;
      closeResult = input.trim();
      if (!closeResult) {
        setError("Укажите результат закрытия");
        return;
      }
    }
    const res = await fetch(`/api/callback-requests/${detail.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status, closeResult }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось обновить статус");
      return;
    }
    setDetail(data);
    void loadList();
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setSending(true);
    setError("");
    try {
      const formData = new FormData();
      formData.append("body", reply.trim());
      if (internal) formData.append("internal", "true");
      if (replyTo) formData.append("replyToMessageId", replyTo.id);
      for (const file of files) formData.append("files", file);

      const res = await fetch(`/api/callback-requests/${detail.id}`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось отправить ответ");
      setDetail(data);
      setReply("");
      setFiles([]);
      setReplyTo(null);
      void loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100dvh-3.5rem)] flex-col gap-3 overflow-hidden px-4 py-4 lg:-mx-8 lg:-my-8 lg:px-8 lg:py-5">
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="rounded-2xl bg-brand/10 p-3 text-brand">
            <Headphones size={22} />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Техподдержка</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">Чаты по обращениям пользователей</p>
          </div>
        </div>
        <div className="w-44">
          <Select
            label="Статус"
            options={[
              { value: "", label: "Все" },
              { value: "new", label: "Новые" },
              { value: "in_progress", label: "В работе" },
              { value: "done", label: "Закрытые" },
            ]}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          />
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="shrink-0 border-b border-border px-4 py-3 font-semibold">Чаты</div>
          {loadingList ? (
            <div className="flex items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" /> Загрузка…
            </div>
          ) : sortedList.length === 0 ? (
            <p className="px-4 py-8 text-sm text-muted-foreground">Заявок нет</p>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {sortedList.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => selectRequest(item.id)}
                    className={cn(
                      "w-full px-4 py-3 text-left transition-all duration-200 hover:bg-surface-hover",
                      selectedId === item.id && "bg-brand/10 ring-1 ring-inset ring-brand/20"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium text-foreground">
                        {item.topic || "Обратный звонок"}
                      </p>
                      <SupportStatusBadge status={item.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {item.name} · {item.phone}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                      {item.company?.companyName || "Без компании"}
                      {(item._count?.attachments || 0) > 0 ? (
                        <>
                          <span>·</span>
                          <Paperclip size={11} />
                          {item._count?.attachments}
                        </>
                      ) : null}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!selectedId ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-surface text-sm text-muted-foreground shadow-sm">
            Выберите чат слева
          </div>
        ) : loadingDetail ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm text-muted-foreground shadow-sm">
            <Loader2 size={16} className="animate-spin" /> Загрузка чата…
          </div>
        ) : !detail ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-surface text-sm text-red-500 shadow-sm">
            {error || "Заявка не найдена"}
          </div>
        ) : (
          <div key={detail.id} className="help-topic-enter flex h-full min-h-0 flex-col">
          <SupportChatShell
            header={
              <div className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold text-foreground">
                    {detail.topic || "Обратный звонок"}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {detail.name} · {detail.phone}
                    {detail.company ? ` · ${detail.company.companyName}` : ""}
                    {detail.user?.email ? ` · ${detail.user.email}` : ""}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Создано: {formatChatTime(detail.createdAt)}
                    {detail.priority ? ` · приоритет: ${SUPPORT_PRIORITIES.find((p) => p.value === detail.priority)?.label || detail.priority}` : ""}
                    {detail.category ? ` · ${detail.category}` : ""}
                    {detail.closeResult ? ` · итог: ${detail.closeResult}` : ""}
                  </p>
                  {supportRelatedHref(detail.relatedEntityType, detail.relatedEntityId) && (
                    <a
                      className="mt-1 inline-block text-xs text-brand underline"
                      href={supportRelatedHref(detail.relatedEntityType, detail.relatedEntityId) || "#"}
                    >
                      Связанный объект
                    </a>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className="rounded-lg border border-border bg-surface px-2 py-1 text-xs"
                    value={detail.priority || "normal"}
                    onChange={(e) => {
                      void fetch(`/api/callback-requests/${detail.id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ priority: e.target.value }),
                      }).then(() => loadDetail(detail.id));
                    }}
                  >
                    {SUPPORT_PRIORITIES.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                  <SupportStatusBadge status={detail.status} />
                  {detail.status !== "in_progress" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void changeStatus("in_progress")}
                    >
                      В работу
                    </Button>
                  )}
                  {detail.status !== "done" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void changeStatus("done")}
                    >
                      Закрыть
                    </Button>
                  )}
                  {detail.status === "done" && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void changeStatus("in_progress")}
                    >
                      Переоткрыть
                    </Button>
                  )}
                </div>
              </div>
            }
          >
            <SupportChatThread
              ticket={detail}
              selfIsAdmin
              canReply={detail.status !== "done"}
              onReplyTo={setReplyTo}
            />
            <div className="flex flex-wrap gap-1 px-4 pb-1">
              {SUPPORT_REPLY_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-surface-hover"
                  onClick={() => setReply(tpl.body)}
                >
                  {tpl.title}
                </button>
              ))}
              <label className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground">
                <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
                Внутренний комментарий
              </label>
            </div>
            <SupportChatComposer
              reply={reply}
              onReplyChange={setReply}
              files={files}
              onFilesChange={setFiles}
              onSubmit={sendReply}
              sending={sending}
              disabled={detail.status === "done"}
              error={error}
              placeholder="Ответить пользователю…"
              replyTo={replyTo}
              onClearReplyTo={() => setReplyTo(null)}
            />
          </SupportChatShell>
          </div>
        )}
      </div>
    </div>
  );
}
