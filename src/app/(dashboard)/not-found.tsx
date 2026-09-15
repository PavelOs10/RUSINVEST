import Link from "next/link";
import { Card, Button } from "@/components/ui";
import { SearchX } from "lucide-react";

export default function DashboardNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card className="max-w-md text-center">
        <div className="flex flex-col items-center px-2 py-6">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <SearchX size={26} />
          </span>
          <p className="mt-6 text-5xl font-bold tracking-tight text-brand">404</p>
          <h1 className="mt-3 text-xl font-bold tracking-tight text-foreground">
            Страница не найдена
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            Такого раздела нет или у вас нет к нему доступа. Проверьте ссылку или
            вернитесь на главную.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Link href="/">
              <Button>На главную</Button>
            </Link>
            <Link href="/login">
              <Button variant="outline">Войти в систему</Button>
            </Link>
          </div>
        </div>
      </Card>
    </div>
  );
}
