import {
  PrismaClient,
  type ContainerType,
  type CustomsRegime,
  type OrderDirection,
  type OrderStatus,
  type PickupType,
  type VatMode,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { estimateTotalWeight, mapDetailedContainerToLegacy } from "../src/lib/order-options";
import { estimateCityDistance } from "../src/lib/distances";
import {
  getOrCreateNominalAccount,
  recordLedgerEvent,
  syncNominalAccountFromModules,
} from "../src/lib/nominal-account";

const prisma = new PrismaClient();

type OrderSeed = {
  orderNumber: string;
  shipperKey: "north" | "south";
  cargoName: string;
  cargoType?: string;
  containerDetailed: string;
  containerCount?: number;
  pickupType: PickupType;
  pickupAddress: string;
  pickupCity: string;
  dropoffAddress: string;
  dropoffCity: string;
  returnContainerRequired?: boolean;
  readyDate: string;
  deliveryDate?: string;
  ratePrice: number;
  status: OrderStatus;
  orderDirection: OrderDirection;
  portCode: "NUTEP" | "NLE" | "NMTP";
  cargoWeight: number;
  cargoWeightMin?: number;
  customsRegime: CustomsRegime;
  customsAddress?: string;
  shippingLine: string;
  vatMode: VatMode;
  packaging: string;
  adrClasses?: number[];
  readyDateTo?: string;
  isDangerousCargo?: boolean;
  paymentTerms?: string;
  specialRequirements?: string;
};

const ORDER_TEMPLATES: OrderSeed[] = [
  {
    orderNumber: "RI-2026-00001",
    shipperKey: "north",
    cargoName: "Электроника и бытовая техника",
    cargoType: "генеральный груз",
    containerDetailed: "40HC",
    pickupType: "terminal",
    pickupAddress: "КТК «Северный», ул. Логистическая, 15",
    pickupCity: "Москва",
    dropoffAddress: "пр. Промышленный, 8",
    dropoffCity: "Санкт-Петербург",
    returnContainerRequired: true,
    readyDate: "2026-05-25",
    deliveryDate: "2026-05-27",
    ratePrice: 85000,
    status: "in_progress",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 18500,
    customsRegime: "GTD",
    shippingLine: "Maersk",
    vatMode: "vat_22",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00002",
    shipperKey: "north",
    cargoName: "Продукты питания",
    containerDetailed: "40RF",
    pickupType: "port",
    pickupAddress: "Морской терминал, причал 3",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Складская, 22",
    dropoffCity: "Краснодар",
    readyDate: "2026-05-28",
    deliveryDate: "2026-05-29",
    ratePrice: 45000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NLE",
    cargoWeight: 12000,
    cargoWeightMin: 10000,
    customsRegime: "GTD",
    shippingLine: "Адмирал",
    vatMode: "vat_10",
    packaging: "Палетный груз",
    adrClasses: [3],
    readyDateTo: "2026-06-02",
  },
  {
    orderNumber: "RI-2026-00003",
    shipperKey: "north",
    cargoName: "Стройматериалы",
    containerDetailed: "20DC",
    containerCount: 2,
    pickupType: "warehouse",
    pickupAddress: "ул. Заводская, 5",
    pickupCity: "Санкт-Петербург",
    dropoffAddress: "ул. Строительная, 1",
    dropoffCity: "Москва",
    returnContainerRequired: true,
    readyDate: "2026-06-01",
    deliveryDate: "2026-06-03",
    ratePrice: 62000,
    status: "verified",
    orderDirection: "export_backhaul",
    portCode: "NMTP",
    cargoWeight: 16800,
    customsRegime: "TT",
    customsAddress: "Таможня Внуково, зона СВХ «Восток»",
    shippingLine: "CSCL",
    vatMode: "no_vat",
    packaging: "Мешки",
  },
  {
    orderNumber: "RI-2026-00004",
    shipperKey: "north",
    cargoName: "Одежда и текстиль",
    containerDetailed: "40DC",
    pickupType: "terminal",
    pickupAddress: "КТК Москва, ворота 12",
    pickupCity: "Москва",
    dropoffAddress: "ТЛЦ Екатеринбург, сектор B",
    dropoffCity: "Екатеринбург",
    returnContainerRequired: true,
    readyDate: "2026-06-05",
    deliveryDate: "2026-06-08",
    ratePrice: 120000,
    status: "new",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 14200,
    customsRegime: "GTD",
    shippingLine: "Admiral",
    vatMode: "vat_22",
    packaging: "Коробки",
  },
  {
    orderNumber: "RI-2026-00005",
    shipperKey: "north",
    cargoName: "Мебель",
    containerDetailed: "40HC",
    pickupType: "warehouse",
    pickupAddress: "ул. Мебельная, 3",
    pickupCity: "Казань",
    dropoffAddress: "ул. Торговая, 18",
    dropoffCity: "Самара",
    readyDate: "2026-06-10",
    ratePrice: 58000,
    status: "draft",
    orderDirection: "export_backhaul",
    portCode: "NLE",
    cargoWeight: 9800,
    customsRegime: "GTD",
    shippingLine: "HMM",
    vatMode: "vat_5",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00006",
    shipperKey: "north",
    cargoName: "Химические реагенты",
    containerDetailed: "TC20",
    pickupType: "port",
    pickupAddress: "НЛЭ, зона 4",
    pickupCity: "Новороссийск",
    dropoffAddress: "пр. Химиков, 7",
    dropoffCity: "Ростов-на-Дону",
    readyDate: "2026-05-30",
    deliveryDate: "2026-05-31",
    ratePrice: 95000,
    status: "assigned",
    orderDirection: "import_route",
    portCode: "NLE",
    cargoWeight: 18500,
    customsRegime: "TT",
    customsAddress: "Таможня Ростов-на-Дону, ул. Таможенная, 1",
    shippingLine: "COSCO",
    vatMode: "vat_22",
    packaging: "Коробки",
    isDangerousCargo: true,
    specialRequirements: "ADR, температурный контроль не требуется",
  },
  {
    orderNumber: "RI-2026-00007",
    shipperKey: "north",
    cargoName: "Автозапчасти",
    containerDetailed: "40DC",
    pickupType: "terminal",
    pickupAddress: "КТК «Южный», площадка 2",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Автозаводская, 44",
    dropoffCity: "Воронеж",
    readyDate: "2026-05-15",
    deliveryDate: "2026-05-17",
    ratePrice: 78000,
    status: "completed",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 15600,
    customsRegime: "GTD",
    shippingLine: "Maersk",
    vatMode: "vat_22",
    packaging: "Палетный груз",
    paymentTerms: "10 дней после доставки",
  },
  {
    orderNumber: "RI-2026-00008",
    shipperKey: "north",
    cargoName: "Фармацевтика",
    containerDetailed: "20RF",
    pickupType: "port",
    pickupAddress: "НМТП, терминал реф",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Медицинская, 2",
    dropoffCity: "Москва",
    readyDate: "2026-05-10",
    deliveryDate: "2026-05-12",
    ratePrice: 135000,
    status: "docs_pending",
    orderDirection: "import_route",
    portCode: "NMTP",
    cargoWeight: 8400,
    customsRegime: "GTD",
    shippingLine: "CMA",
    vatMode: "vat_10",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00009",
    shipperKey: "north",
    cargoName: "Керамическая плитка",
    containerDetailed: "40OT",
    pickupType: "warehouse",
    pickupAddress: "ул. Керамическая, 11",
    pickupCity: "Краснодар",
    dropoffAddress: "ул. Строительная, 5",
    dropoffCity: "Ставрополь",
    readyDate: "2026-04-20",
    deliveryDate: "2026-04-21",
    ratePrice: 32000,
    status: "closed",
    orderDirection: "export_backhaul",
    portCode: "NLE",
    cargoWeight: 22000,
    customsRegime: "GTD",
    shippingLine: "Admiral",
    vatMode: "no_vat",
    packaging: "Навалом",
  },
  {
    orderNumber: "RI-2026-00010",
    shipperKey: "north",
    cargoName: "Оборудование для нефтянки",
    containerDetailed: "FR40",
    pickupType: "terminal",
    pickupAddress: "КТК «Северный»",
    pickupCity: "Москва",
    dropoffAddress: "пр. Нефтяников, 3",
    dropoffCity: "Тюмень",
    readyDate: "2026-05-18",
    ratePrice: 210000,
    status: "dispute",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 26500,
    customsRegime: "TT",
    customsAddress: "СВХ «Урал», Екатеринбург",
    shippingLine: "HMM",
    vatMode: "vat_22",
    packaging: "Мешки",
    isDangerousCargo: true,
    specialRequirements: "Негабарит, согласование маршрута",
  },
  {
    orderNumber: "RI-2026-00011",
    shipperKey: "south",
    cargoName: "Цитрусовые",
    containerDetailed: "40RF",
    pickupType: "port",
    pickupAddress: "НУТЭП, холодильный терминал",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Овощная, 6",
    dropoffCity: "Москва",
    readyDate: "2026-05-26",
    deliveryDate: "2026-05-28",
    ratePrice: 98000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 11500,
    customsRegime: "GTD",
    shippingLine: "Maersk",
    vatMode: "vat_10",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00012",
    shipperKey: "south",
    cargoName: "Минеральные удобрения",
    containerDetailed: "20DC",
    containerCount: 2,
    pickupType: "port",
    pickupAddress: "НМТП, склад 7",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Агро, 14",
    dropoffCity: "Белгород",
    readyDate: "2026-06-02",
    deliveryDate: "2026-06-04",
    ratePrice: 112000,
    status: "verified",
    orderDirection: "import_route",
    portCode: "NMTP",
    cargoWeight: 19800,
    customsRegime: "GTD",
    shippingLine: "COSCO",
    vatMode: "vat_0",
    packaging: "Мешки",
  },
  {
    orderNumber: "RI-2026-00013",
    shipperKey: "south",
    cargoName: "Пиво и напитки",
    containerDetailed: "40RF",
    pickupType: "warehouse",
    pickupAddress: "ул. Пивоваренная, 2",
    pickupCity: "Краснодар",
    dropoffAddress: "ул. Розничная, 9",
    dropoffCity: "Сочи",
    readyDate: "2026-05-29",
    ratePrice: 38000,
    status: "published",
    orderDirection: "export_backhaul",
    portCode: "NLE",
    cargoWeight: 10200,
    customsRegime: "GTD",
    shippingLine: "CMA",
    vatMode: "vat_22",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00014",
    shipperKey: "south",
    cargoName: "Лесоматериалы",
    containerDetailed: "40OT",
    pickupType: "terminal",
    pickupAddress: "КТК Архангельск",
    pickupCity: "Архангельск",
    dropoffAddress: "ул. Деревообрабатывающая, 1",
    dropoffCity: "Москва",
    readyDate: "2026-06-07",
    deliveryDate: "2026-06-10",
    ratePrice: 165000,
    status: "verified",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 24000,
    customsRegime: "GTD",
    shippingLine: "Admiral",
    vatMode: "no_vat",
    packaging: "Навалом",
  },
  {
    orderNumber: "RI-2026-00015",
    shipperKey: "south",
    cargoName: "Бытовая химия",
    containerDetailed: "20DC",
    pickupType: "port",
    pickupAddress: "НЛЭ, зона 2",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Складская, 30",
    dropoffCity: "Волгоград",
    readyDate: "2026-06-03",
    ratePrice: 72000,
    status: "assigned",
    orderDirection: "import_route",
    portCode: "NLE",
    cargoWeight: 13200,
    customsRegime: "TT",
    customsAddress: "Таможня Волгоград, ул. Портовая, 5",
    shippingLine: "HMM",
    vatMode: "vat_22",
    packaging: "Мешки",
    isDangerousCargo: true,
  },
  {
    orderNumber: "RI-2026-00016",
    shipperKey: "south",
    cargoName: "Кофе в зёрнах",
    containerDetailed: "20RF",
    pickupType: "port",
    pickupAddress: "НУТЭП",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Обжарочная, 4",
    dropoffCity: "Ростов-на-Дону",
    readyDate: "2026-05-27",
    deliveryDate: "2026-05-28",
    ratePrice: 41000,
    status: "in_progress",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 9800,
    customsRegime: "GTD",
    shippingLine: "Maersk",
    vatMode: "vat_10",
    packaging: "Мешки",
  },
  {
    orderNumber: "RI-2026-00017",
    shipperKey: "north",
    cargoName: "Гранула пластика",
    containerDetailed: "40HC",
    pickupType: "terminal",
    pickupAddress: "КТК «Южный»",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Промышленная, 20",
    dropoffCity: "Липецк",
    readyDate: "2026-06-04",
    ratePrice: 88000,
    status: "new",
    orderDirection: "import_route",
    portCode: "NMTP",
    cargoWeight: 17500,
    customsRegime: "GTD",
    shippingLine: "CSCL",
    vatMode: "vat_22",
    packaging: "Мешки",
  },
  {
    orderNumber: "RI-2026-00018",
    shipperKey: "south",
    cargoName: "Металлопрокат",
    containerDetailed: "FR20",
    pickupType: "warehouse",
    pickupAddress: "ул. Металлургическая, 8",
    pickupCity: "Челябинск",
    dropoffAddress: "ул. Заводская, 2",
    dropoffCity: "Москва",
    readyDate: "2026-06-06",
    ratePrice: 145000,
    status: "verified",
    orderDirection: "export_backhaul",
    portCode: "NLE",
    cargoWeight: 21000,
    customsRegime: "GTD",
    shippingLine: "COSCO",
    vatMode: "no_vat",
    packaging: "Навалом",
  },
  {
    orderNumber: "RI-2026-00019",
    shipperKey: "north",
    cargoName: "Детские игрушки",
    containerDetailed: "40DC",
    pickupType: "port",
    pickupAddress: "НМТП",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Торговая, 55",
    dropoffCity: "Нижний Новгород",
    readyDate: "2026-06-08",
    ratePrice: 91000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NMTP",
    cargoWeight: 12800,
    customsRegime: "GTD",
    shippingLine: "Admiral",
    vatMode: "vat_22",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00020",
    shipperKey: "south",
    cargoName: "Соки и концентраты",
    containerDetailed: "40RF",
    pickupType: "port",
    pickupAddress: "НЛЭ",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Пищевая, 12",
    dropoffCity: "Тула",
    readyDate: "2026-06-09",
    ratePrice: 102000,
    status: "verified",
    orderDirection: "import_route",
    portCode: "NLE",
    cargoWeight: 14100,
    customsRegime: "GTD",
    shippingLine: "CMA",
    vatMode: "vat_10",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00021",
    shipperKey: "north",
    cargoName: "Химикаты промышленные",
    containerDetailed: "20DC",
    pickupType: "port",
    pickupAddress: "ул. Сухумское шоссе, 17А",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Промышленная, 4",
    dropoffCity: "Ростов-на-Дону",
    readyDate: "2026-06-10",
    readyDateTo: "2026-06-12",
    deliveryDate: "2026-06-14",
    ratePrice: 78000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NUTEP",
    cargoWeight: 22000,
    cargoWeightMin: 20000,
    customsRegime: "GTD",
    shippingLine: "Адмирал",
    vatMode: "vat_22",
    packaging: "Мешки",
    adrClasses: [6],
  },
  {
    orderNumber: "RI-2026-00022",
    shipperKey: "north",
    cargoName: "Мебель корпусная",
    containerDetailed: "40HC",
    pickupType: "port",
    pickupAddress: "ул. Портовая, д. 2А",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Складская, 9",
    dropoffCity: "Воронеж",
    readyDate: "2026-06-11",
    deliveryDate: "2026-06-13",
    ratePrice: 95000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NLE",
    cargoWeight: 19500,
    customsRegime: "GTD",
    shippingLine: "ЛИДЕР ЛАЙН",
    vatMode: "no_vat",
    packaging: "Палетный груз",
  },
  {
    orderNumber: "RI-2026-00023",
    shipperKey: "north",
    cargoName: "Зерно пшеница",
    containerDetailed: "40DC",
    pickupType: "warehouse",
    pickupAddress: "ул. Элеваторная, 1",
    pickupCity: "Краснодар",
    dropoffAddress: "ул. Портовая, д. 14",
    dropoffCity: "Новороссийск",
    readyDate: "2026-06-12",
    ratePrice: 54000,
    status: "published",
    orderDirection: "export_backhaul",
    portCode: "NMTP",
    cargoWeight: 25000,
    cargoWeightMin: 20000,
    customsRegime: "GTD",
    shippingLine: "Адмирал",
    vatMode: "vat_10",
    packaging: "Навалом",
  },
  {
    orderNumber: "RI-2026-00024",
    shipperKey: "north",
    cargoName: "Автозапчасти",
    containerDetailed: "45HC",
    pickupType: "warehouse",
    pickupAddress: "ул. Автодорожная, 7",
    pickupCity: "Москва",
    dropoffAddress: "ул. Сухумское шоссе, 17А",
    dropoffCity: "Новороссийск",
    readyDate: "2026-06-13",
    readyDateTo: "2026-06-15",
    ratePrice: 118000,
    status: "verified",
    orderDirection: "export_backhaul",
    portCode: "NUTEP",
    cargoWeight: 16800,
    customsRegime: "TT",
    customsAddress: "Таможня «Южная», СВХ №2",
    shippingLine: "МАНГУСТ",
    vatMode: "vat_22",
    packaging: "Коробки",
    adrClasses: [2],
  },
  {
    orderNumber: "RI-2026-00025",
    shipperKey: "north",
    cargoName: "Текстиль и одежда",
    containerDetailed: "40HCPW",
    pickupType: "port",
    pickupAddress: "ул. Портовая, д. 14",
    pickupCity: "Новороссийск",
    dropoffAddress: "ул. Торговая, 18",
    dropoffCity: "Казань",
    readyDate: "2026-06-14",
    deliveryDate: "2026-06-16",
    ratePrice: 88000,
    status: "published",
    orderDirection: "import_route",
    portCode: "NMTP",
    cargoWeight: 15200,
    cargoWeightMin: 12000,
    customsRegime: "GTD",
    shippingLine: "НОВАСТАР",
    vatMode: "vat_7",
    packaging: "Коробки",
  },
];

async function main() {
  console.log("Seeding database...");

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

  const passwordHash = await bcrypt.hash("demo123", 12);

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

  const shipperNorth = await prisma.company.create({
    data: {
      companyName: "ООО «Торговый Дом Север»",
      companyType: "shipper",
      inn: "7709876543",
      city: "Москва",
      contactPerson: "Иванов А.П.",
      phone: "+7 (495) 987-65-43",
      vatMode: "vat_22",
    },
  });

  const shipperSouth = await prisma.company.create({
    data: {
      companyName: "ООО «АгроЛогистик Юг»",
      companyType: "shipper",
      inn: "2310987654",
      city: "Краснодар",
      contactPerson: "Смирнова О.В.",
      phone: "+7 (861) 555-12-34",
      vatMode: "vat_10",
    },
  });

  const carrier = await prisma.company.create({
    data: {
      companyName: "ООО «ТрансКонтейнер Плюс»",
      companyType: "carrier",
      inn: "2310123456",
      city: "Новороссийск",
      contactPerson: "Петров С.В.",
      phone: "+7 (8617) 123-456",
      vatMode: "no_vat",
    },
  });

  const shippingLineCo = await prisma.company.create({
    data: {
      companyName: "Адмирал — линия",
      companyType: "shipping_line",
      inn: "2310999888",
      city: "Новороссийск",
      contactPerson: "Линейный оператор",
      phone: "+7 (8617) 555-000",
      shippingLineName: "Адмирал",
    },
  });

  const shippers = { north: shipperNorth, south: shipperSouth };

  const admin = await prisma.user.create({
    data: {
      email: "admin@rusinvest.ru",
      passwordHash,
      fullName: "Системный Администратор",
      phone: "+79001234567",
      role: "admin",
      companyId: platform.id,
    },
  });

  const dispatcher = await prisma.user.create({
    data: {
      email: "dispatcher@rusinvest.ru",
      passwordHash,
      fullName: "Сидорова Елена",
      phone: "+79001234568",
      role: "dispatcher",
      companyId: platform.id,
    },
  });

  const shipperUser = await prisma.user.create({
    data: {
      email: "shipper@example.ru",
      passwordHash,
      fullName: "Иванов Алексей",
      phone: "+79001234569",
      role: "shipper",
      companyId: shipperNorth.id,
    },
  });

  await prisma.user.create({
    data: {
      email: "shipper2@example.ru",
      passwordHash,
      fullName: "Смирнова Ольга",
      phone: "+79001234572",
      role: "shipper",
      companyId: shipperSouth.id,
    },
  });

  const carrierUser = await prisma.user.create({
    data: {
      email: "carrier@trans.ru",
      passwordHash,
      fullName: "Петров Сергей",
      phone: "+79001234570",
      role: "carrier_owner",
      companyId: carrier.id,
    },
  });

  await prisma.user.create({
    data: {
      email: "line@admiral.ru",
      passwordHash,
      fullName: "Оператор Адмирал",
      phone: "+79001234574",
      role: "shipping_line",
      companyId: shippingLineCo.id,
    },
  });

  const driver1 = await prisma.driver.create({
    data: {
      companyId: carrier.id,
      lastName: "Козлов",
      firstName: "Дмитрий",
      middleName: "Сергеевич",
      fullName: "Козлов Дмитрий Сергеевич",
      phone: "+79001234571",
      birthDate: new Date("1985-03-12"),
      inn: "770123456789",
      citizenship: "Россия",
      snils: "123-456-789 00",
      licenseNumber: "77 12 345678",
      currentLocation: "Москва",
      phones: {
        create: [
          { phone: "+79001234571", label: "основной", sortOrder: 0 },
          { phone: "+79007654321", label: "рабочий", sortOrder: 1 },
        ],
      },
      identityDocuments: {
        create: [
          {
            documentType: "passport_rf",
            series: "4510",
            number: "123456",
            divisionCode: "770-001",
            issueDate: new Date("2010-05-20"),
            issuedBy: "ОУФМС по г. Москве",
            registrationAddress: "г. Москва, ул. Примерная, д. 1",
            isPrimary: true,
            sortOrder: 0,
          },
          {
            documentType: "driver_license",
            series: "77 12",
            number: "345678",
            issueDate: new Date("2018-06-15"),
            issuedBy: "ГИБДД г. Москвы",
            isPrimary: false,
            sortOrder: 1,
          },
        ],
      },
    },
  });

  const driver2 = await prisma.driver.create({
    data: {
      companyId: carrier.id,
      lastName: "Новиков",
      firstName: "Игорь",
      middleName: "Петрович",
      fullName: "Новиков Игорь Петрович",
      phone: "+79001234573",
      birthDate: new Date("1990-11-08"),
      citizenship: "Россия",
      snils: "987-654-321 11",
      licenseNumber: "23 98 765432",
      currentLocation: "Новороссийск",
      phones: { create: [{ phone: "+79001234573", sortOrder: 0 }] },
      identityDocuments: {
        create: [
          {
            documentType: "driver_license",
            series: "23 98",
            number: "765432",
            issueDate: new Date("2020-02-10"),
            issuedBy: "ГИБДД Краснодарского края",
            isPrimary: true,
            sortOrder: 0,
          },
        ],
      },
    },
  });

  const driverUser = await prisma.user.create({
    data: {
      email: "driver@trans.ru",
      passwordHash,
      fullName: "Козлов Дмитрий",
      phone: "+79001234571",
      role: "driver_light",
      companyId: carrier.id,
    },
  });

  const trailer1 = await prisma.vehicle.create({
    data: {
      companyId: carrier.id,
      truckNumber: "В456ГД777",
      trailerNumber: "В456ГД777",
      vehicleKind: "trailer",
      displayName: "BK816678",
      manufactureYear: 2019,
      makeModel: "Wielton MP",
      bodyType: "semi_trailer",
      ownershipType: "rent",
      vehicleGroup: "Юг",
      fleetStatus: "active",
      vehicleType: "universal",
      containerTypesSupported: ["ft40"],
      availabilityStatus: "busy",
    },
  });

  const trailer2 = await prisma.vehicle.create({
    data: {
      companyId: carrier.id,
      truckNumber: "О012РС123",
      trailerNumber: "О012РС123",
      vehicleKind: "trailer",
      displayName: "MK795523",
      manufactureYear: 2020,
      makeModel: "Schmitz Cargobull",
      bodyType: "semi_trailer",
      ownershipType: "leasing",
      vehicleGroup: "Юг",
      fleetStatus: "active",
      vehicleType: "universal",
      containerTypesSupported: ["ft40", "reefer"],
      availabilityStatus: "busy",
    },
  });

  const vehicle1 = await prisma.vehicle.create({
    data: {
      companyId: carrier.id,
      truckNumber: "А123БВ777",
      vehicleKind: "truck",
      displayName: "Volvo FH",
      manufactureYear: 2021,
      makeModel: "Volvo FH 460",
      vin: "YV2RTY0A8MB123456",
      stsNumber: "77 УО 123456",
      garageNumber: "001",
      odometerKm: 766209.88,
      bodyType: "container_truck",
      ownershipType: "own",
      vehicleGroup: "Центр",
      fleetStatus: "active",
      assignedTrailerId: trailer1.id,
      vehicleType: "container_truck",
      containerTypesSupported: ["ft20", "ft40"],
      payloadTons: 30,
      currentCity: "Москва",
      availabilityStatus: "busy",
      driverId: driver1.id,
      gpsEnabled: true,
    },
  });

  const vehicle2 = await prisma.vehicle.create({
    data: {
      companyId: carrier.id,
      truckNumber: "К789МН123",
      vehicleKind: "truck",
      displayName: "MAN TGX",
      manufactureYear: 2020,
      makeModel: "MAN TGX 18.440",
      odometerKm: 555285.68,
      bodyType: "tractor",
      ownershipType: "leasing",
      vehicleGroup: "Юг",
      fleetStatus: "active",
      assignedTrailerId: trailer2.id,
      vehicleType: "container_truck",
      containerTypesSupported: ["ft40", "reefer"],
      payloadTons: 28,
      currentCity: "Новороссийск",
      availabilityStatus: "busy",
      driverId: driver2.id,
      gpsEnabled: true,
    },
  });

  const vehicle3 = await prisma.vehicle.create({
    data: {
      companyId: carrier.id,
      truckNumber: "Е111КК161",
      vehicleKind: "truck",
      displayName: "Mercedes Actros",
      manufactureYear: 2022,
      makeModel: "Mercedes-Benz Actros",
      bodyType: "cargo",
      ownershipType: "own",
      vehicleGroup: "Юг",
      fleetStatus: "active",
      vehicleType: "container_truck",
      containerTypesSupported: ["ft40", "reefer", "high_cube"],
      payloadTons: 30,
      currentCity: "Краснодар",
      availabilityStatus: "free",
      gpsEnabled: true,
    },
  });

  const createdOrders: Record<string, { id: string; pickupCity: string; dropoffCity: string; ratePrice: number }> = {};

  for (const template of ORDER_TEMPLATES) {
    const containerType = mapDetailedContainerToLegacy(template.containerDetailed) as ContainerType;
    const totalWeightEstimate = estimateTotalWeight(template.cargoWeight, template.containerDetailed);

    const order = await prisma.order.create({
      data: {
        orderNumber: template.orderNumber,
        shipperCompanyId: shippers[template.shipperKey].id,
        createdByUserId: template.shipperKey === "north" ? shipperUser.id : admin.id,
        cargoName: template.cargoName,
        cargoType: template.cargoType,
        containerType,
        containerCount: template.containerCount ?? 1,
        pickupType: template.pickupType,
        pickupAddress: template.pickupAddress,
        pickupCity: template.pickupCity,
        dropoffAddress: template.dropoffAddress,
        dropoffCity: template.dropoffCity,
        returnContainerRequired: template.returnContainerRequired ?? false,
        readyDate: new Date(template.readyDate),
        deliveryDate: template.deliveryDate ? new Date(template.deliveryDate) : null,
        ratePrice: template.ratePrice,
        paymentTerms: template.paymentTerms ?? "14 дней после доставки",
        specialRequirements: template.specialRequirements,
        status: template.status,
        orderDirection: template.orderDirection,
        portCode: template.portCode,
        containerTypeDetailed: template.containerDetailed,
        cargoWeight: template.cargoWeight,
        cargoWeightMin: template.cargoWeightMin,
        totalWeightEstimate,
        customsRegime: template.customsRegime,
        customsAddress: template.customsAddress,
        shippingLine: template.shippingLine,
        vatMode: template.vatMode,
        packaging: template.packaging,
        adrClasses: template.adrClasses ?? [],
        isDangerousCargo: template.isDangerousCargo ?? (template.adrClasses?.length ?? 0) > 0,
        pickupTimeWindowTo: template.readyDateTo ? new Date(template.readyDateTo) : null,
        distanceKm: estimateCityDistance(template.pickupCity, template.dropoffCity),
      },
    });

    createdOrders[template.orderNumber] = {
      id: order.id,
      pickupCity: template.pickupCity,
      dropoffCity: template.dropoffCity,
      ratePrice: template.ratePrice,
    };
  }

  const trip1 = await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00001"].id,
      carrierCompanyId: carrier.id,
      assignedVehicleId: vehicle1.id,
      assignedDriverId: driver1.id,
      dispatcherId: dispatcher.id,
      startCity: "Москва",
      endCity: "Санкт-Петербург",
      plannedDepartureAt: new Date("2026-05-25T08:00:00"),
      actualDepartureAt: new Date("2026-05-25T08:30:00"),
      loadedMiles: 710,
      revenue: 85000,
      status: "at_dropoff",
    },
  });

  await prisma.tripEvent.createMany({
    data: [
      { tripId: trip1.id, eventType: "accepted", createdByUserId: carrierUser.id, source: "carrier", eventTime: new Date("2026-05-24T14:00:00") },
      { tripId: trip1.id, eventType: "departed", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-25T08:30:00") },
      { tripId: trip1.id, eventType: "arrived_pickup", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-25T09:15:00") },
      { tripId: trip1.id, eventType: "loaded", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-25T10:30:00") },
      { tripId: trip1.id, eventType: "departed_pickup", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-25T11:00:00") },
      { tripId: trip1.id, eventType: "arrived_dropoff", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-25T20:00:00") },
    ],
  });

  await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00002"].id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Краснодар",
      loadedMiles: 150,
      revenue: 45000,
      status: "assigned",
    },
  });

  await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00006"].id,
      carrierCompanyId: carrier.id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Ростов-на-Дону",
      loadedMiles: 280,
      revenue: 95000,
      status: "assigned",
    },
  });

  await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00015"].id,
      carrierCompanyId: carrier.id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Волгоград",
      loadedMiles: 520,
      revenue: 72000,
      status: "accepted",
    },
  });

  const tripCoffee = await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00016"].id,
      carrierCompanyId: carrier.id,
      assignedVehicleId: vehicle2.id,
      assignedDriverId: driver2.id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Ростов-на-Дону",
      plannedDepartureAt: new Date("2026-05-27T06:00:00"),
      actualDepartureAt: new Date("2026-05-27T06:20:00"),
      loadedMiles: 280,
      revenue: 41000,
      status: "en_route",
    },
  });

  await prisma.tripEvent.createMany({
    data: [
      { tripId: tripCoffee.id, eventType: "accepted", createdByUserId: carrierUser.id, source: "carrier", eventTime: new Date("2026-05-26T16:00:00") },
      { tripId: tripCoffee.id, eventType: "departed", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-27T06:20:00") },
      { tripId: tripCoffee.id, eventType: "loaded", createdByUserId: driverUser.id, source: "driver", eventTime: new Date("2026-05-27T08:00:00") },
    ],
  });

  const completedTrip = await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00007"].id,
      carrierCompanyId: carrier.id,
      assignedVehicleId: vehicle1.id,
      assignedDriverId: driver1.id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Воронеж",
      loadedMiles: 680,
      emptyMilesAfter: 40,
      revenue: 78000,
      status: "unloaded",
    },
  });

  const docsTrip = await prisma.trip.create({
    data: {
      orderId: createdOrders["RI-2026-00008"].id,
      carrierCompanyId: carrier.id,
      assignedVehicleId: vehicle2.id,
      assignedDriverId: driver2.id,
      dispatcherId: dispatcher.id,
      startCity: "Новороссийск",
      endCity: "Москва",
      loadedMiles: 1350,
      revenue: 135000,
      status: "completed",
    },
  });

  await prisma.backhaulSuggestion.create({
    data: {
      baseTripId: completedTrip.id,
      candidateOrderId: createdOrders["RI-2026-00002"].id,
      suggestedPickupCity: "Воронеж",
      suggestedDropoffCity: "Краснодар",
      distanceFromLastDropoffKm: 45,
      waitingTimeHours: 6,
      estimatedExtraCost: 4500,
      estimatedRevenue: 45000,
      estimatedMargin: 32000,
      score: 78,
      recommendationReason: "Обратка из Воронежа: расстояние 45 км, высокая маржа",
      status: "suggested",
    },
  });

  await prisma.financeRecord.createMany({
    data: [
      {
        tripId: completedTrip.id,
        revenueAmount: 78000,
        driverPayment: 27300,
        fuelCostEstimate: 12240,
        tollCostEstimate: 1700,
        extraCosts: 1200,
        marginFact: 35560,
        paymentStatus: "unpaid",
      },
      {
        tripId: docsTrip.id,
        revenueAmount: 135000,
        driverPayment: 47250,
        fuelCostEstimate: 24300,
        tollCostEstimate: 3200,
        extraCosts: 2500,
        marginFact: 57750,
        paymentStatus: "partial",
      },
    ],
  });

  await prisma.invoice.createMany({
    data: [
      {
        invoiceNumber: "INV-2026-00001",
        companyId: shipperNorth.id,
        tripId: completedTrip.id,
        amount: 78000,
        paidAmount: 0,
        dueDate: new Date("2026-06-15"),
        edoDeadline: new Date("2026-06-10"),
        updNumber: "УПД-000127",
        description: "Оплата рейса RI-2026-00007",
        status: "issued",
      },
      {
        invoiceNumber: "INV-2026-00002",
        companyId: shipperNorth.id,
        tripId: docsTrip.id,
        amount: 135000,
        paidAmount: 67500,
        dueDate: new Date("2026-06-01"),
        edoDeadline: new Date("2026-05-28"),
        updNumber: "УПД-000089",
        description: "Оплата рейса RI-2026-00008",
        status: "issued",
      },
      {
        invoiceNumber: "INV-2026-00003",
        companyId: shipperNorth.id,
        amount: 62000,
        paidAmount: 62000,
        dueDate: new Date("2026-05-01"),
        edoDeadline: new Date("2026-04-28"),
        updNumber: "УПД-000045",
        description: "Аванс по заявке RI-2026-00003",
        status: "paid",
        paidAt: new Date("2026-04-30"),
      },
      {
        invoiceNumber: "INV-2026-00004",
        companyId: shipperSouth.id,
        amount: 32000,
        paidAmount: 32000,
        dueDate: new Date("2026-05-05"),
        edoDeadline: new Date("2026-05-01"),
        updNumber: "УПД-000201",
        description: "Оплата рейса RI-2026-00009",
        status: "paid",
        paidAt: new Date("2026-05-04"),
      },
      {
        invoiceNumber: "INV-2026-00005",
        companyId: shipperSouth.id,
        amount: 98000,
        paidAmount: 0,
        dueDate: new Date("2026-06-20"),
        edoDeadline: new Date("2026-06-15"),
        updNumber: "УПД-000215",
        description: "Предоплата RI-2026-00011",
        status: "issued",
      },
    ],
  });

  await prisma.document.createMany({
    data: [
      {
        entityType: "order",
        entityId: createdOrders["RI-2026-00008"].id,
        documentType: "transport_note",
        fileName: "ТТН-RI-2026-00008.pdf",
        filePath: "/uploads/demo/ttn-00008.pdf",
        fileSize: 245000,
        mimeType: "application/pdf",
        uploadedByUserId: carrierUser.id,
        verificationStatus: "approved",
        tripId: docsTrip.id,
      },
      {
        entityType: "order",
        entityId: createdOrders["RI-2026-00008"].id,
        documentType: "pod",
        fileName: "POD-RI-2026-00008.pdf",
        filePath: "/uploads/demo/pod-00008.pdf",
        fileSize: 180000,
        mimeType: "application/pdf",
        uploadedByUserId: driverUser.id,
        verificationStatus: "under_review",
        tripId: docsTrip.id,
      },
    ],
  });

  await prisma.order.update({
    where: { id: createdOrders["RI-2026-00001"].id },
    data: { containerNumbers: ["MSKU 2345671"] },
  });
  await prisma.order.update({
    where: { id: createdOrders["RI-2026-00016"].id },
    data: { containerNumbers: ["FCIU 8891203"] },
  });
  await prisma.order.update({
    where: { id: createdOrders["RI-2026-00007"].id },
    data: { containerNumbers: ["TCLU 4510028"] },
  });
  await prisma.order.update({
    where: { id: createdOrders["RI-2026-00008"].id },
    data: { containerNumbers: ["FCIU 2345678"] },
  });

  await prisma.tripMoneySettings.create({
    data: {
      id: "default",
      reserveStatuses: ["pending_review", "needs_data", "to_pay"],
      eligibleTripStatuses: [
        "accepted",
        "en_route",
        "at_pickup",
        "loaded",
        "at_dropoff",
        "unloaded",
        "returned",
        "awaiting_documents",
        "completed",
      ],
      allowOverLimitApproval: false,
      payerLegalName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
      payerInn: "2315210750",
    },
  });

  await prisma.tripMoneyLimit.createMany({
    data: [
      { tripId: trip1.id, companyId: carrier.id, approvedAmount: 60000, createdByUserId: admin.id },
      { tripId: tripCoffee.id, companyId: carrier.id, approvedAmount: 28000, createdByUserId: admin.id },
      { tripId: completedTrip.id, companyId: carrier.id, approvedAmount: 50000, createdByUserId: admin.id },
      { tripId: docsTrip.id, companyId: carrier.id, approvedAmount: 90000, createdByUserId: admin.id },
    ],
  });

  await prisma.financeRecord.create({
    data: {
      tripId: trip1.id,
      revenueAmount: 85000,
      driverPayment: 29750,
      fuelCostEstimate: 12780,
      paymentStatus: "unpaid",
    },
  });
  await prisma.financeRecord.create({
    data: {
      tripId: tripCoffee.id,
      revenueAmount: 41000,
      paymentStatus: "unpaid",
    },
  });

  const frTrip1 = await prisma.financeRecord.findUniqueOrThrow({ where: { tripId: trip1.id } });
  const frCompleted = await prisma.financeRecord.findUniqueOrThrow({ where: { tripId: completedTrip.id } });
  const frDocs = await prisma.financeRecord.findUniqueOrThrow({ where: { tripId: docsTrip.id } });

  const reqGsm = await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0001",
      tripId: trip1.id,
      companyId: carrier.id,
      vehicleId: vehicle1.id,
      category: "gsm",
      amount: 12500,
      supplierName: "ПАО «ЛУКОЙЛ»",
      supplierInn: "7706060166",
      paymentPurpose: "Оплата топлива по маршруту Москва — Санкт-Петербург",
      basisFileName: "Счёт №54321-ГСМ.pdf",
      basisUrl: null,
      status: "paid",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-25T11:20:00"),
      reviewedByUserId: admin.id,
      reviewedAt: new Date("2026-05-25T12:10:00"),
    },
  });
  const reqPlaton = await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0002",
      tripId: trip1.id,
      companyId: carrier.id,
      vehicleId: vehicle1.id,
      category: "platon",
      amount: 4540,
      supplierName: "РТИТС — Платон",
      supplierInn: "7709860800",
      paymentPurpose: "Проезд по М-4 «Дон», участок по маршруту рейса",
      basisFileName: "Счёт Платон-М4.pdf",
      status: "paid",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-25T13:00:00"),
      reviewedByUserId: admin.id,
      reviewedAt: new Date("2026-05-25T13:40:00"),
    },
  });
  await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0003",
      tripId: trip1.id,
      companyId: carrier.id,
      vehicleId: vehicle1.id,
      category: "repair",
      amount: 15000,
      supplierName: "ООО «Автосервис Юг»",
      supplierInn: "2315012345",
      paymentPurpose: "Замена тормозных колодок тягача",
      relatedWorks: "Колодки передней оси, работа 2 н/ч",
      basisFileName: "Счёт №8821-ремонт.pdf",
      status: "pending_review",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-26T09:15:00"),
    },
  });
  const reqAvtodor = await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0004",
      tripId: docsTrip.id,
      companyId: carrier.id,
      vehicleId: vehicle2.id,
      category: "avtodor",
      amount: 8200,
      supplierName: "ГК «Автодор»",
      paymentPurpose: "Проезд по платным участкам М-4",
      basisFileName: "Счёт Автодор.pdf",
      status: "paid",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-20T10:00:00"),
      reviewedByUserId: admin.id,
      reviewedAt: new Date("2026-05-20T11:00:00"),
    },
  });
  const reqParts = await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0005",
      tripId: completedTrip.id,
      companyId: carrier.id,
      vehicleId: vehicle1.id,
      category: "spare_parts",
      amount: 18600,
      supplierName: "ООО «ТракПартс»",
      paymentPurpose: "Фильтр масляный и комплект прокладок",
      relatedWorks: "Фильтр LF9009, прокладки ГБЦ",
      basisFileName: "УПД-7741.pdf",
      status: "paid",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-22T16:00:00"),
      reviewedByUserId: admin.id,
      reviewedAt: new Date("2026-05-22T17:30:00"),
    },
  });
  await prisma.tripMoneyRequest.create({
    data: {
      number: "TM-2026-0006",
      tripId: tripCoffee.id,
      companyId: carrier.id,
      vehicleId: vehicle2.id,
      category: "gsm",
      amount: 9800,
      supplierName: "АО «Газпромнефть»",
      paymentPurpose: "Заправка на АЗС по маршруту Новороссийск — Ростов-на-Дону",
      status: "to_pay",
      createdByUserId: carrierUser.id,
      submittedAt: new Date("2026-05-27T07:40:00"),
      reviewedByUserId: dispatcher.id,
      reviewedAt: new Date("2026-05-27T08:10:00"),
    },
  });

  async function seedOffsetPayment(financeRecordId: string, tripId: string, amount: number, comment: string) {
    return prisma.payment.create({
      data: {
        financeRecordId,
        tripId,
        amountKopecks: Math.round(amount * 100),
        method: "trip_money_expense",
        paidAt: new Date("2026-05-25T14:00:00"),
        createdByUserId: admin.id,
        payerName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
        comment,
      },
    });
  }

  const payGsm = await seedOffsetPayment(frTrip1.id, trip1.id, 12500, "Оплата расхода поставщику ПАО «ЛУКОЙЛ» (зачёт по рейсу)");
  const payPlaton = await seedOffsetPayment(frTrip1.id, trip1.id, 4540, "Оплата расхода поставщику РТИТС — Платон (зачёт по рейсу)");
  const payAvtodor = await seedOffsetPayment(frDocs.id, docsTrip.id, 8200, "Оплата расхода ГК «Автодор» (зачёт по рейсу)");
  const payParts = await seedOffsetPayment(frCompleted.id, completedTrip.id, 18600, "Оплата расхода ООО «ТракПартс» (зачёт по рейсу)");

  await prisma.tripMoneyPayment.createMany({
    data: [
      {
        requestId: reqGsm.id,
        tripId: trip1.id,
        vehicleId: vehicle1.id,
        companyId: carrier.id,
        amount: 12500,
        recipientName: "ПАО «ЛУКОЙЛ»",
        recipientInn: "7706060166",
        purpose: "Оплата топлива по маршруту Москва — Санкт-Петербург",
        status: "paid",
        paymentSource: "partner_gsm",
        paymentDocName: "Платёжка-TM-2026-0001.pdf",
        paymentDocNumber: "TM-2026-0001",
        payerLegalName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
        payerInn: "2315210750",
        confirmedByUserId: admin.id,
        settlementPaymentId: payGsm.id,
        paidAt: new Date("2026-05-25T14:05:00"),
      },
      {
        requestId: reqPlaton.id,
        tripId: trip1.id,
        vehicleId: vehicle1.id,
        companyId: carrier.id,
        amount: 4540,
        recipientName: "РТИТС — Платон",
        recipientInn: "7709860800",
        purpose: "Проезд по М-4 «Дон», участок по маршруту рейса",
        status: "paid",
        paymentSource: "partner_platon",
        paymentDocName: "Платёжка-TM-2026-0002.pdf",
        paymentDocNumber: "TM-2026-0002",
        payerLegalName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
        payerInn: "2315210750",
        confirmedByUserId: admin.id,
        settlementPaymentId: payPlaton.id,
        paidAt: new Date("2026-05-25T14:20:00"),
      },
      {
        requestId: reqAvtodor.id,
        tripId: docsTrip.id,
        vehicleId: vehicle2.id,
        companyId: carrier.id,
        amount: 8200,
        recipientName: "ГК «Автодор»",
        purpose: "Проезд по платным участкам М-4",
        status: "paid",
        paymentSource: "partner_avtodor",
        paymentDocName: "Платёжка-TM-2026-0004.pdf",
        paymentDocNumber: "TM-2026-0004",
        payerLegalName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
        payerInn: "2315210750",
        confirmedByUserId: admin.id,
        settlementPaymentId: payAvtodor.id,
        paidAt: new Date("2026-05-20T12:00:00"),
      },
      {
        requestId: reqParts.id,
        tripId: completedTrip.id,
        vehicleId: vehicle1.id,
        companyId: carrier.id,
        amount: 18600,
        recipientName: "ООО «ТракПартс»",
        purpose: "Фильтр масляный и комплект прокладок",
        status: "paid",
        paymentSource: "bank_transfer",
        paymentDocName: "Платёжка-TM-2026-0005.pdf",
        paymentDocNumber: "TM-2026-0005",
        payerLegalName: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
        payerInn: "2315210750",
        confirmedByUserId: admin.id,
        settlementPaymentId: payParts.id,
        paidAt: new Date("2026-05-22T18:00:00"),
      },
    ],
  });

  await prisma.tripMoneyAudit.createMany({
    data: [
      { tripId: trip1.id, actorId: admin.id, action: "limit_updated", payload: { approvedAmount: 60000 } },
      { tripId: trip1.id, requestId: reqGsm.id, actorId: carrierUser.id, action: "request_submitted" },
      { tripId: trip1.id, requestId: reqGsm.id, actorId: admin.id, action: "request_paid" },
    ],
  });

  await prisma.financeRecord.update({
    where: { tripId: trip1.id },
    data: { paymentStatus: "partial" },
  });
  await prisma.financeRecord.update({
    where: { tripId: completedTrip.id },
    data: { paymentStatus: "partial" },
  });
  await prisma.financeRecord.update({
    where: { tripId: docsTrip.id },
    data: { paymentStatus: "partial" },
  });

  await prisma.payment.createMany({
    data: [
      {
        financeRecordId: frDocs.id,
        tripId: docsTrip.id,
        amountKopecks: 18_000_000,
        method: "bank_transfer",
        paidAt: new Date("2026-08-21T14:35:00"),
        createdByUserId: admin.id,
        payerName: "ООО «Торговый Дом Север»",
        comment: "Перевозка Новороссийск — Москва",
      },
      {
        financeRecordId: frCompleted.id,
        tripId: completedTrip.id,
        amountKopecks: 32_000_000,
        method: "bank_transfer",
        paidAt: new Date("2026-08-19T16:10:00"),
        createdByUserId: admin.id,
        payerName: "ООО «АгроЛогистик Юг»",
        comment: "Перевозка Новороссийск — Воронеж",
      },
      {
        financeRecordId: frTrip1.id,
        tripId: trip1.id,
        amountKopecks: 8_500_000,
        method: "bank_transfer",
        paidAt: new Date("2026-08-18T11:20:00"),
        createdByUserId: admin.id,
        payerName: "ООО «Торговый Дом Север»",
        comment: "Перевозка Москва — Санкт-Петербург",
      },
      {
        financeRecordId: frDocs.id,
        tripId: docsTrip.id,
        amountKopecks: 25_000_000,
        method: "bank_transfer",
        paidAt: new Date("2026-08-12T09:40:00"),
        createdByUserId: admin.id,
        payerName: "ООО «Торговый Дом Север»",
        comment: "Доплата по рейсу RI-2026-00008",
      },
    ],
  });

  const workingCapitalApp = await prisma.financingApplication.create({
    data: {
      companyId: carrier.id,
      kind: "working_capital",
      status: "completed",
      amount: 1_200_000,
      termMonths: 12,
      contactName: "Петров Сергей",
      contactPhone: "+79001234570",
      payloadJson: { stage: "funds_disbursed", financingFormat: "credit_line" },
      adminComment: "Средства зачислены на номинальный счёт",
    },
  });

  const account = await getOrCreateNominalAccount(carrier.id);
  await prisma.bankAccount.update({
    where: { id: account.id },
    data: {
      workingCapitalLimit: 2_000_000,
      notifyEmail: "carrier@trans.ru",
    },
  });
  const firstAccountNumber = "40702810900000001234";
  const existingFirst =
    account.settlementAccounts.find((s) => s.accountNumber === firstAccountNumber) || account.settlementAccounts[0];
  if (existingFirst) {
    await prisma.bankSettlementAccount.update({
      where: { id: existingFirst.id },
      data: {
        label: "Основной расчётный счёт",
        companyName: "ООО «ТрансКонтейнер Плюс»",
        bankName: "АО «АЛЬФА-БАНК»",
        bik: "044525593",
        accountNumber: firstAccountNumber,
        correspondentAccount: "30101810200000000593",
        inn: "2310123456",
        isDefault: true,
      },
    });
  } else {
    await prisma.bankSettlementAccount.create({
      data: {
        bankAccountId: account.id,
        label: "Основной расчётный счёт",
        companyName: "ООО «ТрансКонтейнер Плюс»",
        bankName: "АО «АЛЬФА-БАНК»",
        bik: "044525593",
        accountNumber: firstAccountNumber,
        correspondentAccount: "30101810200000000593",
        inn: "2310123456",
        isDefault: true,
      },
    });
  }
  const secondAccountNumber = "40702810100000005678";
  const refreshed = await prisma.bankAccount.findUniqueOrThrow({
    where: { id: account.id },
    include: { settlementAccounts: true },
  });
  const hasSecond = refreshed.settlementAccounts.some((s) => s.accountNumber === secondAccountNumber);
  if (!hasSecond) {
    await prisma.bankSettlementAccount.create({
      data: {
        bankAccountId: account.id,
        label: "Резервный расчётный счёт",
        companyName: "ООО «ТрансКонтейнер Плюс»",
        bankName: "ПАО СБЕРБАНК",
        bik: "044525225",
        accountNumber: secondAccountNumber,
        correspondentAccount: "30101810400000000225",
        inn: "2310123456",
        isDefault: false,
      },
    });
  }

  const extraOps: Array<{
    type: "topup" | "commission" | "repair" | "repayment" | "withdrawal" | "offset";
    amount: number;
    at: string;
    counterparty: string;
    purpose: string;
    status?: "executed" | "processing" | "rejected";
    errorReason?: string;
    tripId?: string;
    tripNumber?: string;
    vehicleLabel?: string;
  }> = [
    {
      type: "topup",
      amount: 500_000,
      at: "2026-05-01T10:00:00",
      counterparty: "ООО «ТрансКонтейнер Плюс»",
      purpose: "Пополнение номинального счёта",
    },
    {
      type: "repayment",
      amount: 1_015_000,
      at: "2026-08-10T15:20:00",
      counterparty: "РУСИНВЕСТ",
      purpose: "Погашение оборотных средств",
    },
    {
      type: "repayment",
      amount: 40_000,
      at: "2026-08-20T12:15:00",
      counterparty: "РУСИНВЕСТ",
      purpose: "Частичное погашение финансирования",
    },
    {
      type: "repair",
      amount: 15_800,
      at: "2026-08-19T09:05:00",
      counterparty: "СТО «ТехСервис»",
      purpose: "Ремонт ходовой части",
      tripNumber: "RI-2026-00007",
      tripId: completedTrip.id,
      vehicleLabel: "Volvo FH · А123БВ777",
    },
    {
      type: "commission",
      amount: 2_400,
      at: "2026-08-21T08:10:00",
      counterparty: "РУСИНВЕСТ",
      purpose: "Комиссия за обслуживание номинального счёта",
    },
    {
      type: "withdrawal",
      amount: 150_000,
      at: "2026-08-21T17:46:00",
      counterparty: "ООО «ТрансКонтейнер Плюс»",
      purpose: "Вывод на расчётный счёт 40702810900000001234",
      status: "processing",
    },
    {
      type: "offset",
      amount: 12_500,
      at: "2026-08-18T14:10:00",
      counterparty: "ООО «СтройМастер»",
      purpose: "Зачёт оплаты ГСМ во взаиморасчётах по рейсу",
      tripNumber: "RI-2026-00007",
      tripId: completedTrip.id,
    },
    {
      type: "withdrawal",
      amount: 50_000,
      at: "2026-08-22T11:20:00",
      counterparty: "ООО «ТрансКонтейнер Плюс»",
      purpose: "Вывод на расчётный счёт",
      status: "rejected",
      errorReason: "Превышен дневной лимит вывода",
    },
  ];

  for (const [i, op] of extraOps.entries()) {
    await recordLedgerEvent({
      companyId: carrier.id,
      type: op.type,
      amount: op.amount,
      occurredAt: new Date(op.at),
      counterparty: op.counterparty,
      purpose: op.purpose,
      status: op.status ?? "executed",
      errorReason: op.errorReason,
      tripId: op.tripId,
      tripNumber: op.tripNumber,
      vehicleLabel: op.vehicleLabel,
      source: "seed",
      sourceId: `seed-${i + 1}`,
    });
  }

  await recordLedgerEvent({
    companyId: carrier.id,
    type: "working_capital",
    amount: 1_200_000,
    occurredAt: new Date("2026-05-02T12:00:00"),
    counterparty: "РУСИНВЕСТ",
    purpose: "Оборотные средства — предоставление финансирования",
    status: "executed",
    source: "financing",
    sourceId: workingCapitalApp.id,
    sourceUrl: "/carrier/financing/working-capital",
  });

  await syncNominalAccountFromModules(carrier.id);

  const { seedFleetProblemsModule } = await import("./seed-fleet-problems");
  await seedFleetProblemsModule(prisma, {
    companyId: carrier.id,
    carrierUserId: carrierUser.id,
    carrierUserName: carrierUser.fullName,
    vehicle1Id: vehicle1.id,
    vehicle2Id: vehicle2.id,
    vehicle3Id: vehicle3.id,
    trailer1Id: trailer1.id,
    trailer2Id: trailer2.id,
    driver1Id: driver1.id,
    driver2Id: driver2.id,
    trip1Id: trip1.id,
  });

  const { seedPlannedMaintenanceModule } = await import("./seed-planned-maintenance");
  await seedPlannedMaintenanceModule(prisma, {
    companyId: carrier.id,
    carrierUserId: carrierUser.id,
    carrierUserName: carrierUser.fullName,
    carrierUserEmail: carrierUser.email,
  });

  const { seedTiresModule } = await import("./seed-tires");
  await seedTiresModule(prisma, {
    companyId: carrier.id,
    companyName: carrier.companyName,
    carrierUserId: carrierUser.id,
    carrierUserName: carrierUser.fullName,
  });

  const { seedDriverInspectionsModule } = await import("./seed-driver-inspections");
  await seedDriverInspectionsModule(prisma, {
    companyId: carrier.id,
    companyName: carrier.companyName,
    carrierUserId: carrierUser.id,
    carrierUserName: carrierUser.fullName,
  });

  const commissionTx = await prisma.bankTransaction.findFirst({
    where: { accountId: account.id, source: "seed", sourceId: "seed-5" },
  });
  if (commissionTx) {
    const { createNominalReceiptPdf } = await import("../src/lib/nominal-account-files");
    const file = await createNominalReceiptPdf({
      operationNumber: commissionTx.operationNumber,
      typeLabel: "Комиссия / услуги",
      amount: 2400,
      occurredAt: commissionTx.occurredAt,
      counterparty: "РУСИНВЕСТ",
      purpose: commissionTx.purpose,
      statusLabel: "Проведено",
      companyName: "ООО «ТрансКонтейнер Плюс»",
    });
    await prisma.bankTransaction.update({
      where: { id: commissionTx.id },
      data: { documentPath: file.filePath, documentName: file.fileName },
    });
  }

  console.log("Seed completed!");
  console.log(`Created ${ORDER_TEMPLATES.length} orders with extended fields.`);
  console.log("Demo accounts (password: demo123):");
  console.log("  admin@rusinvest.ru");
  console.log("  dispatcher@rusinvest.ru");
  console.log("  shipper@example.ru");
  console.log("  shipper2@example.ru");
  console.log("  carrier@trans.ru");
  console.log("  line@admiral.ru");
  console.log("  driver@trans.ru");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
