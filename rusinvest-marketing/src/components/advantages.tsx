import { FileCheck2, ShieldCheck, Zap } from "lucide-react";

const ITEMS = [
  {
    icon: ShieldCheck,
    title: "Безопасность сделок",
    text: "Проверенные контрагенты, контроль статусов перевозки и прозрачная история взаимодействий.",
  },
  {
    icon: Zap,
    title: "Скорость поиска",
    text: "Открытая лента контейнерных заявок и контролируемые отклики с подтверждением диспетчера.",
  },
  {
    icon: FileCheck2,
    title: "Документы онлайн",
    text: "Договор, ТТН и закрывающие документы в одном кабинете. Поддержка электронного документооборота.",
  },
];

export function Advantages() {
  return (
    <section id="advantages" className="section-pad scroll-mt-24 bg-sand">
      <div className="mx-auto max-w-[82rem]">
        <div className="grid gap-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
          <div>
          <p className="eyebrow">Почему РУСИНВЕСТ</p>
          <h2 className="mt-5 font-display text-[2.25rem] font-medium leading-[1.04] tracking-[-0.045em] text-ink md:text-5xl">
            Логистика без
            <span className="block text-muted">слепых зон</span>
          </h2>
          <p className="mt-5 max-w-md text-[0.98rem] leading-relaxed text-ink-soft md:text-[1.05rem]">
            Все участники, статусы и документы собраны в одной системе. Вы видите, что происходит с перевозкой, и принимаете решения на данных.
          </p>
          </div>

        <div className="border-t border-ink/20">
          {ITEMS.map((item, index) => (
            <article
              key={item.title}
              className="group grid gap-5 border-b border-ink/20 py-7 transition md:grid-cols-[3rem_1fr_1.4fr] md:items-start md:py-9"
              style={{ animationDelay: `${index * 80}ms` }}
            >
              <span className="font-display text-sm text-muted">0{index + 1}</span>
              <div>
                <div className="inline-flex h-10 w-10 items-center justify-center border border-brand/30 text-brand transition group-hover:bg-brand group-hover:text-white">
                  <item.icon className="h-5 w-5" strokeWidth={1.6} />
                </div>
                <h3 className="mt-4 font-display text-xl font-medium text-ink">{item.title}</h3>
              </div>
              <p className="text-sm leading-relaxed text-ink-soft md:pt-1">{item.text}</p>
            </article>
          ))}
        </div>
        </div>
      </div>
    </section>
  );
}
