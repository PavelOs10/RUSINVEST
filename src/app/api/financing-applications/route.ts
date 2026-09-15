import { NextRequest, NextResponse } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import { FINANCING_KINDS, labelFrom } from "@/lib/fleet-module-options";
import { isValidPhone } from "@/lib/formatters";
import {
  BUSINESS_FINANCING_ALL_KIND_IDS,
  BUSINESS_FINANCING_DUPLICATE_WINDOW_MINUTES,
  DEFAULT_BUSINESS_FINANCING_FORMAT,
  calculateBusinessFinancing,
  formatBusinessApplicationNumber,
  getBusinessProduct,
  isBusinessFinancingFormat,
  readBusinessPayload,
  resolveBusinessPurpose,
  resolveFinancingFormat,
  quoteToPayload,
} from "@/lib/business-financing";

function serialize(a: {
  amount: Prisma.Decimal | null;
  pricePerUnit: Prisma.Decimal | null;
  downPayment: Prisma.Decimal | null;
  [k: string]: unknown;
}) {
  return {
    ...a,
    amount: a.amount != null ? decimalToNumber(a.amount) : null,
    pricePerUnit: a.pricePerUnit != null ? decimalToNumber(a.pricePerUnit) : null,
    downPayment: a.downPayment != null ? decimalToNumber(a.downPayment) : null,
  };
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const sp = new URL(request.url).searchParams;
    const kind = sp.get("kind");
    const kindsRaw = sp.get("kinds");
    const isAdmin = session.role === "admin" && sp.get("admin") === "1";
    const where: Prisma.FinancingApplicationWhereInput = isAdmin ? {} : { companyId: session.companyId };
    if (kindsRaw) {
      const kinds = kindsRaw.split(",").map((s) => s.trim()).filter(Boolean);
      if (kinds.length) where.kind = { in: kinds };
    } else if (kind) {
      where.kind = kind;
    }
    const applications = await prisma.financingApplication.findMany({
      where,
      include: { leasingOffer: true, company: { select: { companyName: true } } },
      orderBy: { createdAt: "desc" },
    });
    return apiSuccess({ applications: applications.map(serialize) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();
    const kind = String(body.kind || "");
    if (!FINANCING_KINDS.some((k) => k.value === kind)) return apiError("Укажите тип заявки");

    const amountRaw = body.amount;
    let amount: Prisma.Decimal | null =
      amountRaw === "" || amountRaw == null
        ? null
        : new Prisma.Decimal(typeof amountRaw === "string" ? parseFloat(amountRaw) : Number(amountRaw));
    let termMonths = body.termMonths != null ? Number(body.termMonths) : null;
    let payloadJson = body.payloadJson ?? null;
    const contactName = body.contactName?.trim() || null;
    const contactPhone = body.contactPhone?.trim() || null;

    // Цель финансирования перевозчиков: kind = цель, формат живёт в payloadJson
    const purpose = resolveBusinessPurpose(kind);
    let storedKind = kind;

    if (purpose) {
      const product = getBusinessProduct(purpose);
      if (!product) return apiError("Неизвестная цель финансирования");
      if (!product.applicationEnabled) {
        return apiError("Цель финансирования готовится к запуску");
      }
      if (body.consentPersonal !== true) {
        return apiError("Необходимо согласие на обработку персональных данных");
      }
      if (body.consentPartnerTransfer !== true) {
        return apiError("Необходимо согласие на передачу заявки финансовым партнёрам");
      }
      if (!contactName) return apiError("Укажите контактное лицо");
      if (!contactPhone || !isValidPhone(contactPhone)) {
        return apiError("Укажите корректный телефон");
      }
      const format = isBusinessFinancingFormat(body.financingFormat)
        ? body.financingFormat
        : DEFAULT_BUSINESS_FINANCING_FORMAT;
      const amountNum = amount != null ? Number(amount.toString()) : Number(amountRaw);
      const calc = calculateBusinessFinancing({
        productId: purpose,
        amount: amountNum,
        termMonths: termMonths ?? NaN,
        format,
      });
      if (!calc.ok) return apiError(calc.message);

      storedKind = purpose;
      const idempotencyKey =
        typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()
          ? body.idempotencyKey.trim()
          : null;

      const windowStart = new Date(
        Date.now() - BUSINESS_FINANCING_DUPLICATE_WINDOW_MINUTES * 60 * 1000
      );
      const recent = await prisma.financingApplication.findMany({
        where: {
          companyId: session.companyId,
          kind: { in: [...BUSINESS_FINANCING_ALL_KIND_IDS] },
          createdAt: { gte: windowStart },
        },
        include: { leasingOffer: true, company: { select: { companyName: true } } },
        orderBy: { createdAt: "desc" },
      });

      // Повторный POST с тем же ключом — возвращаем уже созданную заявку
      const sameKey = idempotencyKey
        ? recent.find((a) => readBusinessPayload(a.payloadJson)?.idempotencyKey === idempotencyKey)
        : undefined;
      if (sameKey) return apiSuccess({ application: serialize(sameKey) }, 200);

      const duplicate = recent.find((a) => {
        if (a.kind !== storedKind) return false;
        if (a.termMonths !== calc.quote.termMonths) return false;
        if (a.amount == null || decimalToNumber(a.amount) !== calc.quote.amount) return false;
        return resolveFinancingFormat(a.kind, readBusinessPayload(a.payloadJson)) === format;
      });
      if (duplicate && body.allowDuplicate !== true) {
        return NextResponse.json(
          {
            error: `Похожая заявка уже отправлена — ${
              readBusinessPayload(duplicate.payloadJson)?.applicationNumber ?? "без номера"
            }. Дождитесь ответа или измените параметры.`,
            code: "duplicate",
            duplicateId: duplicate.id,
          },
          { status: 409 }
        );
      }

      const seq = await prisma.financingApplication.count({
        where: { kind: { in: [...BUSINESS_FINANCING_ALL_KIND_IDS] } },
      });
      payloadJson = quoteToPayload(calc.quote, {
        applicationNumber: formatBusinessApplicationNumber(seq + 1),
        partners: Array.isArray(body.partners)
          ? (body.partners as { id?: unknown; name?: unknown }[])
              .filter((p) => typeof p?.id === "string" && typeof p?.name === "string")
              .map((p) => ({ id: String(p.id), name: String(p.name) }))
          : [],
        consentPartnerTransfer: true,
        idempotencyKey,
      });
      amount = new Prisma.Decimal(calc.quote.amount);
      termMonths = calc.quote.termMonths;
    }

    let vehicleBrand = body.vehicleBrand?.trim() || null;
    let vehicleModel = body.vehicleModel?.trim() || null;
    let leasingOfferId = typeof body.leasingOfferId === "string" && body.leasingOfferId ? body.leasingOfferId : null;
    let downPayment: Prisma.Decimal | null =
      body.downPayment != null && body.downPayment !== ""
        ? new Prisma.Decimal(Number(body.downPayment))
        : null;
    let city = body.city?.trim() || null;

    if (storedKind === "leasing") {
      if (body.consentPersonal !== true) {
        return apiError("Необходимо согласие на обработку персональных данных");
      }
      if (!contactName) return apiError("Укажите контактное лицо");
      if (!contactPhone || !isValidPhone(contactPhone)) {
        return apiError("Укажите корректный телефон");
      }
      if (leasingOfferId) {
        const offer = await prisma.leasingOffer.findUnique({ where: { id: leasingOfferId } });
        if (!offer) return apiError("Предложение не найдено", 404);
        vehicleBrand = vehicleBrand || offer.brand;
        vehicleModel = vehicleModel || offer.model;
        if (amount == null && offer.price != null) amount = offer.price;
        city = city || offer.region;
        const advancePct = body.advancePct != null ? Number(body.advancePct) : null;
        if (downPayment == null && advancePct != null && amount != null) {
          downPayment = new Prisma.Decimal(Math.round(Number(amount) * (advancePct / 100)));
        }
        payloadJson = {
          ...(payloadJson && typeof payloadJson === "object" ? (payloadJson as Record<string, unknown>) : {}),
          offerTitle: offer.title,
          sku: offer.sku,
          vehicleKind: offer.vehicleKind,
          advancePct,
          indicativePayment: body.indicativePayment ?? null,
          preliminary: true,
          multiPartner: offer.partnerOffersAvailable,
        };
      }
    }

    const app = await prisma.financingApplication.create({
      data: {
        companyId: session.companyId,
        kind: storedKind,
        contactName,
        contactEmail: body.contactEmail?.trim() || null,
        contactPhone,
        amount,
        termMonths,
        vehicleBrand,
        vehicleModel,
        city,
        downPayment,
        leasingOfferId,
        notes: body.notes?.trim() || null,
        payloadJson,
        status: "active",
      },
      include: { leasingOffer: true, company: { select: { companyName: true } } },
    });

    await prisma.notification.create({
      data: {
        role: "admin",
        type: "financing_application",
        title: `Новая заявка: ${labelFrom(FINANCING_KINDS, storedKind)}`,
        body: `От ${app.company?.companyName ?? "перевозчика"}${app.contactName ? ` (${app.contactName})` : ""}`,
        link: "/admin/financing-applications",
        isRead: false,
      },
    });

    return apiSuccess({ application: serialize(app) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
