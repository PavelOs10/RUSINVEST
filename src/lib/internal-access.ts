import type { SessionUser } from "@/lib/auth";
import { DomainError } from "@/lib/domain-error";

/** Администратор платформы: участники, доступ, финрешения, продукты, интеграции, аудит. */
export function isPlatformAdmin(session: Pick<SessionUser, "role">) {
  return session.role === "admin";
}

/** Диспетчер: операции. Не владеет RBAC, сессиями, 2FA и блокировкой аккаунта. */
export function isPlatformDispatcher(session: Pick<SessionUser, "role">) {
  return session.role === "dispatcher";
}

export function assertPlatformAdmin(session: Pick<SessionUser, "role">) {
  if (!isPlatformAdmin(session)) {
    throw new DomainError("Это действие доступно только администратору платформы", 403, "ADMIN_ONLY");
  }
}

/** Сессии, 2FA, блокировка учётки — безопасностные права, не диспетчерские. */
export function assertCanManageSecurity(session: Pick<SessionUser, "role">) {
  assertPlatformAdmin(session);
}

export function assertCanViewAudit(session: Pick<SessionUser, "role">) {
  assertPlatformAdmin(session);
}

export function assertCanManageIntegrations(session: Pick<SessionUser, "role">) {
  assertPlatformAdmin(session);
}
