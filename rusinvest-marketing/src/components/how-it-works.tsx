import { ArrowDown, BadgeCheck, FileSignature, Search, Send } from "lucide-react";

const STEPS = [
  {
    icon: Send,
    number: "01",
    title: "Создайте заявку",
    text: "Маршрут, груз и требования к машине — без длинных брифов.",
    accent: "bg-brand text-white",
  },
  {
    icon: Search,
    number: "02",
    title: "Получите отклики",
    text: "Проверенные перевозчики увидят рейс в живой ленте.",
    accent: "bg-[#f2d9b8] text-ink",
  },
  {
    icon: BadgeCheck,
    number: "03",
    title: "Выберите исполнителя",
    text: "Сравните ставку, компанию и транспорт в одном окне.",
    accent: "bg-[#d9e6dd] text-ink",
  },
  {
    icon: FileSignature,
    number: "04",
    title: "Закройте документы",
    text: "Статусы и комплект документов остаются в истории рейса.",
    accent: "bg-ink text-white",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="section-pad scroll-mt-24 bg-surface">
      <div className="mx-auto max-w-[82rem]">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="eyebrow">Один понятный процесс</p>
            <h2 className="mt-5 font-display text-[2.35rem] font-semibold leading-[1.02] tracking-[-0.05em] md:text-5xl">
              От груза до закрывающих
              <span className="block text-muted">без потери контекста</span>
            </h2>
          </div>
          <ArrowDown className="hidden h-10 w-10 text-brand md:block" strokeWidth={1.3} />
        </div>

        <div className="mt-12 grid gap-px bg-line md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((step) => (
            <article key={step.number} className="group relative min-h-[21rem] overflow-hidden bg-white p-6 md:p-8">
              <div className={`inline-flex h-12 w-12 items-center justify-center ${step.accent}`}>
                <step.icon className="h-5 w-5 transition-transform duration-500 group-hover:rotate-12 group-hover:scale-110" />
              </div>
              <span className="absolute right-6 top-5 font-display text-5xl font-semibold text-ink/[0.06] transition group-hover:text-brand/10">
                {step.number}
              </span>
              <div className="mt-24">
                <h3 className="font-display text-2xl font-semibold tracking-tight">{step.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">{step.text}</p>
              </div>
              <div className="absolute bottom-0 left-0 h-1 w-0 bg-brand transition-all duration-500 group-hover:w-full" />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
