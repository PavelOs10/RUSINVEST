"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, Card, Input, LoadingSpinner } from "@/components/ui";

type SessionRow = {
  id: string;
  userAgent?: string | null;
  ip?: string | null;
  createdAt: string;
  lastSeenAt: string;
  current?: boolean;
};

export function AccountSecurityPage() {
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [otpauthUrl, setOtpauthUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([fetch("/api/auth/totp"), fetch("/api/auth/sessions")]);
    const ta = await a.json();
    const tb = await b.json();
    setTotpEnabled(ta.totpEnabled === true);
    setSessions(tb.sessions || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function startTotp() {
    setError("");
    const res = await fetch("/api/auth/totp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start" }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось начать настройку");
      return;
    }
    setSecret(data.secret);
    setOtpauthUrl(data.otpauthUrl);
  }

  async function confirmTotp(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/auth/totp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "confirm", code }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Код не принят");
      return;
    }
    setSecret(null);
    setOtpauthUrl(null);
    setCode("");
    void load();
  }

  async function disableTotp(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/auth/totp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "disable", code }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось отключить");
      return;
    }
    setCode("");
    void load();
  }

  async function revoke(id: string) {
    await fetch(`/api/auth/sessions/${id}`, { method: "DELETE" });
    void load();
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Безопасность</h1>
        <p className="text-sm text-muted-foreground">Сессии и 2FA своей учётной записи. Администратор может сбросить 2FA другому пользователю.</p>
      </div>

      <Card>
        <h2 className="font-semibold">Двухфакторная аутентификация</h2>
        {totpEnabled ? (
          <form onSubmit={disableTotp} className="mt-3 space-y-3">
            <p className="text-sm text-emerald-700">2FA включена.</p>
            <Input label="Код для отключения" value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" variant="secondary">
              Отключить 2FA
            </Button>
          </form>
        ) : secret ? (
          <form onSubmit={confirmTotp} className="mt-3 space-y-3">
            <p className="text-sm">Добавьте секрет в приложение-аутентификатор. Повторно он не показывается.</p>
            <code className="block break-all rounded-lg bg-surface-hover px-3 py-2 text-xs">{secret}</code>
            {otpauthUrl && <p className="break-all text-xs text-muted-foreground">{otpauthUrl}</p>}
            <Input label="Код из приложения" value={code} onChange={(e) => setCode(e.target.value)} required />
            <Button type="submit">Подтвердить</Button>
          </form>
        ) : (
          <div className="mt-3">
            <Button type="button" onClick={() => void startTotp()}>
              Включить 2FA
            </Button>
          </div>
        )}
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </Card>

      <Card>
        <h2 className="font-semibold">Активные сессии</h2>
        {sessions == null ? (
          <LoadingSpinner />
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {sessions.map((row) => (
              <li key={row.id} className="flex items-start justify-between gap-3 rounded-xl border border-border px-3 py-2">
                <div>
                  <p>{row.current ? "Это устройство" : row.userAgent || "Сессия"}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.ip || "IP скрыт"} · {new Date(row.lastSeenAt).toLocaleString("ru-RU")}
                  </p>
                </div>
                {!row.current && (
                  <Button size="sm" variant="secondary" onClick={() => void revoke(row.id)}>
                    Завершить
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
