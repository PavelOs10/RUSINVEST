import type { Metadata } from "next";
import Link from "next/link";
import { APP_REGISTER_URL } from "@/lib/api";

export const metadata: Metadata = {
  title: "Перевозчикам",
  description:
    "РУСИНВЕСТ для перевозчиков: доступные контейнерные заявки после проверки компании, отклик по установленным условиям и работа с рейсом в платформе.",
  alternates: { canonical: "/perevozchikam" },
};

export default function CarriersPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-28 md:px-8 md:pt-32">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">Перевозчикам</p>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-ink md:text-5xl">
        Доступные контейнерные грузы без открытого аукциона
      </h1>
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-ink-soft">
        РУСИНВЕСТ публикует заявки после проверки. Перевозчик видит маршрут и условия, откликается в платформе и ведёт рейс со статусами и документами.
      </p>

      <section className="mt-12 space-y-4 text-sm leading-7 text-ink-soft">
        <h2 className="font-display text-xl font-semibold text-ink">Что доступно</h2>
        <ul className="list-disc space-y-2 pl-5">
          <li>Лента открытых заявок с фильтрами по маршруту и параметрам груза.</li>
          <li>Отклик по установленным условиям после проверки компании.</li>
          <li>Сопровождение рейса и документов в кабинете.</li>
        </ul>
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <a href={`${APP_REGISTER_URL}?role=carrier&source=perevozchikam`} className="btn-primary">
          Найти груз
        </a>
        <Link href="/search" className="inline-flex min-h-12 items-center justify-center border border-ink/15 px-5 text-sm font-semibold text-ink hover:border-ink">
          Смотреть доступные грузы
        </Link>
      </div>
    </div>
  );
}
