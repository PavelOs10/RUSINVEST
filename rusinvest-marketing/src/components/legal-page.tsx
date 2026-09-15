import Link from "next/link";

export const COMPANY = {
  name: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
  inn: "2315210750",
  address: "353912, Россия, Краснодарский край, г. Новороссийск, пер. Днепровского, 4, к. 9, оф. 2",
  phone: "8-800-234-86-88",
  email: "d.sobolev@rsnvs.ru",
} as const;

export function LegalPage({
  title,
  lead,
  children,
}: {
  title: string;
  lead: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl px-5 pb-20 pt-28 md:px-8 md:pt-32">
      <Link href="/" className="text-sm font-semibold text-brand hover:underline">← На главную</Link>
      <h1 className="mt-6 font-display text-3xl font-semibold tracking-tight text-ink md:text-5xl">{title}</h1>
      <p className="mt-5 max-w-3xl text-base leading-relaxed text-ink-soft">{lead}</p>
      <div className="mt-10 space-y-8 text-sm leading-7 text-ink-soft [&_h2]:font-display [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-ink [&_a]:text-brand [&_a]:underline">
        {children}
      </div>
    </div>
  );
}
