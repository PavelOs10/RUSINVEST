"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Headphones, Loader2, Plus, X, Paperclip, Send } from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";
import {
  SupportChatComposer,
  SupportChatShell,
  SupportChatThread,
  SupportStatusBadge,
  formatChatTime,
  type SupportMessage,
  type SupportTicket,
} from "@/components/features/support-chat-ui";
import { maskPhoneInput } from "@/lib/formatters";
import { cn } from "@/lib/utils";

export function CarrierSupportPage({
  defaultName,
  defaultPhone,
  basePath = "/carrier/help/support",
}: {
  defaultName?: string;
  defaultPhone?: string;
  basePath?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedId = searchParams.get("id");

  const [modalOpen, setModalOpen] = useState(false);
  const [topic, setTopic] = useState("");
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState(
    defaultPhone ? maskPhoneInput(defaultPhone) || defaultPhone : ""
  );
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState("");

  const [requests, setRequests] = useState<SupportTicket[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [detail, setDetail] = useState<SupportTicket | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reply, setReply] = useState("");
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [replyTo, setReplyTo] = useState<SupportMessage | null>(null);
  const [replying, setReplying] = useState(false);
  const [replyError, setReplyError] = useState("");

  const loadRequests = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/callback-requests?mine=1");
      const data = await res.json();
      if (res.ok) setRequests(data.requests || []);
    } finally {
      setLoadingList(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    setLoadingDetail(true);
    setReplyError("");
    try {
      const res = await fetch(`/api/callback-requests/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось загрузить чат");
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setReplyError(err instanceof Error ? err.message : "Ошибка загрузки");
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (selectedId) {
      void loadDetail(selectedId);
      setReplyTo(null);
      setReply("");
      setReplyFiles([]);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  function selectTicket(id: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set("id", id);
    router.replace(`${basePath}?${params.toString()}`);
  }

  function closeModal() {
    setModalOpen(false);
    setCreateError("");
    setTopic("");
    setFiles([]);
    setName(defaultName ?? "");
    setPhone(defaultPhone ? maskPhoneInput(defaultPhone) || defaultPhone : "");
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreateError("");
    if (!name.trim()) return setCreateError("Укажите имя");
    if (!phone.trim()) return setCreateError("Укажите телефон");
    if (!topic.trim()) return setCreateError("Опишите вопрос");

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("topic", topic.trim());
      formData.append("name", name.trim());
      formData.append("phone", phone.trim());
      for (const file of files) formData.append("files", file);

      const res = await fetch("/api/callback-requests", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось отправить заявку");

      closeModal();
      await loadRequests();
      if (data.id) selectTicket(data.id);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setSubmitting(false);
    }
  }

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setReplying(true);
    setReplyError("");
    try {
      const formData = new FormData();
      formData.append("body", reply.trim());
      if (replyTo) formData.append("replyToMessageId", replyTo.id);
      for (const file of replyFiles) formData.append("files", file);
      const res = await fetch(`/api/callback-requests/${detail.id}`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось отправить");
      setDetail(data);
      setReply("");
      setReplyFiles([]);
      setReplyTo(null);
      await loadRequests();
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setReplying(false);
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
            <h1 className="text-2xl font-bold text-foreground">Техподдержка</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Переписка с администратором по вашим обращениям
            </p>
          </div>
        </div>
        <Button type="button" onClick={() => setModalOpen(true)}>
          <Plus size={16} />
          Новое обращение
        </Button>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 overflow-hidden lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
          <div className="shrink-0 border-b border-border px-4 py-3 font-semibold">Мои чаты</div>
          {loadingList ? (
            <div className="flex items-center gap-2 px-4 py-8 text-sm text-muted-foreground">
              <Loader2 size={16} className="animate-spin" /> Загрузка…
            </div>
          ) : requests.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-sm text-muted-foreground">Обращений пока нет</p>
              <Button type="button" className="mt-3" size="sm" onClick={() => setModalOpen(true)}>
                Создать обращение
              </Button>
            </div>
          ) : (
            <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {requests.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => selectTicket(r.id)}
                    className={cn(
                      "w-full px-4 py-3 text-left transition-all duration-200 hover:bg-surface-hover",
                      selectedId === r.id && "bg-brand/10 ring-1 ring-inset ring-brand/20"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium">{r.topic || "Обращение"}</p>
                      <SupportStatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{formatChatTime(r.createdAt)}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {!selectedId ? (
          <div className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-surface px-6 text-center shadow-sm">
            <p className="text-sm text-muted-foreground">
              Выберите чат слева или создайте новое обращение
            </p>
            <Button type="button" onClick={() => setModalOpen(true)}>
              <Plus size={16} />
              Новое обращение
            </Button>
          </div>
        ) : loadingDetail ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface text-sm text-muted-foreground shadow-sm">
            <Loader2 size={16} className="animate-spin" /> Загрузка чата…
          </div>
        ) : !detail ? (
          <div className="flex items-center justify-center rounded-2xl border border-border bg-surface text-sm text-red-500 shadow-sm">
            {replyError || "Чат не найден"}
          </div>
        ) : (
          <div key={detail.id} className="help-topic-enter flex h-full min-h-0 flex-col">
          <SupportChatShell
            header={
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="truncate text-base font-bold">{detail.topic || "Обращение"}</h2>
                  <p className="text-xs text-muted-foreground">
                    Создано: {formatChatTime(detail.createdAt)}
                  </p>
                </div>
                <SupportStatusBadge status={detail.status} />
              </div>
            }
          >
            <SupportChatThread
              ticket={detail}
              selfIsAdmin={false}
              canReply={detail.status !== "done"}
              onReplyTo={setReplyTo}
            />
            <SupportChatComposer
              reply={reply}
              onReplyChange={setReply}
              files={replyFiles}
              onFilesChange={setReplyFiles}
              onSubmit={sendReply}
              sending={replying}
              disabled={detail.status === "done"}
              error={replyError}
              placeholder="Написать в поддержку…"
              replyTo={replyTo}
              onClearReplyTo={() => setReplyTo(null)}
            />
          </SupportChatShell>
          </div>
        )}
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={closeModal}
        >
          <div
            className="help-modal-enter relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="new-support-title"
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <h2 id="new-support-title" className="text-lg font-bold">
                Новое обращение
              </h2>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-surface-hover"
                title="Закрыть"
              >
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreate} className="space-y-4 px-5 py-4">
              <Textarea
                label="Тема / описание"
                placeholder="Опишите вопрос"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                className="min-h-[110px]"
                required
              />
              <Input label="Имя" value={name} onChange={(e) => setName(e.target.value)} required />
              <Input
                label="Телефон"
                value={phone}
                onChange={(e) => setPhone(maskPhoneInput(e.target.value) || e.target.value)}
                placeholder="+7 (___) ___-__-__"
                required
              />
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground/80">Файлы (до 5)</label>
                <input
                  type="file"
                  multiple
                  onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 5))}
                  className="block w-full cursor-pointer rounded-xl border border-border bg-surface px-3 py-2 text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-brand/15 file:px-3 file:py-1.5 file:font-medium file:text-brand"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.csv,.zip,.txt"
                />
                {files.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    <Paperclip size={12} className="mr-1 inline" />
                    {files.map((f) => f.name).join(", ")}
                  </p>
                )}
              </div>
              {createError && <p className="text-sm text-red-500">{createError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="secondary" onClick={closeModal}>
                  Отмена
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {submitting ? "Отправка…" : "Создать"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
