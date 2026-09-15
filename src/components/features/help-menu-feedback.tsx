"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Send } from "lucide-react";
import { Button, Textarea } from "@/components/ui";

export function HelpMenuFeedback({ newsHref, onNavigate }: { newsHref: string; onNavigate?: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<"prompt" | "form">("prompt");
  const [review, setReview] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState("");

  async function sendReview() {
    const text = review.trim();
    if (!text) return;
    setSending(true);
    setSendError("");
    try {
      const res = await fetch("/api/menu-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ comment: text }),
      });
      if (!res.ok) throw new Error("Не удалось отправить отзыв");
      setSent(true);
    } catch {
      setSendError("Не удалось отправить. Текст сохранён — попробуйте ещё раз.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="shrink-0 border-t border-border p-3">
      <div className="rounded-2xl bg-neutral-100 p-4 dark:bg-white/10">
        {mode === "prompt" ? (
          <>
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">Как вам новое меню?</p>
            <p className="mt-1 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              Оставьте отзыв — так мы поймём, что можно улучшить
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  onNavigate?.();
                  router.push(newsHref);
                }}
              >
                Что изменилось
              </Button>
              <Button type="button" size="sm" onClick={() => setMode("form")}>
                Оставить отзыв
              </Button>
            </div>
          </>
        ) : sent ? (
          <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">Отзыв отправлен</p>
        ) : (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-neutral-900 dark:text-white">Оставить отзыв</p>
            <Textarea
              label="Ваш отзыв"
              value={review}
              onChange={(e) => setReview(e.target.value)}
              rows={4}
            />
            {sendError && <p className="text-sm text-red-600">{sendError}</p>}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setMode("prompt")}>
                Назад
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={sendReview}
                disabled={sending || !review.trim()}
                className="gap-1.5"
              >
                <Send size={14} />
                {sending ? "Отправка…" : "Отправить"}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
