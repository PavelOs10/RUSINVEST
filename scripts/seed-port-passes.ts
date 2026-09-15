/**
 * Идемпотентный посев модуля «Пропуска» для приёмки ТЗ.
 */
import { PrismaClient } from "@prisma/client";
import { seedPortPassesModule } from "../prisma/seed-port-passes";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] } },
    select: { id: true, companyName: true },
  });
  const targets = carriers.filter((c) => /демо|трансконтейнер|русинвест|транслогистик/i.test(c.companyName));
  if (!targets.length) {
    console.log("Демо-компаний для посева пропусков нет — боевые автопарки не трогаем.");
    return;
  }
  for (const company of targets) {
    const owner = await prisma.user.findFirst({
      where: { companyId: company.id, role: "carrier_owner" },
      orderBy: { createdAt: "asc" },
    });
    if (!owner) {
      console.log(`${company.companyName}: нет владельца, пропуск`);
      continue;
    }
    await seedPortPassesModule(prisma, {
      companyId: company.id,
      companyName: company.companyName,
      carrierUserId: owner.id,
      carrierUserName: owner.fullName,
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
