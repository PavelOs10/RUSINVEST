/**
 * Посев данных для приёмки модуля «Сводка по водителям».
 * Только демо-компании. Боевые автопарки не трогает.
 */
import { PrismaClient } from "@prisma/client";
import { seedDriverSummaryModule } from "../prisma/seed-driver-summary";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] } },
    select: { id: true, companyName: true },
  });
  const targets = carriers.filter((c) => /демо|трансконтейнер|русинвест|транслогистика/i.test(c.companyName));
  if (!targets.length) {
    console.log("Демо-компаний для посева сводки по водителям нет — боевые автопарки не трогаем.");
    return;
  }
  for (const company of targets) {
    await seedDriverSummaryModule(prisma, { companyId: company.id, companyName: company.companyName });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
