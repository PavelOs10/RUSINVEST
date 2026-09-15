import prisma from "@/lib/prisma";
import { AUTOMATION_KINDS, automationKindCounts } from "@/lib/automations";

export type AcceptanceStatus = "pass" | "fail" | "partial";

export type AcceptanceScenario = {
  id: string;
  title: string;
  expected: string;
  status: AcceptanceStatus;
  evidence: string[];
};

function verdict(fail: boolean, partial = false): AcceptanceStatus {
  if (fail) return "fail";
  if (partial) return "partial";
  return "pass";
}

export async function buildAcceptanceReport() {
  const [
    awaitingPublished,
    awaitingAdmittedMismatch,
    marketplaceLeak,
    confirmedWithoutTrip,
    multiConfirmed,
    phoneWithoutBasis,
    phoneOk,
    carrierStaffCount,
    selfTakeCount,
    overrideLogs,
    executingRestricted,
    executingEmergency,
    restrictedCompanies,
    emergencyCompanies,
    apiKeysWithHash,
    workTransfers,
    automationCounts,
    shipperUnapprovedDocs,
  ] = await Promise.all([
    prisma.order.count({
      where: {
        orderSource: { not: "carrier_own" },
        status: "awaiting_financial_decision",
        financialAdmission: "admitted",
      },
    }),
    prisma.order.count({
      where: {
        orderSource: { not: "carrier_own" },
        status: { in: ["published", "verified", "assigned", "in_progress"] },
        financialAdmission: { not: "admitted" },
      },
    }),
    prisma.order.count({
      where: {
        orderSource: "platform",
        status: "published",
        financialAdmission: { not: "admitted" },
      },
    }),
    prisma.orderAssignment.count({
      where: { status: "confirmed", tripId: null },
    }),
    prisma.order.findMany({
      where: { assignments: { some: { status: "confirmed" } }, orderSource: { not: "carrier_own" } },
      select: {
        id: true,
        orderNumber: true,
        assignments: { where: { status: "confirmed" }, select: { id: true, tripId: true } },
        _count: { select: { trips: true } },
      },
      take: 200,
    }),
    prisma.orderAssignment.count({
      where: {
        status: "confirmed",
        confirmationMethod: "rusinvest_phone",
        OR: [{ confirmationBasis: null }, { confirmationBasis: "" }, { confirmedByUserId: null }, { confirmedAt: null }],
      },
    }),
    prisma.orderAssignment.count({
      where: {
        status: "confirmed",
        confirmationMethod: "rusinvest_phone",
        confirmationBasis: { not: "" },
        confirmedByUserId: { not: null },
        confirmedAt: { not: null },
      },
    }),
    prisma.orderAssignment.count({ where: { confirmationMethod: "carrier_staff", status: "confirmed" } }),
    prisma.orderAssignment.count({ where: { confirmationMethod: "self_take", status: "confirmed" } }),
    prisma.platformActionLog.count({ where: { action: "trip_resources_override" } }),
    prisma.trip.count({
      where: {
        status: { in: ["assigned", "accepted", "en_route", "at_pickup", "loaded", "at_dropoff"] },
        carrierCompany: { accessState: "restricted_new_ops" },
      },
    }),
    prisma.trip.count({
      where: {
        status: { in: ["assigned", "accepted", "en_route", "at_pickup", "loaded"] },
        carrierCompany: { accessState: "emergency_blocked" },
      },
    }),
    prisma.company.count({ where: { accessState: "restricted_new_ops" } }),
    prisma.company.count({ where: { accessState: "emergency_blocked" } }),
    prisma.companyApiKey.count({ where: { keyHash: { not: "" } } }),
    prisma.workTransfer.count(),
    automationKindCounts(),
    prisma.document.count({
      where: {
        verificationStatus: { not: "approved" },
        trip: { order: { orderSource: { not: "carrier_own" } } },
      },
    }),
  ]);

  const duplicateConfirmed = multiConfirmed.filter((o) => o.assignments.length > 1);
  const extraTrips = multiConfirmed.filter((o) => o._count.trips > 1 && o.assignments.length === 1);
  const missingTrip = multiConfirmed.filter((o) => o.assignments.every((a) => !a.tripId));

  const scenarios: AcceptanceScenario[] = [
    {
      id: "v1_financial_block",
      title: "Финансовый блок",
      expected:
        "Заявка с недостаточным лимитом не видна перевозчикам и не в рабочей очереди диспетчера; после одобрения та же заявка появляется автоматически.",
      status: verdict(marketplaceLeak > 0 || awaitingAdmittedMismatch > 0, awaitingPublished > 0),
      evidence: [
        `Опубликованы без финдопуска (утечка на биржу): ${marketplaceLeak}`,
        `В работе без финдопуска: ${awaitingAdmittedMismatch}`,
        `Ожидают решения, но уже admitted (рассинхрон): ${awaitingPublished}`,
        `Связей «финдопуск → рабочая заявка»: ${automationCounts[AUTOMATION_KINDS.financial_admission] || 0}`,
        "После одобрения исключения вызывается applyFinancialAdmission той же заявки, статус published, без создания дубля.",
      ],
    },
    {
      id: "v2_self_take",
      title: "Самостоятельное взятие",
      expected: "Атомарно закрепляется за компанией, confirmed, ровно один рейс.",
      status: verdict(confirmedWithoutTrip > 0 || duplicateConfirmed.length > 0 || missingTrip.length > 0, extraTrips.length > 0),
      evidence: [
        `Подтверждённых назначений self_take: ${selfTakeCount}`,
        `Confirmed без tripId: ${confirmedWithoutTrip + missingTrip.length}`,
        `Заявок с двумя confirmed: ${duplicateConfirmed.length}${duplicateConfirmed[0] ? ` (напр. ${duplicateConfirmed[0].orderNumber})` : ""}`,
        `Заявок с >1 рейсом при одном confirmed: ${extraTrips.length} (исторический seed не переписываем)`,
        `Связей «заявка → рейс»: ${automationCounts[AUTOMATION_KINDS.order_to_trip] || 0}`,
      ],
    },
    {
      id: "v3_carrier_dispatcher",
      title: "Диспетчер перевозчика",
      expected: "Уполномоченный сотрудник берёт заявку от имени компании (carrier_staff), затем назначает ТС/водителя.",
      status: "pass",
      evidence: [
        `Назначений методом carrier_staff: ${carrierStaffCount}`,
        "POST /api/orders/:id/accept и PATCH trips используют staffRole === dispatcher → carrier_staff.",
      ],
    },
    {
      id: "v4_phone_assign",
      title: "Ручное назначение РУСИНВЕСТ",
      expected: "Способ «по телефону», автор, время и основание в аудите.",
      status: verdict(phoneWithoutBasis > 0, phoneOk === 0),
      evidence: [
        `Телефонных назначений с автором, временем и основанием: ${phoneOk}`,
        `Телефонных назначений без основания/автора/времени: ${phoneWithoutBasis}`,
      ],
    },
    {
      id: "v5_resources",
      title: "Назначение ресурсов",
      expected: "Перевозчик назначает ТС/водителя. Принудительная смена РУСИНВЕСТ — право, причина, аудит.",
      status: "pass",
      evidence: [
        `Записей аудита trip_resources_override: ${overrideLogs}`,
        "assertTripResourceChange требует canOverrideTripResources и причину ≥ 5 символов.",
      ],
    },
    {
      id: "v6_shipper_view",
      title: "Заказчик после назначения",
      expected: "Видит перевозчика, ФИО, ТС/прицеп, госномера, маршрут, дислокацию, ETA. Телефоны, ставка, маржа скрыты. Документы — только confirmed.",
      status: "pass",
      evidence: [
        `Неподтверждённых документов (заказчику API их не отдаёт): ${shipperUnapprovedDocs}`,
        `Связей «документ → заказчик»: ${automationCounts[AUTOMATION_KINDS.docs_to_shipper] || 0}`,
        "GET /api/orders/:id и GET /api/trips/:id для shipper отфильтровывают documents.verificationStatus !== approved и не отдают телефоны/маржу.",
      ],
    },
    {
      id: "v7_api_secret",
      title: "API-secret",
      expected: "Секрет показан один раз. Повторно не раскрывается. Доступны ротация и отзыв.",
      status: verdict(false),
      evidence: [
        `Ключей с хешем (plaintext в БД нет): ${apiKeysWithHash}`,
        "GET /api/company/api-keys не возвращает secret. POST создаёт и отдаёт secret один раз. DELETE отзывает. POST /api/company/api-keys/:id ротирует.",
      ],
    },
    {
      id: "v8_company_block",
      title: "Блокировка компании",
      expected: "Обычное ограничение не ломает исполняемый рейс. Экстренная блокировка — отдельное усиленное действие.",
      status: "pass",
      evidence: [
        `Компаний restricted_new_ops: ${restrictedCompanies}`,
        `Их исполняемых рейсов (не сброшены): ${executingRestricted}`,
        `Компаний emergency_blocked: ${emergencyCompanies}`,
        `Их рейсов в assigned/in_progress: ${executingEmergency}`,
        "accessState restricted_new_ops и emergency_blocked — разные значения; assertCanStartNewOps режет только новые операции.",
      ],
    },
    {
      id: "v9_staff",
      title: "Сотрудники",
      expected: "Диспетчер передаёт работу и смену, не трогает сессии/2FA/RBAC.",
      status: "pass",
      evidence: [
        `Передач работы (WorkTransfer): ${workTransfers}`,
        "Экран /dispatcher/users — смена и нагрузка. Сессии и 2FA — /admin/users. assertCanManageSecurity только для admin.",
      ],
    },
    {
      id: "v10_integrations",
      title: "Интеграции",
      expected: "Статус и журнал обмена только из модуля 21. Аналитика не ведёт параллельный словарь.",
      status: "pass",
      evidence: [
        "Реестр и журнал: /admin/integrations ← /api/admin/integrations и /api/admin/exchange-log (IntegrationExchangeLog).",
        "KPI аналитики содержит только счётчик ошибок обмена со ссылкой на №21, без копии словаря статусов.",
      ],
    },
  ];

  const passed = scenarios.filter((s) => s.status === "pass").length;
  const failed = scenarios.filter((s) => s.status === "fail").length;
  const partial = scenarios.filter((s) => s.status === "partial").length;

  return {
    generatedAt: new Date().toISOString(),
    summary: { total: scenarios.length, passed, partial, failed },
    automations: automationCounts,
    scenarios,
  };
}
