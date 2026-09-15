"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, ArrowLeft, KeyRound, Mail, MailCheck } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { AuthShell } from "@/components/features/auth-shell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось отправить письмо");
        return;
      }
      setSent(true);
    } catch {
      setError("Ошибка соединения");
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthShell>
        <div className="text-center">
          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
            <MailCheck size={32} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <h1 className="text-xl font-bold text-foreground">Проверьте почту</h1>
          <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
            Если адрес <span className="font-medium text-foreground">{email}</span> зарегистрирован
            в системе, мы отправили на него ссылку для восстановления пароля. Ссылка действительна
            в течение 1 часа.
          </p>
          <p className="mt-4 text-xs text-muted-foreground">
            Не пришло письмо? Проверьте папку «Спам» или попробуйте отправить запрос ещё раз чуть позже.
          </p>
          <Link href="/login" className="mt-6 block">
            <Button type="button" className="w-full" size="lg">
              Вернуться к входу
            </Button>
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <div className="mb-7 flex items-start gap-3.5">
        <div className="rounded-2xl bg-brand/10 p-3 text-brand shrink-0">
          <KeyRound size={22} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">Восстановление пароля</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Укажите email — пришлём ссылку для сброса пароля
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="user@company.ru"
          autoComplete="username"
          icon={<Mail size={16} />}
          required
        />
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <Button type="submit" className="w-full mt-2" size="lg" disabled={loading}>
          {loading ? "Отправка..." : "Отправить ссылку"}
        </Button>
      </form>

      <Link
        href="/login"
        className="mt-6 flex items-center justify-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-brand"
      >
        <ArrowLeft size={15} />
        Вернуться к входу
      </Link>
    </AuthShell>
  );
}
