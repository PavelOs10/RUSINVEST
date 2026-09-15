"use client";

import { useEffect, useRef } from "react";
import {
  CheckCircle2,
  CircleDot,
  Clock,
  Download,
  Loader2,
  Paperclip,
  Reply,
  Send,
  X,
} from "lucide-react";
import { Button, Textarea } from "@/components/ui";
import { CALLBACK_STATUS_LABELS } from "@/lib/callback-constants";
import { cn } from "@/lib/utils";

export type SupportAttachment = {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType?: string;
  messageId?: string | null;
};

export type SupportReplyPreview = {
  id: string;
  body: string;
  authorName?: string | null;
  authorRole: string;
};

export type SupportMessage = {
  id: string;
  authorRole: string;
  authorName?: string | null;
  body: string;
  createdAt: string;
  attachments: SupportAttachment[];
  replyTo?: SupportReplyPreview | null;
};

export type SupportTicket = {
  id: string;
  topic?: string | null;
  name: string;
  phone: string;
  status: string;
  category?: string | null;
  priority?: string | null;
  closeResult?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  createdAt: string;
  updatedAt?: string;
  company?: { id: string; companyName: string } | null;
  user?: { id: string; fullName: string; email: string } | null;
  assignedTo?: { id: string; fullName: string } | null;
  messages?: SupportMessage[];
  attachments?: SupportAttachment[];
  _count?: { messages: number; attachments: number };
};

export function formatBytes(size: number) {
  if (size < 1024) return `${size} Б`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} КБ`;
  return `${(size / (1024 * 1024)).toFixed(1)} МБ`;
}

export function formatChatTime(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SupportStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    new: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200",
    in_progress:
      "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200",
    done: "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        styles[status] || "border-border text-muted-foreground"
      )}
    >
      {status === "new" ? (
        <CircleDot size={11} />
      ) : status === "in_progress" ? (
        <Clock size={11} />
      ) : (
        <CheckCircle2 size={11} />
      )}
      {CALLBACK_STATUS_LABELS[status] || status}
    </span>
  );
}

export function SupportAttachmentChips({
  items,
  inverted,
}: {
  items: SupportAttachment[];
  inverted?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {items.map((file) => (
        <a
          key={file.id}
          href={`/api/callback-attachments/${file.id}`}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs",
            inverted
              ? "border-white/30 bg-white/10 text-white hover:bg-white/20"
              : "border-border bg-surface text-foreground hover:border-brand/40 hover:text-brand"
          )}
          target="_blank"
          rel="noreferrer"
        >
          <Download size={12} />
          <span className="max-w-[160px] truncate">{file.fileName}</span>
          <span className={inverted ? "text-white/70" : "text-muted-foreground"}>
            {formatBytes(file.fileSize)}
          </span>
        </a>
      ))}
    </div>
  );
}

function QuoteBlock({
  quote,
  inverted,
}: {
  quote: SupportReplyPreview;
  inverted?: boolean;
}) {
  return (
    <div
      className={cn(
        "mb-2 rounded-lg border-l-2 px-2.5 py-1.5 text-xs",
        inverted
          ? "border-white/50 bg-white/10 text-white/90"
          : "border-brand/50 bg-brand/5 text-muted-foreground"
      )}
    >
      <p className={cn("font-medium", inverted ? "text-white" : "text-foreground")}>
        {quote.authorName || (quote.authorRole === "admin" ? "Поддержка" : "Пользователь")}
      </p>
      <p className="mt-0.5 line-clamp-2 whitespace-pre-wrap">{quote.body || "Вложение"}</p>
    </div>
  );
}

/** Прокручиваемая лента сообщений. */
export function SupportChatThread({
  ticket,
  selfIsAdmin,
  onReplyTo,
  canReply,
}: {
  ticket: SupportTicket;
  selfIsAdmin: boolean;
  onReplyTo?: (message: SupportMessage) => void;
  canReply?: boolean;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const messages = ticket.messages || [];

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length, ticket.id]);

  return (
    <div ref={scrollerRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-hover/20">
      {(ticket.attachments?.length || 0) > 0 && (
        <div className="border-b border-border bg-surface px-4 py-3">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Вложения к заявке</p>
          <SupportAttachmentChips items={ticket.attachments || []} />
        </div>
      )}

      <div className="space-y-3 px-4 py-4">
        {messages.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Сообщений пока нет</p>
        ) : (
          messages.map((msg) => {
            const fromAdmin = msg.authorRole === "admin" || msg.authorRole === "internal";
            const isSelf = selfIsAdmin ? fromAdmin : !fromAdmin;
            return (
              <div key={msg.id} className={cn("group flex", isSelf ? "justify-end" : "justify-start")}>
                <div
                  className={cn(
                    "relative max-w-[min(85%,420px)] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm",
                    isSelf
                      ? "rounded-br-md bg-brand text-white"
                      : "rounded-bl-md border border-border bg-surface text-foreground"
                  )}
                >
                  <p
                    className={cn(
                      "mb-1 text-[11px]",
                      isSelf ? "text-white/75" : "text-muted-foreground"
                    )}
                  >
                    {msg.authorName || (fromAdmin ? "Поддержка" : "Пользователь")}
                    {msg.authorRole === "internal" ? " · внутреннее" : ""} ·{" "}
                    {formatChatTime(msg.createdAt)}
                  </p>
                  {msg.replyTo && <QuoteBlock quote={msg.replyTo} inverted={isSelf} />}
                  {msg.body ? <p className="whitespace-pre-wrap break-words">{msg.body}</p> : null}
                  {msg.attachments?.length > 0 && (
                    <SupportAttachmentChips items={msg.attachments} inverted={isSelf} />
                  )}
                  {canReply && onReplyTo && (
                    <button
                      type="button"
                      onClick={() => onReplyTo(msg)}
                      className={cn(
                        "mt-2 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] opacity-70 transition-opacity hover:opacity-100",
                        isSelf ? "text-white hover:bg-white/10" : "text-muted-foreground hover:bg-surface-hover"
                      )}
                      title="Ответить"
                    >
                      <Reply size={12} />
                      Ответить
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}

export function SupportChatComposer({
  reply,
  onReplyChange,
  files,
  onFilesChange,
  onSubmit,
  sending,
  disabled,
  error,
  placeholder = "Напишите сообщение…",
  replyTo,
  onClearReplyTo,
}: {
  reply: string;
  onReplyChange: (value: string) => void;
  files: File[];
  onFilesChange: (files: File[]) => void;
  onSubmit: (e: React.FormEvent) => void;
  sending: boolean;
  disabled?: boolean;
  error?: string;
  placeholder?: string;
  replyTo?: SupportReplyPreview | null;
  onClearReplyTo?: () => void;
}) {
  if (disabled) {
    return (
      <div className="shrink-0 border-t border-border bg-surface px-4 py-3 text-sm text-muted-foreground">
        Обращение закрыто. Создайте новое, если вопрос остался.
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="shrink-0 space-y-2 border-t border-border bg-surface px-4 py-3"
    >
      {replyTo && (
        <div className="flex items-start gap-2 rounded-xl border border-border bg-surface-hover/50 px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-foreground">
              Ответ для {replyTo.authorName || (replyTo.authorRole === "admin" ? "Поддержки" : "Пользователя")}
            </p>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
              {replyTo.body || "Вложение"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClearReplyTo}
            className="rounded-md p-1 text-muted-foreground hover:bg-surface hover:text-foreground"
            title="Отменить ответ"
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Textarea
            value={reply}
            onChange={(e) => onReplyChange(e.target.value)}
            placeholder={placeholder}
            className="min-h-[48px] max-h-36 resize-none"
            rows={2}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </div>
        <label className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-surface-hover hover:text-foreground">
          <Paperclip size={18} />
          <input
            type="file"
            multiple
            className="hidden"
            accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.csv,.zip,.txt"
            onChange={(e) => onFilesChange(Array.from(e.target.files || []).slice(0, 5))}
          />
        </label>
        <Button
          type="submit"
          size="sm"
          className="h-11 shrink-0"
          disabled={sending || (!reply.trim() && files.length === 0)}
        >
          {sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
        </Button>
      </div>
      {files.length > 0 && (
        <p className="text-xs text-muted-foreground">
          <Paperclip size={12} className="mr-1 inline" />
          {files.map((f) => f.name).join(", ")}
        </p>
      )}
      {error && <p className="text-sm text-red-500">{error}</p>}
    </form>
  );
}

/** Оболочка чата: шапка + скролл + поле ввода внизу. */
export function SupportChatShell({
  header,
  children,
}: {
  header: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
      <div className="shrink-0 border-b border-border">{header}</div>
      {children}
    </div>
  );
}
