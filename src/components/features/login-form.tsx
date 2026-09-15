"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, LogIn, Mail, Lock, AlertCircle } from "lucide-react";
import { Button, Input } from "@/components/ui";

export function LoginForm({
  onSwitchToRegister,
  returnUrl,
}: {
  onSwitchToRegister: () => void;
  returnUrl?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpToken, setTotpToken] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      if (totpToken) {
        const res = await fetch("/api/auth/login/totp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ totpToken, code: totpCode }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || "Неверный код");
          return;
        }
        router.push(returnUrl || data.redirectTo);
        router.refresh();
        return;
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Ошибка входа");
        return;
      }
      if (data.needsTotp && data.totpToken) {
        setTotpToken(data.totpToken);
        return;
      }
      router.push(returnUrl || data.redirectTo);
      router.refresh();
    } catch {
      setError("Ошибка соединения");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="mb-7 flex items-start gap-3.5">
        <div className="rounded-2xl bg-brand/10 p-3 text-brand shrink-0">
          <LogIn size={22} />
        </div>
        <div>
          <h2 className="text-xl font-bold text-foreground">Добро пожаловать</h2>
          <p className="text-sm text-muted-foreground mt-0.5">Войдите в личный кабинет РУСИНВЕСТ</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        {totpToken ? (
          <Input
            label="Код 2FA"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
            placeholder="000000"
            autoComplete="one-time-code"
            required
          />
        ) : (
          <>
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
        <Input
          label="Пароль"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          icon={<Lock size={16} />}
          required
        />
          </>
        )}
        <div className="flex justify-end -mt-1">
          <Link
            href="/forgot-password"
            className="text-xs font-medium text-brand hover:underline"
          >
            Забыли пароль?
          </Link>
        </div>
        {error && (
          <div className="flex items-start gap-2.5 rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <Button type="submit" className="w-full group mt-2" size="lg" disabled={loading}>
          {loading ? (
            "Вход..."
          ) : (
            <>
              <span>Войти</span>
              <ArrowRight size={18} className="group-hover:translate-x-0.5 transition-transform" />
            </>
          )}
        </Button>
      </form>

      <p className="mt-6 flex items-center justify-between gap-3 text-sm text-muted-foreground">
        <span>Ещё нет учётки?</span>
        <Button type="button" variant="secondary" size="sm" onClick={onSwitchToRegister}>
          Зарегистрироваться
        </Button>
      </p>
      <EsiaStub />
    </div>
  );
}

function EsiaStub() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    fetch("/api/auth/public-config")
      .then((r) => r.json())
      .then((d) => setAvailable(Boolean(d.esia?.available)))
      .catch(() => {});
  }, []);
  return (
    <div className="mt-4 rounded-xl border border-dashed border-border px-3 py-2.5 text-center">
      <p className="text-[11px] text-muted-foreground">
        {available
          ? "Вход через Госуслуги (ЕСИА) будет доступен после настройки оператора."
          : "Вход через Госуслуги (ЕСИА) запланирован. Сейчас платформа работает без него."}
      </p>
    </div>
  );
}
