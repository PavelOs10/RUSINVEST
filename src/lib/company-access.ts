import type { CompanyAccessState, Prisma } from "@prisma/client";
import type { SessionUser } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import { writePlatformActionLog } from "@/lib/nominal-account";

type Db = Prisma.TransactionClient | typeof prisma;

export const COMPANY_ACCESS_STATE_LABELS: Record<CompanyAccessState, string> = {
  operational: "Рабочая",
  restricted_new_ops: "Ограничена (новые операции закрыты)",
  emergency_blocked: "Экстренная блокировка",
};

export function isEmergencyBlocked(company: {
  accessState?: string | null;
  isBlacklisted?: boolean | null;
  status?: string | null;
}) {
  return (
    company.accessState === "emergency_blocked" ||
    company.isBlacklisted === true ||
    company.status === "archived" ||
    company.status === "rejected"
  );
}

export function loginBlockReason(company: {
  accessState?: string | null;
  isBlacklisted?: boolean | null;
  status?: string | null;
  profileFillAllowed?: boolean | null;
  blacklistReason?: string | null;
  accessReason?: string | null;
}): string | null {
  if (company.status === "pending_approval" && !company.profileFillAllowed) return "pending_approval";
  if (company.status === "rejected") return "rejected";
  if (company.status === "archived") return "company_blocked";
  if (company.accessState === "emergency_blocked" || company.isBlacklisted) return "company_blocked";
  return null;
}

export function assertCanStartNewOps(session: Pick<SessionUser, "accessState" | "companyStatus">) {
  if (session.companyStatus && session.companyStatus !== "active") {
    throw new DomainError(
      "Компания ещё не прошла проверку. Можно заполнять профиль, но новые заявки и назначения недоступны.",
      403,
      "COMPANY_UNVERIFIED"
    );
  }
  if (session.accessState === "emergency_blocked") {
    throw new DomainError("Компания заблокирована. Вход и операции недоступны.", 403, "COMPANY_BLOCKED");
  }
  if (session.accessState === "restricted_new_ops") {
    throw new DomainError(
      "Компания ограничена: создавать заявки и брать новые назначения нельзя. Текущие рейсы можно завершать.",
      403,
      "COMPANY_RESTRICTED"
    );
  }
}

export async function setCompanyAccessState(params: {
  companyId: string;
  accessState: CompanyAccessState;
  reason?: string | null;
  actorUserId: string;
  db?: Db;
}) {
  const db = params.db ?? prisma;
  const reason = params.reason ? String(params.reason).trim() : "";
  if (params.accessState !== "operational" && !reason) {
    throw new DomainError("Укажите причину ограничения или экстренной блокировки", 400, "ACCESS_REASON_REQUIRED");
  }

  const existing = await db.company.findUnique({ where: { id: params.companyId } });
  if (!existing) throw new DomainError("Компания не найдена", 404, "COMPANY_NOT_FOUND");

  const emergency = params.accessState === "emergency_blocked";
  const updated = await db.company.update({
    where: { id: params.companyId },
    data: {
      accessState: params.accessState,
      accessReason: params.accessState === "operational" ? null : reason,
      accessChangedAt: new Date(),
      accessChangedById: params.actorUserId,
      isBlacklisted: emergency,
      blacklistReason: emergency ? reason : null,
    },
  });

  await writePlatformActionLog(db, {
    companyId: params.companyId,
    userId: params.actorUserId,
    action: "company_access_state",
    entityType: "company",
    entityId: params.companyId,
    summary: `Состояние компании «${existing.companyName}»: ${existing.accessState} → ${params.accessState}`,
    payload: {
      from: existing.accessState,
      to: params.accessState,
      reason: params.accessState === "operational" ? null : reason,
    },
  });

  return updated;
}
