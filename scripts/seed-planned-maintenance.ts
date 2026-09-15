/**
 * Идемпотентный посев планового обслуживания для приёмки ТЗ.
 * Не очищает базу: добавляет ТС/регламенты перевозчикам, если данных мало.
 */
import { PrismaClient } from "@prisma/client";
import { seedPlannedMaintenanceModule } from "../prisma/seed-planned-maintenance";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: { companyType: { in: ["carrier", "mixed"] } },
    select: { id: true, companyName: true, _count: { select: { vehicles: true, serviceReminders: true } } },
  });
  const targets = carriers.filter((c) => /демо|трансконтейнер|русинвест/i.test(c.companyName));
  if (!targets.length) {
    console.log("Демо-компаний для посева планового обслуживания нет — боевые автопарки не трогаем.");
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
    await seedPlannedMaintenanceModule(prisma, {
      companyId: company.id,
      carrierUserId: owner.id,
      carrierUserName: owner.fullName,
      carrierUserEmail: owner.email,
    });
    const after = await prisma.serviceReminder.count({ where: { companyId: company.id } });
    const trucks = await prisma.vehicle.count({ where: { companyId: company.id, vehicleKind: "truck" } });
    console.log(`${company.companyName}: ТС ${trucks}, правил ТО ${after}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
