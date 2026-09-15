"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, KeyRound, Lock } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { AuthShell } from "@/components/features/auth-shell";

const PASSWORD_MIN_LENGTH = 8;

function ResetPasswordInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(`Пароль должен содержать не менее ${PASSWORD_MIN_LENGTH} символов`);
      return;
    }
    if (password !== confirm) {
      setError("Пароли не совпадают");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Не удалось сменить пароль");
        return;
      }
      setDone(true);
    } catch {
      setError("Ошибка соединения");
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
          <CheckCircle2 size={32} className="text-emerald-600 dark:text-emerald-400" />
        </div>
        <h1 className="text-xl font-bold text-foreground">Пароль обновлён</h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          Теперь вы можете войти в систему, используя новый пароль.
        </p>
        <Button type="button" className="mt-6 w-full" size="lg" onClick={() => router.push("/login")}>
          Перейти ко входу
        </Button>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="text-center">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-red-100 dark:bg-red-500/15">
          <AlertCircle size={32} className="text-red-600 dark:text-red-400" />
        </div>
        <h1 className="text-xl font-bold text-foreground">Ссылка недействительна</h1>
        <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
          Ссылка для восстановления пароля отсутствует или повреждена. Запросите восстановление
          пароля заново.
        </p>
        <Link href="/forgot-password" className="mt-6 block">
          <Button type="button" className="w-full" size="lg">
            Запросить новую ссылку
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="mb-7 flex items-start gap-3.5">
        <div className="rounded-2xl bg-brand/10 p-3 text-brand shrink-0">
          <KeyRound size={22} />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">Новый пароль</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Придумайте новый пароль для входа в систему
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Новый пароль"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Не менее 8 символов"
          autoComplete="new-password"
          icon={<Lock size={16} />}
          required
        />
        <Input
          label="Повторите пароль"
          type="password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Ещё раз"
          autoComplete="new-password"
          icon={<Lock size={16} />}
          required
        />
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <Button type="submit" className="w-full mt-2" size="lg" disabled={loading}>
          {loading ? "Сохранение..." : "Сохранить новый пароль"}
        </Button>
      </form>

      <Link
        href="/login"
        className="mt-6 block text-center text-sm text-muted-foreground transition-colors hover:text-brand"
      >
        Вернуться к входу
      </Link>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <AuthShell>
      <Suspense fallback={<div className="py-8 text-center text-sm text-muted-foreground">Загрузка…</div>}>
        <ResetPasswordInner />
      </Suspense>
    </AuthShell>
  );
}
