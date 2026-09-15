/**
 * Идемпотентный посев модуля «Контроль топлива» для приёмки ТЗ.
 */
import { PrismaClient } from "@prisma/client";
import { seedFuelControlModule } from "../prisma/seed-fuel-control";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] } },
    select: { id: true, companyName: true },
  });
  const targets = carriers.filter((c) => /демо|трансконтейнер|русинвест/i.test(c.companyName));
  if (!targets.length) {
    console.log("Демо-компаний для посева контроля топлива нет — боевые автопарки не трогаем.");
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
    await seedFuelControlModule(prisma, {
      companyId: company.id,
      companyName: company.companyName,
      carrierUserId: owner.id,
      carrierUserName: owner.fullName,
      carrierUserEmail: owner.email,
      carrierUserPhone: owner.phone,
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
