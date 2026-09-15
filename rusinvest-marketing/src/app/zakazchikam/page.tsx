import type { Metadata } from "next";
import Link from "next/link";
import { APP_REGISTER_URL } from "@/lib/api";

export const metadata: Metadata = {
  title: "Заказчикам",
  description:
    "РУСИНВЕСТ — цифровой экспедитор для заказчиков контейнерной логистики: заявка, ставка диспетчера и контроль перевозки в одной системе.",
  alternates: { canonical: "/zakazchikam" },
};

export default function ShippersPage() {
  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-28 md:px-8 md:pt-32">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-brand">Заказчикам</p>
      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-ink md:text-5xl">
        Контейнерная перевозка через цифрового экспедитора
      </h1>
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-ink-soft">
        РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.
        Заказчик работает с проверенной заявкой, ставкой диспетчера и статусами рейса без публикации контактов в открытой доске.
      </p>

      <section className="mt-12 space-y-4 text-sm leading-7 text-ink-soft">
        <h2 className="font-display text-xl font-semibold text-ink">Как это работает</h2>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Опишите маршрут, тип контейнера и параметры груза.</li>
          <li>Диспетчер проверяет заявку и подтверждает условия.</li>
          <li>Перевозчик назначается после проверки компании и транспорта.</li>
          <li>Статусы рейса и документы фиксируются в платформе.</li>
        </ol>
      </section>

      <div className="mt-10 flex flex-col gap-3 sm:flex-row">
        <a href={`${APP_REGISTER_URL}?role=shipper&source=zakazchikam`} className="btn-primary">
          Разместить груз
        </a>
        <Link href="/#calculator" className="inline-flex min-h-12 items-center justify-center border border-ink/15 px-5 text-sm font-semibold text-ink hover:border-ink">
          Получить ставку
        </Link>
      </div>
    </div>
  );
}
