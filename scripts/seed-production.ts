import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

async function clearDatabase() {
  await prisma.platformActionLog.deleteMany();
  await prisma.bankTransaction.deleteMany();
  await prisma.bankSettlementAccount.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.tripMoneyAudit.deleteMany();
  await prisma.tripMoneyPayment.deleteMany();
  await prisma.tripMoneyRequest.deleteMany();
  await prisma.tripMoneyLimit.deleteMany();
  await prisma.tripMoneySettings.deleteMany();
  await prisma.leasingAppMessage.deleteMany();
  await prisma.leasingAppDocument.deleteMany();
  await prisma.leasingAppEvent.deleteMany();
  await prisma.leasingQuote.deleteMany();
  await prisma.leasingApplication.deleteMany();
  await prisma.backhaulSuggestion.deleteMany();
  await prisma.financeRecord.deleteMany();
  await prisma.invoice.deleteMany();
  await prisma.document.deleteMany();
  await prisma.tripEvent.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.order.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.user.deleteMany();
  await prisma.company.deleteMany();
}

async function main() {
  const adminEmail = (process.env.ADMIN_EMAIL || "admin@rusivestcargo.ru").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  const adminName = process.env.ADMIN_FULL_NAME || "Администратор";

  if (!adminPassword || adminPassword.length < 12) {
    throw new Error("ADMIN_PASSWORD обязателен (минимум 12 символов)");
  }

  console.log("Очистка базы данных...");
  await clearDatabase();

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const platform = await prisma.company.create({
    data: {
      companyName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
      companyType: "platform_operator",
      inn: "2315210750",
      city: "Новороссийск",
      address: "353912, Россия, Краснодарский край, г. Новороссийск, пер. Днепровского, 4, к. 9, оф. 2",
      contactPerson: "Соболев Дмитрий Игоревич",
      phone: "8-800-234-86-88",
      email: "d.sobolev@rsnvs.ru",
      vatMode: "vat_22",
    },
  });

  await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash,
      fullName: adminName,
      phone: "+70000000000",
      role: "admin",
      companyId: platform.id,
    },
  });

  console.log("Production seed completed.");
  console.log(`Admin email: ${adminEmail}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
