import { createHash } from "crypto";
import { NextRequest } from "next/server";
import type { CompanyType, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import type { SessionUser } from "@/lib/auth";

function hashKey(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

function extractApiKey(request: NextRequest) {
  const header = request.headers.get("authorization") || "";
  if (header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim();
  }
  return (request.headers.get("x-api-key") || "").trim();
}

export async function requireCompanyApiKey(
  request: NextRequest,
  scope: string
): Promise<{ session: SessionUser; keyId: string; scopes: string[] }> {
  const raw = extractApiKey(request);
  if (!raw || !raw.startsWith("ri_")) {
    throw new DomainError("Укажите API-ключ в заголовке Authorization: Bearer или X-Api-Key", 401, "API_KEY_REQUIRED");
  }

  const key = await prisma.companyApiKey.findFirst({
    where: { keyHash: hashKey(raw), revokedAt: null },
    include: {
      company: {
        select: {
          id: true,
          companyName: true,
          companyType: true,
          accessState: true,
          status: true,
          profileFillAllowed: true,
          users: {
            where: { status: "active" },
            orderBy: { createdAt: "asc" },
            take: 1,
            select: {
              id: true,
              email: true,
              fullName: true,
              phone: true,
              role: true,
              staffRole: true,
              canOverrideTripResources: true,
              canCreateOrders: true,
            },
          },
        },
      },
    },
  });

  if (!key) {
    throw new DomainError("API-ключ недействителен или отозван", 401, "API_KEY_INVALID");
  }
  if (!key.scopes.includes(scope)) {
    throw new DomainError("У ключа нет нужного разрешения", 403, "API_SCOPE");
  }

  const actor =
    (key.createdById
      ? await prisma.user.findFirst({
          where: { id: key.createdById, companyId: key.companyId, status: "active" },
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            role: true,
            staffRole: true,
            canOverrideTripResources: true,
            canCreateOrders: true,
          },
        })
      : null) || key.company.users[0];

  if (!actor) {
    throw new DomainError("У компании нет активного пользователя для записи заявки", 409, "NO_ACTOR");
  }

  await prisma.companyApiKey.update({
    where: { id: key.id },
    data: { lastUsedAt: new Date() },
  });

  const session: SessionUser = {
    id: actor.id,
    email: actor.email,
    fullName: actor.fullName,
    phone: actor.phone,
    role: actor.role as UserRole,
    staffRole: actor.staffRole,
    companyId: key.company.id,
    companyName: key.company.companyName,
    companyType: key.company.companyType as CompanyType,
    accessState: key.company.accessState,
    companyStatus: key.company.status,
    profileFillAllowed: key.company.profileFillAllowed,
    canOverrideTripResources: actor.canOverrideTripResources,
    canCreateOrders: actor.canCreateOrders !== false,
  };

  return { session, keyId: key.id, scopes: key.scopes };
}
