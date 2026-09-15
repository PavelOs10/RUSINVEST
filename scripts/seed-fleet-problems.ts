/**
 * Идемпотентный посев демо-проблем автопарка для приёмки ТЗ.
 * Не затирает чужие данные: пропускает компанию, если уже есть ≥10 проблем.
 */
import { PrismaClient } from "@prisma/client";
import { seedFleetProblemsModule } from "../prisma/seed-fleet-problems";

const prisma = new PrismaClient();

async function main() {
  const carriers = await prisma.company.findMany({
    where: {
      companyType: { in: ["carrier", "mixed"] },
      companyName: { contains: "Демо" },
    },
    select: { id: true, companyName: true },
  });
  if (!carriers.length) {
    console.log("Компания с «Демо» в названии не найдена — посев пропущен, чтобы не затронуть боевые компании.");
  }
  for (const company of carriers) {
    const count = await prisma.fleetProblem.count({ where: { companyId: company.id } });
    if (count > 0) {
      console.log(`${company.companyName}: уже ${count} проблем, пропуск`);
      continue;
    }
    const trucks = await prisma.vehicle.findMany({
      where: { companyId: company.id, vehicleKind: "truck" },
      orderBy: { truckNumber: "asc" },
    });
    const trailers = await prisma.vehicle.findMany({
      where: { companyId: company.id, vehicleKind: "trailer" },
      orderBy: { truckNumber: "asc" },
    });
    const drivers = await prisma.driver.findMany({ where: { companyId: company.id }, orderBy: { fullName: "asc" } });
    const owner = await prisma.user.findFirst({
      where: { companyId: company.id, role: "carrier_owner" },
      orderBy: { createdAt: "asc" },
    });
    const trip = await prisma.trip.findFirst({
      where: { carrierCompanyId: company.id },
      orderBy: { createdAt: "desc" },
    });
    if (!owner || trucks.length < 1) {
      console.log(`${company.companyName}: нет владельца или ТС, пропуск`);
      continue;
    }
    await seedFleetProblemsModule(prisma, {
      companyId: company.id,
      carrierUserId: owner.id,
      carrierUserName: owner.fullName,
      vehicle1Id: trucks[0].id,
      vehicle2Id: trucks[1]?.id || trucks[0].id,
      vehicle3Id: trucks[2]?.id || trucks[0].id,
      trailer1Id: trailers[0]?.id || null,
      trailer2Id: trailers[1]?.id || trailers[0]?.id || null,
      driver1Id: drivers[0]?.id || null,
      driver2Id: drivers[1]?.id || drivers[0]?.id || null,
      trip1Id: trip?.id || null,
    });
    console.log(`${company.companyName}: демо-проблемы созданы`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
