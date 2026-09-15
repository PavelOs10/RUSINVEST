"use client";

import { useEffect, useState } from "react";
import { Phone, X, CheckCircle2, Paperclip } from "lucide-react";
import { Button, Input, Textarea } from "@/components/ui";

/**
 * Плавающий виджет «Обратный звонок».
 * Открывает форму (тема, имя, телефон, файлы) → POST /api/callback-requests.
 */
export function CallbackWidget({
  defaultName,
  defaultPhone,
}: {
  defaultName?: string;
  defaultPhone?: string;
}) {
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState("");
  const [name, setName] = useState(defaultName ?? "");
  const [phone, setPhone] = useState(defaultPhone ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function reset() {
    setDone(false);
    setError(null);
    setTopic("");
    setName(defaultName ?? "");
    setPhone(defaultPhone ?? "");
    setFiles([]);
  }

  function close() {
    setOpen(false);
    setTimeout(reset, 200);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("Укажите имя");
    if (!phone.trim()) return setError("Укажите телефон");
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
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Не удалось отправить запрос");
      }
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка отправки");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex h-12 w-12 items-center justify-center rounded-full bg-brand text-white shadow-lg shadow-brand/30 transition-all hover:bg-brand-light"
        title="Обратный звонок"
        aria-label="Обратный звонок"
      >
        <Phone size={18} />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={close}
        >
          <div
            className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-border px-5 py-3">
              <div className="flex items-center gap-2">
                <Phone size={18} className="text-brand" />
                <h2 className="text-lg font-bold text-foreground">Обратный звонок</h2>
              </div>
              <button
                type="button"
                onClick={close}
                className="rounded-lg p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                title="Закрыть"
              >
                <X size={18} />
              </button>
            </div>

            {done ? (
              <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
                <CheckCircle2 size={48} className="text-emerald-500" />
                <p className="text-base font-semibold text-foreground">Спасибо! Заявка принята.</p>
                <p className="text-sm text-muted-foreground">Мы перезвоним вам в ближайшее время.</p>
                <Button className="mt-2" onClick={close}>
                  Готово
                </Button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-4 px-5 py-4">
                <Textarea
                  label="Тема обращения"
                  placeholder="Кратко опишите вопрос (необязательно)"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  className="min-h-[72px]"
                />
                <Input
                  label="Имя"
                  placeholder="Как к вам обращаться"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <Input
                  label="Телефон"
                  type="tel"
                  placeholder="+7 (___) ___-__-__"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground/80">Файлы (необязательно)</label>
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
                {error && <p className="text-sm text-red-500">{error}</p>}
                <div className="flex justify-end gap-2 pt-1">
                  <Button type="button" variant="secondary" onClick={close}>
                    Отмена
                  </Button>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? "Отправка…" : "Заказать звонок"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
