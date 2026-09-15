import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { isValidInn, lookupCompanyByInn, normalizeInn } from "@/lib/dadata";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const q = new URL(request.url).searchParams.get("q")?.trim();
    const customers = await prisma.carrierCustomer.findMany({
      where: {
        companyId: session.companyId,
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { inn: { contains: q } },
              ],
            }
          : {}),
      },
      include: { contacts: { orderBy: { fullName: "asc" } } },
      orderBy: { name: "asc" },
      take: 100,
    });
    return apiSuccess({ customers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();
    const inn = normalizeInn(String(body.inn || ""));
    if (!isValidInn(inn)) return apiError("Укажите корректный ИНН (10 или 12 цифр)");

    let name = String(body.name || "").trim();
    let address = body.address ? String(body.address).trim() : null;
    let city = body.city ? String(body.city).trim() : null;
    let kpp = body.kpp ? String(body.kpp).trim() : null;
    let ogrn = body.ogrn ? String(body.ogrn).trim() : null;

    if (!name) {
      const company = await lookupCompanyByInn(inn);
      if (company) {
        name = company.companyName || "";
        address = address || company.address || null;
        city = city || company.city || null;
        kpp = kpp || company.kpp || null;
        ogrn = ogrn || company.ogrn || null;
      }
    }

    if (!name) return apiError("Не удалось определить название по ИНН — укажите название вручную");

    const existing = await prisma.carrierCustomer.findUnique({
      where: { companyId_inn: { companyId: session.companyId, inn } },
      include: { contacts: true },
    });
    if (existing) return apiSuccess({ customer: existing });

    const customer = await prisma.carrierCustomer.create({
      data: {
        companyId: session.companyId,
        inn,
        name,
        address,
        city,
        kpp,
        ogrn,
        contacts: body.contact?.fullName
          ? {
              create: {
                fullName: String(body.contact.fullName).trim(),
                phone: body.contact.phone || null,
                email: body.contact.email || null,
                isPrimary: true,
              },
            }
          : undefined,
      },
      include: { contacts: true },
    });

    return apiSuccess({ customer }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
