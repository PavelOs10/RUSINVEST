/**
 * Идемпотентный посев склада для приёмки ТЗ.
 * Не трогает боевые компании: только название с «Демо».
 */
import { PrismaClient } from "@prisma/client";
import { seedWarehouseModule } from "../prisma/seed-warehouse";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] } },
    select: { id: true, companyName: true, _count: { select: { spareParts: true } } },
  });
  const targets = carriers.filter(
    (c) => /демо|трансконтейнер/i.test(c.companyName) || (c._count.spareParts > 0 && c._count.spareParts < 12)
  );
  if (!targets.length) {
    console.log("Подходящих компаний для посева склада нет — боевые пустые склады не трогаем.");
  }
  for (const company of targets) {
    const owner = await prisma.user.findFirst({
      where: { companyId: company.id, role: "carrier_owner" },
      orderBy: { createdAt: "asc" },
    });
    const trucks = await prisma.vehicle.findMany({
      where: { companyId: company.id, vehicleKind: "truck" },
      orderBy: { truckNumber: "asc" },
    });
    if (!owner || trucks.length < 1) {
      console.log(`${company.companyName}: нет владельца или ТС, пропуск`);
      continue;
    }
    await seedWarehouseModule(prisma, {
      companyId: company.id,
      carrierUserId: owner.id,
      carrierUserName: owner.fullName,
      vehicle1Id: trucks[0].id,
      vehicle2Id: trucks[1]?.id || trucks[0].id,
    });
    console.log(`${company.companyName}: склад заполнен`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
