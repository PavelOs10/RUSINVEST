import { NextRequest } from "next/server";
import { createHash } from "crypto";
import { CompanyType } from "@prisma/client";
import prisma from "@/lib/prisma";
import { passwordPolicyError } from "@/lib/password-policy";
import { sendVerificationCodeEmail } from "@/lib/mailer";
import { apiSuccess, apiError, handleApiError } from "@/lib/api-helpers";
import { roleForCompanyType, SELF_REGISTRATION_COMPANY_TYPES } from "@/lib/user-management";
import { maskInn, isValidInn } from "@/lib/formatters";
import { generateEmailVerificationCode, hashPassword, EMAIL_VERIFICATION_TTL_MS } from "@/lib/auth";
import { writePlatformActionLog } from "@/lib/nominal-account";
import { CONSENT_VERSION, sanitizeRegistrationContext } from "@/lib/public-auth";

const COMPANY_TYPE_LABELS: Record<string, string> = {
  carrier: "Перевозчик",
  shipper: "Заказчик",
};

/**
 * Самостоятельная регистрация перевозчика или заказчика на главной странице входа.
 * Компания и первый пользователь создаются в статусе pending_approval — доступ к
 * сервису открывается только после проверки данных и одобрения администратором.
 * Подтверждение email выполняется 6-значным кодом, который отправляется реальным
 * письмом через Yandex SMTP (см. mailer.ts и verify-email/resend-verification).
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const context = sanitizeRegistrationContext(body.registrationContext);

    const companyType = String(body.companyType || "");
    if (!(SELF_REGISTRATION_COMPANY_TYPES as string[]).includes(companyType)) {
      return apiError("Выберите тип компании: перевозчик или заказчик", 400);
    }

    const companyName = String(body.companyName || "").trim();
    if (!companyName) return apiError("Укажите название компании", 400);

    const inn = body.inn ? maskInn(String(body.inn)) : "";
    if (inn && !isValidInn(inn)) {
      return apiError("ИНН должен содержать 10 или 12 цифр", 400);
    }

    const userFullName = String(body.userFullName || "").trim();
    const userEmail = String(body.userEmail || "").toLowerCase().trim();
    const userPassword = String(body.userPassword || "");
    const userPhone = String(body.userPhone || "").trim();

    if (!userFullName) return apiError("Укажите ФИО контактного лица", 400);
    if (!/^\S+@\S+\.\S+$/.test(userEmail)) return apiError("Укажите корректный email", 400);
    const passwordError = passwordPolicyError(userPassword);
    if (passwordError) return apiError(passwordError, 400);
    if (!userPhone) return apiError("Укажите номер телефона", 400);
    if (body.personalDataConsent !== true && body.personalDataConsent !== "true") {
      return apiError("Необходимо подтвердить согласие на обработку персональных данных", 400);
    }

    const consentVersion =
      typeof body.consentVersion === "string" && body.consentVersion.trim()
        ? body.consentVersion.trim().slice(0, 64)
        : CONSENT_VERSION;

    const existingCompany = inn ? await prisma.company.findFirst({ where: { inn } }) : null;
    if (existingCompany && existingCompany.status !== "active") {
      return apiError(
        "Компания с таким ИНН уже есть в системе и пока недоступна. Напишите в поддержку для повторной активации.",
        409
      );
    }
    if (existingCompany && existingCompany.companyType !== companyType && existingCompany.companyType !== "mixed") {
      return apiError("Тип существующей компании не соответствует выбранному типу аккаунта", 409);
    }

    const existingUser = await prisma.user.findUnique({ where: { email: userEmail } });
    if (existingUser) return apiError("Пользователь с таким email уже зарегистрирован", 409);

    const role = roleForCompanyType(companyType);
    if (!role) return apiError("Недопустимый тип компании", 400);

    const verificationCode = generateEmailVerificationCode();
    const now = new Date();
    const passwordHash = await hashPassword(userPassword);

    if (existingCompany) {
      const user = await prisma.$transaction(async (tx) => {
        const createdUser = await tx.user.create({
          data: {
            email: userEmail,
            passwordHash,
            fullName: userFullName,
            phone: userPhone,
            role,
            companyId: existingCompany.id,
            status: "pending_approval",
            passwordChangedAt: now,
            emailVerified: false,
            emailVerificationToken: verificationCode,
            emailVerificationSentAt: now,
            emailVerificationExpiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
            emailVerificationAttempts: 0,
          },
          select: { id: true, email: true },
        });
        const sessionFingerprint = createHash("sha256")
          .update(
            [
              request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "",
              request.headers.get("user-agent") || "",
              createdUser.id,
            ].join("|")
          )
          .digest("hex");
        await tx.companyJoinRequest.create({
          data: {
            companyId: existingCompany.id,
            userId: createdUser.id,
          },
        });
        await writePlatformActionLog(tx, {
          companyId: existingCompany.id,
          userId: createdUser.id,
          action: "company_join_requested",
          entityType: "user",
          entityId: createdUser.id,
          summary: "Пользователь запросил доступ к существующей компании",
          payload: {
            role: companyType,
            consentVersion,
            consentAt: now.toISOString(),
            sessionFingerprint,
            ...context,
          },
        });
        return createdUser;
      });

      try {
        await sendVerificationCodeEmail(userEmail, verificationCode, userFullName);
      } catch (error) {
        console.error("[register] не удалось отправить письмо с кодом подтверждения:", error);
      }
      await prisma.notification
        .create({
          data: {
            role: "admin",
            type: "company_join_requested",
            title: "Запрос доступа к существующей компании",
            body: `${userFullName} запросил доступ к «${existingCompany.companyName}»`,
            link: "/admin/registrations",
          },
        })
        .catch(() => undefined);

      return apiSuccess(
        {
          company: { id: existingCompany.id, companyName: existingCompany.companyName },
          user,
          joinedExistingCompany: true,
          status: "pending_approval",
        },
        202
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({
        data: {
          companyName,
          companyType: companyType as CompanyType,
          inn: inn || undefined,
          city: body.city ? String(body.city).trim() : undefined,
          address: body.address ? String(body.address).trim() : undefined,
          contactPerson: userFullName,
          phone: body.companyPhone ? String(body.companyPhone).trim() : userPhone,
          email: body.companyEmail ? String(body.companyEmail).toLowerCase().trim() : userEmail,
          vatMode: "vat_22",
          status: "pending_approval",
          selfRegistered: true,
        },
      });

      const user = await tx.user.create({
        data: {
          email: userEmail,
          passwordHash,
          fullName: userFullName,
          phone: userPhone,
          role,
          companyId: company.id,
          status: "pending_approval",
          // Пользователь сам придумал пароль при регистрации — принудительная
          // смена при первом входе (как для временных паролей от админа) не нужна.
          passwordChangedAt: new Date(),
          emailVerified: false,
          emailVerificationToken: verificationCode,
          emailVerificationSentAt: now,
          emailVerificationExpiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
          emailVerificationAttempts: 0,
        },
        select: { id: true, email: true },
      });

      const sessionFingerprint = createHash("sha256")
        .update(
          [
            request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "",
            request.headers.get("user-agent") || "",
            user.id,
          ].join("|")
        )
        .digest("hex");
      await writePlatformActionLog(tx, {
        companyId: company.id,
        userId: user.id,
        action: "registration_submitted",
        entityType: "company",
        entityId: company.id,
        summary: "Пользователь отправил заявку на регистрацию и согласие на обработку данных",
        payload: {
          role: companyType,
          consentVersion,
          consentAt: now.toISOString(),
          sessionFingerprint,
          ...context,
        },
      });

      return { company, user };
    });

    try {
      await sendVerificationCodeEmail(userEmail, verificationCode, userFullName);
    } catch (error) {
      // Письмо — не критично для успешной регистрации: пользователь сможет
      // запросить код повторно на экране подтверждения.
      console.error("[register] не удалось отправить письмо с кодом подтверждения:", error);
    }

    try {
      await prisma.notification.create({
        data: {
          role: "admin",
          type: "registration_submitted",
          title: "Новая заявка на регистрацию",
          body: `${COMPANY_TYPE_LABELS[companyType] || companyType}: «${companyName}» — требуется проверка данных`,
          link: "/admin/registrations",
        },
      });
    } catch {
      // Уведомление не критично для успешной регистрации.
    }

    return apiSuccess(
      {
        company: { id: result.company.id, companyName: result.company.companyName },
        user: { id: result.user.id, email: result.user.email },
        status: "pending_approval",
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
