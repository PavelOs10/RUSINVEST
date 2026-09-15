import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-6 py-16 text-center">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-24 top-0 h-[60vh] w-[60vh] rounded-full bg-brand/[0.07] blur-3xl" />
        <div className="absolute -right-16 bottom-0 h-[45vh] w-[45vh] rounded-full bg-brand/[0.05] blur-3xl" />
      </div>

      <div className="relative z-10 flex max-w-md flex-col items-center">
        <Image
          src="/logos/rusinvest-logo.png"
          alt="РУСИНВЕСТ"
          width={864}
          height={247}
          className="h-10 w-auto"
          priority
        />

        <p className="mt-10 text-7xl font-bold tracking-tight text-brand">404</p>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-foreground">
          Страница не найдена
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          Возможно, ссылка устарела или страница была перемещена. Проверьте адрес
          или вернитесь на главную.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/">
            <Button>На главную</Button>
          </Link>
          <Link href="/login">
            <Button variant="outline">Войти в систему</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
