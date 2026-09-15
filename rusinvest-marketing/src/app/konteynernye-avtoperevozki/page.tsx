import type { Metadata } from "next";
import Link from "next/link";
import { getActiveLocations } from "@/data/locations";

export const metadata: Metadata = {
  title: "Контейнерные автоперевозки",
  description:
    "Контейнерные автоперевозки через цифрового экспедитора РУСИНВЕСТ: порты и логистические узлы в одной системе без вымышленных тарифов на публичных страницах.",
  alternates: { canonical: "/konteynernye-avtoperevozki" },
};

export default function ContainerTruckingPage() {
  const ports = getActiveLocations().filter((location) => location.type === "port");
  const hubs = getActiveLocations().filter((location) => location.type === "hub");

  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-28 md:px-8 md:pt-32">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">Сервис</p>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-ink md:text-5xl">
        Контейнерные автоперевозки
      </h1>
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-ink-soft">
        РУСИНВЕСТ организует контейнерные автоперевозки как цифровой экспедитор: от заявки и назначения перевозчика до контроля рейса и документов.
        На публичных страницах мы не публикуем вымышленные цены, расстояния и сроки.
      </p>

      <section className="mt-12 space-y-4 text-sm leading-7 text-ink-soft">
        <h2 className="font-display text-xl font-semibold text-ink">Контейнерные порты</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {ports.map((port) => (
            <li key={port.id}>
              {port.href ? (
                <Link href={port.href} className="text-brand hover:underline">
                  {port.displayName}
                </Link>
              ) : (
                port.displayName
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10 space-y-4 text-sm leading-7 text-ink-soft">
        <h2 className="font-display text-xl font-semibold text-ink">Логистические узлы</h2>
        <ul className="grid gap-2 sm:grid-cols-2">
          {hubs.map((hub) => (
            <li key={hub.id}>
              {hub.href ? (
                <Link href={hub.href} className="text-brand hover:underline">
                  {hub.displayName}
                </Link>
              ) : (
                hub.displayName
              )}
            </li>
          ))}
        </ul>
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <Link href="/zakazchikam" className="btn-primary">
          Заказчикам
        </Link>
        <Link href="/perevozchikam" className="inline-flex min-h-12 items-center justify-center border border-ink/15 px-5 text-sm font-semibold text-ink hover:border-ink">
          Перевозчикам
        </Link>
      </div>
    </div>
  );
}
