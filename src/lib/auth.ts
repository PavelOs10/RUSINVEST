import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { randomBytes } from "crypto";
import { cookies } from "next/headers";
import { CompanyStaffRole, CompanyType, UserRole } from "@prisma/client";
import prisma from "./prisma";
import { loginBlockReason } from "@/lib/company-access";
import { parsePermissionOverrides } from "@/lib/shipper-access";

const COOKIE_NAME = "rusinvest_session";
const PASSWORD_MAX_AGE_DAYS = 90;

function jwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret && process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET is required in production");
  }
  return secret || "dev-secret";
}

export interface SessionUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  staffRole?: CompanyStaffRole | null;
  companyId: string;
  companyName: string;
  companyType?: CompanyType;
  companyStatus?: string;
  profileFillAllowed?: boolean;
  accessState?: string;
  sessionId?: string;
  totpEnabled?: boolean;
  canOverrideTripResources?: boolean;
  canCreateOrders?: boolean;
  canManageFinance?: boolean;
  canViewFinance?: boolean;
  ownOrdersOnly?: boolean;
  permissionOverrides?: Record<string, boolean> | null;
  customRoleLabel?: string;
  department?: string;
  managerName?: string;
  managerPhone?: string;
}

export interface AuthResult extends SessionUser {
  needsPasswordChange: boolean;
}

/**
 * Принудительная смена пароля:
 * — только если админ выставил mustChangePassword, ИЛИ
 * — прошло ≥ 90 дней с последней смены.
 * null passwordChangedAt больше не триггерит каждый вход (иначе окно «вылезает постоянно»).
 */
export function isPasswordRotationDue(
  passwordChangedAt: Date | null,
  mustChangePassword: boolean
): boolean {
  if (mustChangePassword) return true;
  if (!passwordChangedAt) return false;
  const ageMs = Date.now() - passwordChangedAt.getTime();
  return ageMs > PASSWORD_MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
}

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export function signToken(payload: SessionUser) {
  return jwt.sign(payload, jwtSecret(), { expiresIn: "7d" });
}

export function verifyToken(token: string): SessionUser | null {
  try {
    return jwt.verify(token, jwtSecret()) as SessionUser;
  } catch {
    return null;
  }
}

type TotpChallenge = { purpose: "totp"; userId: string };

export function signTotpChallenge(userId: string) {
  return jwt.sign({ purpose: "totp", userId } satisfies TotpChallenge, jwtSecret(), { expiresIn: "5m" });
}

export function verifyTotpChallenge(token: string): string | null {
  try {
    const payload = jwt.verify(token, jwtSecret()) as TotpChallenge;
    if (payload.purpose !== "totp" || !payload.userId) return null;
    return payload.userId;
  } catch {
    return null;
  }
}

export async function issueSessionCookiePayload(
  user: SessionUser,
  meta: { userAgent?: string | null; ip?: string | null }
) {
  const { createUserSession } = await import("@/lib/user-sessions");
  const sessionRow = await createUserSession({
    userId: user.id,
    userAgent: meta.userAgent,
    ip: meta.ip,
  });
  await prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  return signToken({ ...user, sessionId: sessionRow.id });
}

function toSessionUser(user: {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  staffRole: CompanyStaffRole | null;
  companyId: string;
  totpEnabled?: boolean;
  canOverrideTripResources: boolean;
  canCreateOrders?: boolean;
  canManageFinance?: boolean;
  canViewFinance?: boolean;
  ownOrdersOnly?: boolean;
  permissionOverrides?: unknown;
  customRoleLabel?: string | null;
  department?: string | null;
  company: {
    companyName: string;
    companyType: CompanyType;
    status: string;
    accessState: string;
    profileFillAllowed?: boolean;
    manager: string | null;
    managerContact: string | null;
  };
}): SessionUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    phone: user.phone,
    role: user.role,
    staffRole: user.staffRole,
    companyId: user.companyId,
    companyName: user.company.companyName,
    companyType: user.company.companyType,
    companyStatus: user.company.status,
    profileFillAllowed: user.company.profileFillAllowed === true,
    accessState: user.company.accessState,
    totpEnabled: user.totpEnabled === true,
    canOverrideTripResources: user.role === "admin" || user.canOverrideTripResources,
    canCreateOrders: user.canCreateOrders !== false,
    canManageFinance:
      user.role === "admin"
        ? true
        : user.role === "dispatcher"
          ? user.canManageFinance === true
          : user.canManageFinance !== false,
    canViewFinance: user.role === "admin" || user.canViewFinance !== false,
    ownOrdersOnly: user.ownOrdersOnly === true,
    permissionOverrides: parsePermissionOverrides(user.permissionOverrides),
    customRoleLabel: user.customRoleLabel || undefined,
    department: user.department || undefined,
    managerName: user.company.manager || undefined,
    managerPhone: user.company.managerContact || undefined,
  };
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;

  if (payload.sessionId) {
    const { findActiveSession, touchSession } = await import("@/lib/user-sessions");
    const row = await findActiveSession(payload.sessionId, payload.id);
    if (!row) return null;
    void touchSession(row.id, row.lastSeenAt);
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.id },
    include: { company: true },
  });
  if (!user || user.status === "blocked") return null;
  if (user.status === "pending_approval" && !user.company.profileFillAllowed) return null;
  if (loginBlockReason(user.company)) return null;

  return { ...toSessionUser(user), sessionId: payload.sessionId };
}

export async function requireSession(allowedRoles?: UserRole[]) {
  const session = await getSession();
  if (!session) {
    throw new Error("UNAUTHORIZED");
  }
  if (allowedRoles && !allowedRoles.includes(session.role)) {
    throw new Error("FORBIDDEN");
  }
  return session;
}

export type AuthFailureReason =
  | "invalid"
  | "blocked"
  | "pending_approval"
  | "rejected"
  | "locked"
  | "company_blocked";

export type AuthOutcome =
  | { ok: true; user: AuthResult }
  | { ok: false; reason: AuthFailureReason; rejectionReason?: string | null; lockedUntil?: Date };

/** После скольких неудачных попыток пароля подряд блокируем вход (P0: анти-брутфорс). */
export const LOGIN_MAX_FAILED_ATTEMPTS = 5;
export const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

/** Формат «ЧЧ:MM» по московскому времени — используется в сообщении о блокировке. */
export function formatLockoutTime(date: Date): string {
  return date.toLocaleTimeString("ru-RU", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Moscow",
  });
}

/**
 * Самостоятельная регистрация (P1): компания и пользователь создаются со статусом
 * pending_approval и не могут войти в систему, пока администратор не проверит данные
 * и не одобрит доступ. authenticateUser различает причину отказа, чтобы показать
 * пользователю понятное сообщение вместо общего "неверный логин или пароль".
 *
 * P0: анти-брутфорс — после LOGIN_MAX_FAILED_ATTEMPTS неудачных попыток подряд
 * вход для этого email блокируется на LOGIN_LOCKOUT_MS. Счётчик хранится в БД
 * (User.failedLoginCount/loginLockedUntil), поэтому блокировка переживает перезапуск процесса.
 */
export async function authenticateUser(email: string, password: string): Promise<AuthOutcome> {
  const user = await prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    include: { company: true },
  });

  if (!user) return { ok: false, reason: "invalid" };

  if (user.loginLockedUntil && user.loginLockedUntil.getTime() > Date.now()) {
    return { ok: false, reason: "locked", lockedUntil: user.loginLockedUntil };
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    const failedLoginCount = user.failedLoginCount + 1;
    const lockingNow = failedLoginCount >= LOGIN_MAX_FAILED_ATTEMPTS;
    const lockedUntil = lockingNow ? new Date(Date.now() + LOGIN_LOCKOUT_MS) : null;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: lockingNow ? 0 : failedLoginCount,
        loginLockedUntil: lockedUntil,
      },
    });
    if (lockingNow && lockedUntil) {
      return { ok: false, reason: "locked", lockedUntil };
    }
    return { ok: false, reason: "invalid" };
  }

  if (user.status === "blocked") {
    return { ok: false, reason: "blocked" };
  }
  if (user.company.status === "rejected") {
    return { ok: false, reason: "rejected", rejectionReason: user.company.rejectionReason };
  }
  const pendingCompany = user.company.status === "pending_approval";
  const pendingUser = user.status === "pending_approval";
  if ((pendingCompany || pendingUser) && !user.company.profileFillAllowed) {
    return { ok: false, reason: "pending_approval" };
  }
  const companyBlock = loginBlockReason(user.company);
  if (companyBlock === "company_blocked") {
    return {
      ok: false,
      reason: "company_blocked",
      rejectionReason: user.company.accessReason || user.company.blacklistReason,
    };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, loginLockedUntil: null },
  });

  return {
    ok: true,
    user: {
      ...toSessionUser(user),
      needsPasswordChange: isPasswordRotationDue(
        user.passwordChangedAt,
        user.mustChangePassword
      ),
    },
  } satisfies AuthOutcome;
}

/** Генерирует 6-значный числовой код подтверждения email, отправляемый письмом. */
export function generateEmailVerificationCode() {
  const n = randomBytes(4).readUInt32BE(0) % 1_000_000;
  return String(n).padStart(6, "0");
}

export const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000;
export const EMAIL_VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;
export const EMAIL_VERIFICATION_MAX_ATTEMPTS = 5;

/**
 * Генерирует случайный одноразовый токен для ссылки восстановления пароля.
 * 32 байта из crypto.randomBytes → 64 hex-символа (достаточно против перебора).
 */
export function generatePasswordResetToken() {
  return randomBytes(32).toString("hex");
}

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
export const PASSWORD_RESET_RESEND_COOLDOWN_MS = 60 * 1000;
export const PASSWORD_MIN_LENGTH = 8;

export function isCookieSecure() {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (process.env.COOKIE_SECURE === "false") return false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "";
  if (appUrl.startsWith("https://")) return true;
  if (appUrl.startsWith("http://")) return false;
  return process.env.NODE_ENV === "production";
}

export function getSessionCookieOptions(maxAge = 60 * 60 * 24 * 7) {
  return {
    httpOnly: true,
    secure: isCookieSecure(),
    sameSite: "lax" as const,
    maxAge,
    path: "/",
  };
}

export { COOKIE_NAME };
