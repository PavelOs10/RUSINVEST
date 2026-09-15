import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

export default function NotFoundPage() {
  return (
    <div className="mx-auto grid min-h-[70vh] max-w-2xl place-items-center px-5 text-center">
      <div>
        <BrandLogo className="mx-auto justify-center" />
        <p className="mt-8 text-sm font-semibold text-brand">404</p>
        <h1 className="mt-2 font-display text-3xl font-semibold text-ink">Страница не найдена</h1>
        <p className="mt-3 text-sm text-ink-soft">Ссылка устарела или страница была удалена.</p>
        <Link href="/" className="btn-primary mt-6">
          На главную
        </Link>
      </div>
    </div>
  );
}
