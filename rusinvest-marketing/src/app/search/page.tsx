import type { Metadata } from "next";
import { SearchTable } from "@/components/search-table";
import { getPublicOrdersServer } from "@/lib/orders";

export const metadata: Metadata = {
  title: "Доступные грузы",
  description:
    "Открытые контейнерные заявки: фильтр по маршруту, дате, весу и режиму НДС на платформе РУСИНВЕСТ.",
  alternates: { canonical: "/search" },
  robots: { index: false, follow: true },
};

export const revalidate = 30;

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function SearchPage({ searchParams }: Props) {
  const raw = await searchParams;
  const params = Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  );
  const response = await getPublicOrdersServer({
    origin: params.from,
    destination: params.to,
    dateFrom: params.dateFrom,
    dateTo: params.dateTo,
    containerType: params.containerType,
    minWeightKg: params.minWeight ? String(Number(params.minWeight) * 1000) : undefined,
    maxWeightKg: params.maxWeight ? String(Number(params.maxWeight) * 1000) : undefined,
    vatMode: params.vatMode,
    sort: params.sort,
    page: params.page,
  });

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 md:px-6 md:pt-32">
      <div className="max-w-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">Доступные грузы</p>
        <h1 className="mt-3 font-display text-[1.85rem] font-semibold tracking-tight text-ink md:text-[2.75rem]">
          Лента грузов
        </h1>
        <p className="mt-3 text-[0.98rem] leading-relaxed text-ink-soft md:text-[1.05rem]">
          Отфильтруйте опубликованные заявки. Для отклика потребуется регистрация и проверка компании.
        </p>
      </div>

      <div className="mt-8">
        <SearchTable initialResponse={response} initialParams={params} />
      </div>
    </div>
  );
}
