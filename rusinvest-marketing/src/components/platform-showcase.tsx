import { Building2, Package, Truck } from "lucide-react";

const PARTS = [
  {
    icon: Package,
    audience: "Заказчикам",
    title: "Разместите контейнерный груз",
    text: "Опишите маршрут и параметры перевозки. Диспетчер проверяет заявку перед публикацией и помогает получить ставку по действующим условиям.",
    href: "/zakazchikam",
  },
  {
    icon: Truck,
    audience: "Перевозчикам",
    title: "Найдите подтверждённые рейсы",
    text: "Открытые заявки доступны после проверки компании. Отклик идёт по установленным условиям без открытого аукциона контактов.",
    href: "/perevozchikam",
  },
  {
    icon: Building2,
    audience: "Сервисы",
    title: "Сопровождение в одной системе",
    text: "РУСИНВЕСТ связывает заказчиков и перевозчиков с сервисами контейнерной логистики: контроль рейса, документы и расчёты в платформе.",
    href: "/konteynernye-avtoperevozki",
  },
];

export function PlatformShowcase() {
  return (
    <section className="section-pad overflow-hidden bg-[#dcd6c9]">
      <div className="mx-auto max-w-[82rem]">
        <div className="grid items-end gap-8 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Платформа</p>
            <h2 className="mt-5 max-w-2xl font-display text-[2.35rem] font-semibold leading-[1.02] tracking-[-0.05em] md:text-5xl lg:text-6xl">
              Три части одной системы.
              <span className="block text-ink/35">Заказчик, перевозчик, сервисы.</span>
            </h2>
          </div>
          <p className="max-w-xl text-base leading-relaxed text-ink-soft lg:justify-self-end">
            РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.
          </p>
        </div>

        <div className="mt-14 grid gap-px overflow-hidden border border-black/10 bg-black/10 md:grid-cols-3">
          {PARTS.map(({ icon: Icon, audience, title, text, href }) => (
            <article key={audience} className="relative bg-[#f1f0ea] p-7 md:p-8">
              <div className="flex items-center justify-between gap-3">
                <span className="grid h-10 w-10 place-items-center bg-brand text-white">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-brand">{audience}</span>
              </div>
              <h3 className="mt-8 font-display text-xl font-semibold text-ink">{title}</h3>
              <p className="mt-3 text-sm leading-relaxed text-ink-soft">{text}</p>
              <a href={href} className="mt-8 inline-flex text-sm font-semibold text-brand hover:underline">
                Подробнее
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
