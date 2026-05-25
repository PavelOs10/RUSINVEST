"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Truck, Package, FileText, Shield, ArrowRight } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";

const FEATURES = [
  { icon: Package, title: "Заявки и рейсы", desc: "Создание и отслеживание перевозок" },
  { icon: FileText, title: "Документы онлайн", desc: "ТТН, POD, фото контейнера" },
  { icon: Truck, title: "Площадка перевозок", desc: "Поиск грузов и управление рейсами" },
  { icon: Shield, title: "Взаиморасчёты", desc: "Счета и контроль оплат" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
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
      router.push(data.redirectTo);
      router.refresh();
    } catch {
      setError("Ошибка соединения");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 lg:px-10">
        <Logo width={180} height={48} />
        <ThemeToggle lightBg />
      </header>

      <div className="flex flex-1 flex-col lg:flex-row">
        <div className="relative flex flex-1 flex-col justify-center px-6 py-12 lg:px-16 lg:py-0 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-brand/5 via-transparent to-accent/5 pointer-events-none" />
          <div className="absolute -top-24 -right-24 h-96 w-96 rounded-full bg-brand/5 blur-3xl pointer-events-none" />

          <div className="relative z-10 max-w-lg">
            <div className="inline-flex items-center gap-2 rounded-full bg-brand/10 px-4 py-1.5 text-xs font-medium text-brand mb-6">
              <Truck size={14} />
              РУСИНВЕСТ Онлайн
            </div>
            <h1 className="text-3xl lg:text-4xl font-bold text-foreground leading-tight mb-4">
              Платформа управления логистикой
            </h1>
            <p className="text-lg font-medium text-foreground/90 leading-relaxed mb-10">
              Единый личный кабинет для заказчиков, перевозчиков и водителей
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {FEATURES.map(({ icon: Icon, title, desc }) => (
                <div
                  key={title}
                  className="card-surface flex items-start gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div className="rounded-xl bg-brand/10 p-2 text-brand shrink-0">
                    <Icon size={18} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center px-6 py-12 lg:px-16 bg-surface border-t lg:border-t-0 lg:border-l border-border">
          <div className="w-full max-w-md">
            <h2 className="text-2xl font-bold text-foreground mb-1">Вход в систему</h2>
            <p className="text-muted-foreground mb-2">Введите данные для доступа к личному кабинету</p>
            <p className="text-sm text-muted-foreground/80 mb-8">
              Самостоятельная регистрация не предусмотрена — учётные записи создаёт администратор или диспетчер.
            </p>

            <form onSubmit={handleSubmit} className="space-y-5">
              <Input label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="user@company.ru" required />
              <Input label="Пароль" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required />
              {error && (
                <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-sm text-red-600 dark:text-red-300">
                  {error}
                </div>
              )}
              <Button type="submit" className="w-full group" size="lg" disabled={loading}>
                {loading ? "Вход..." : (<><span>Войти</span><ArrowRight size={18} className="group-hover:translate-x-0.5 transition-transform" /></>)}
              </Button>
            </form>

            <div className="mt-8 rounded-2xl border border-border bg-surface-hover/50 p-5">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Демо-аккаунты · пароль demo123</p>
              <div className="grid grid-cols-1 gap-1.5 text-sm text-muted-foreground">
                {[
                  ["admin@rusinvest.ru", "Администратор"],
                  ["dispatcher@rusinvest.ru", "Диспетчер"],
                  ["shipper@example.ru", "Заказчик"],
                  ["carrier@trans.ru", "Перевозчик"],
                  ["driver@trans.ru", "Водитель"],
                ].map(([em, role]) => (
                  <button key={em} type="button" onClick={() => { setEmail(em); setPassword("demo123"); }}
                    className="flex justify-between rounded-lg px-3 py-2 text-left hover:bg-surface hover:text-foreground transition-all">
                    <span className="font-mono text-xs">{em}</span>
                    <span className="text-xs">{role}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
