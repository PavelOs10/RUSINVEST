import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";

const ADMIN_STAFF = ["director", "administrator"] as const;

export function isExternalCompanyAdmin(user: {
  role: string;
  staffRole?: string | null;
}) {
  if (user.role === "admin" || user.role === "dispatcher") return false;
  return user.staffRole === "director" || user.staffRole === "administrator";
}

/** Последний директор/администратор внешней компании нельзя заблокировать или удалить. */
export async function assertNotLastExternalAdmin(params: {
  userId: string;
  companyId: string;
}) {
  const [user, company] = await Promise.all([
    prisma.user.findUnique({ where: { id: params.userId } }),
    prisma.company.findUnique({ where: { id: params.companyId } }),
  ]);
  if (!user || !company) return;
  if (company.companyType === "platform_operator") return;
  if (!isExternalCompanyAdmin(user)) return;
  if (user.status !== "active") return;

  const remaining = await prisma.user.count({
    where: {
      companyId: params.companyId,
      id: { not: params.userId },
      status: "active",
      staffRole: { in: [...ADMIN_STAFF] },
    },
  });
  if (remaining === 0) {
    throw new DomainError(
      "Нельзя заблокировать или удалить последнего администратора компании",
      409,
      "LAST_COMPANY_ADMIN"
    );
  }
}
