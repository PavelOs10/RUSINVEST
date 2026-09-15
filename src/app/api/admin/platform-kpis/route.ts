import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    await requireSession(["admin"]);
    const [
      pendingRegistrations,
      unverifiedInvited,
      restrictedCompanies,
      emergencyBlocked,
      pendingCredit,
      pendingFinancing,
      pendingTripMoney,
      openSupport,
      prospects,
      totpEnabledUsers,
      activeSessions,
      exchangeErrors,
    ] = await Promise.all([
      prisma.company.count({ where: { status: "pending_approval", selfRegistered: true } }),
      prisma.company.count({ where: { status: "pending_approval", profileFillAllowed: true } }),
      prisma.company.count({ where: { accessState: "restricted_new_ops" } }),
      prisma.company.count({ where: { accessState: "emergency_blocked" } }),
      prisma.limitChangeRequest.count({ where: { status: "pending" } }),
      prisma.financingApplication.count({ where: { status: { in: ["active", "in_review", "needs_data"] } } }),
      prisma.tripMoneyRequest.count({ where: { status: { in: ["pending_review", "needs_data", "to_pay"] } } }),
      prisma.callbackRequest.count({ where: { status: { in: ["new", "in_progress"] } } }),
      prisma.prospectCustomer.count({ where: { funnelStage: { not: "archived" } } }),
      prisma.user.count({ where: { totpEnabled: true, role: { in: ["admin", "dispatcher"] } } }),
      prisma.userSession.count({ where: { revokedAt: null, expiresAt: { gt: new Date() } } }),
      prisma.integrationExchangeLog.count({
        where: { status: "error", createdAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      }),
    ]);

    const items = [
      { id: "registrations", label: "Регистрации на проверке", value: pendingRegistrations, href: "/admin/registrations" },
      { id: "profile_fill", label: "Профиль без операционного допуска", value: unverifiedInvited, href: "/admin/companies?status=pending_approval" },
      { id: "restricted", label: "Ограничены новые операции", value: restrictedCompanies, href: "/admin/companies" },
      { id: "emergency", label: "Экстренная блокировка", value: emergencyBlocked, href: "/admin/companies" },
      { id: "credit", label: "Запросы условий заказчиков", value: pendingCredit, href: "/admin/shipper-terms" },
      { id: "financing", label: "Финансирование перевозчиков", value: pendingFinancing, href: "/admin/financing-applications" },
      { id: "trip_money", label: "Деньги на рейс", value: pendingTripMoney, href: "/admin/trip-money" },
      { id: "support", label: "Открытая поддержка", value: openSupport, href: "/admin/support" },
      { id: "prospects", label: "Потенциальные заказчики", value: prospects, href: "/admin/prospects" },
      { id: "totp", label: "2FA у внутренних сотрудников", value: totpEnabledUsers, href: "/admin/users" },
      { id: "sessions", label: "Активные сессии", value: activeSessions, href: "/admin/audit" },
      { id: "exchange_errors", label: "Ошибки обмена за 7 дней", value: exchangeErrors, href: "/admin/integrations" },
    ];

    return apiSuccess({
      generatedAt: new Date().toISOString(),
      items,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
