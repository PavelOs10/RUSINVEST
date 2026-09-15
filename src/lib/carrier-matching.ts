import prisma from "@/lib/prisma";

/** Подбор перевозчика без рейтинга и весов: активные компании и совпадение типа контейнера в парке. */
export async function listEligibleCarriersForOrder(order: {
  containerType: string;
  containerTypeDetailed?: string | null;
}) {
  const companies = await prisma.company.findMany({
    where: {
      companyType: { in: ["carrier", "mixed"] },
      status: "active",
      accessState: { not: "emergency_blocked" },
      isBlacklisted: false,
    },
    select: {
      id: true,
      companyName: true,
      vehicles: {
        where: { fleetStatus: "active" },
        select: { containerTypesSupported: true },
      },
    },
    orderBy: { companyName: "asc" },
  });

  const wanted = [order.containerType, order.containerTypeDetailed].filter(Boolean) as string[];

  return companies
    .map((company) => {
      const typed = company.vehicles.filter((v) => v.containerTypesSupported.length > 0);
      const fleetFit =
        typed.length === 0
          ? false
          : typed.some((v) => wanted.some((code) => v.containerTypesSupported.includes(code)));
      const reason =
        typed.length === 0
          ? "Активный перевозчик, типы контейнеров в парке не указаны"
          : fleetFit
            ? "В парке есть ТС под тип контейнера заявки"
            : "Активный перевозчик, тип контейнера в парке не совпадает";
      return {
        id: company.id,
        companyName: company.companyName,
        fleetFit,
        reason,
      };
    })
    .sort((a, b) => Number(b.fleetFit) - Number(a.fleetFit) || a.companyName.localeCompare(b.companyName, "ru"));
}
