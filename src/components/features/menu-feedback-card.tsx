"use client";

import { useEffect, useState } from "react";
import { Mail, Star, X } from "lucide-react";
import { Button, Card, Input } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";

const CHANGELOG = [
  "Форма заявки перевозчика разбита на вкладки: Основное, Документы, Взаиморасчёты, Экономика",
  "Автопарк разделён на Технику и Водителей",
  "Появились модули обслуживания: проблемы, склад, сервис, топливо, шины",
  "Финансирование: финансирование бизнеса, деньги на рейс, лизинг",
  "РУСИНВЕСТ Банк: номинальный счёт и операции",
  "ДТП, пропуска в порт/МКАД, проверка СБ",
];

export function MenuFeedbackCard() {
  const [dismissed, setDismissed] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (localStorage.getItem("menu-feedback-dismissed") === "1") setDismissed(true);
  }, []);

  function dismiss() {
    localStorage.setItem("menu-feedback-dismissed", "1");
    setDismissed(true);
  }

  async function submit() {
    setSaving(true);
    const res = await fetch("/api/menu-feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating, comment }),
    });
    setSaving(false);
    if (res.ok) {
      setSent(true);
      setTimeout(() => {
        setReviewOpen(false);
        dismiss();
      }, 1200);
    }
  }

  if (dismissed) return null;

  return (
    <>
      <Card className="relative overflow-hidden border-brand/20 bg-gradient-to-r from-brand/5 to-transparent">
        <button
          type="button"
          onClick={dismiss}
          className="absolute right-3 top-3 rounded-lg p-1 text-muted-foreground hover:bg-surface-hover"
          aria-label="Скрыть"
        >
          <X size={16} />
        </button>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-brand/15 text-brand">
            <Mail size={28} />
          </div>
          <div className="flex-1">
            <h2 className="text-lg font-semibold">Как вам новое меню?</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Оставьте отзыв — это поможет нам быстрее донастроить разделы под вашу работу
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setChangelogOpen(true)}>
              Что изменилось
            </Button>
            <Button type="button" onClick={() => setReviewOpen(true)}>
              Оставить отзыв
            </Button>
          </div>
        </div>
      </Card>

      <ResizableModal
        open={changelogOpen}
        onClose={() => setChangelogOpen(false)}
        title="Что изменилось в меню"
        storageKey="menu-changelog"
      >
        <ul className="list-disc space-y-2 pl-5 text-sm">
          {CHANGELOG.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </ResizableModal>

      <ResizableModal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Оставить отзыв"
        storageKey="menu-review"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReviewOpen(false)}>
              Отмена
            </Button>
            <Button onClick={submit} disabled={saving || sent}>
              {sent ? "Спасибо!" : saving ? "Отправка…" : "Отправить"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <p className="mb-2 text-sm text-muted-foreground">Оценка</p>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRating(n)}
                  className={`rounded-lg p-2 ${
                    rating === n ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"
                  }`}
                >
                  <Star size={20} fill={rating != null && n <= rating ? "currentColor" : "none"} />
                </button>
              ))}
            </div>
          </div>
          <Input label="Комментарий" value={comment} onChange={(e) => setComment(e.target.value)} />
        </div>
      </ResizableModal>
    </>
  );
}
