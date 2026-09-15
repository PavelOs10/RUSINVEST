import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { isValidPhone } from "@/lib/formatters";
import { saveLeasingAppFile } from "@/lib/leasing-app-files";
import {
  createFromCatalogOffer,
  createLeasingApplication,
  listLeasingApplications,
} from "@/lib/leasing-app-service";
import { LEASING_CALC } from "@/lib/leasing";

const ROLES = ["carrier_owner", "admin"] as UserRole[];

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(ROLES);
    const adminAll = session.role === "admin" && new URL(request.url).searchParams.get("admin") === "1";
    const applications = await listLeasingApplications({
      companyId: adminAll ? null : session.companyId,
    });
    return apiSuccess({ applications });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner"] as UserRole[]);
    const contentType = request.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const brand = String(form.get("vehicleBrand") || "").trim();
      const model = String(form.get("vehicleModel") || "").trim();
      const title = String(form.get("vehicleTitle") || "").trim() || [brand, model].filter(Boolean).join(" ");
      const contactName = String(form.get("contactName") || "").trim();
      const contactPhone = String(form.get("contactPhone") || "").trim();
      const consentPersonal = form.get("consentPersonal") === "true" || form.get("consentPersonal") === "on";
      const draft = form.get("draft") === "true";
      if (!title) return apiError("Укажите марку и модель техники");
      if (!draft) {
        if (!consentPersonal) return apiError("Необходимо согласие на обработку персональных данных");
        if (!contactName) return apiError("Укажите контактное лицо");
        if (!contactPhone || !isValidPhone(contactPhone)) return apiError("Укажите корректный телефон");
      }
      const kp = form.get("dealerOffer");
      const dealerFile = kp instanceof File && kp.size > 0 ? await saveLeasingAppFile(kp) : null;
      const priceRaw = form.get("vehiclePrice");
      const advanceRaw = form.get("advancePct");
      const termRaw = form.get("termMonths");
      const qtyRaw = form.get("quantity");
      const desiredRaw = form.get("desiredPayment");
      const app = await createLeasingApplication({
        companyId: session.companyId,
        userId: session.id,
        userName: session.fullName,
        sourceKind: "own_vehicle",
        vehicleTitle: title,
        vehicleBrand: brand || null,
        vehicleModel: model || null,
        vehicleYear: form.get("vehicleYear") ? Number(form.get("vehicleYear")) : null,
        vehicleKind: String(form.get("vehicleKind") || "") || null,
        dealerName: String(form.get("dealerName") || "").trim() || null,
        dealerFile,
        quantity: qtyRaw ? Number(qtyRaw) : 1,
        city: String(form.get("city") || "").trim() || null,
        advancePct: advanceRaw ? Number(advanceRaw) : LEASING_CALC.defaultAdvancePct,
        termMonths: termRaw ? Number(termRaw) : LEASING_CALC.defaultTermMonths,
        desiredPayment: desiredRaw ? Number(desiredRaw) : null,
        vehiclePrice: priceRaw ? Number(priceRaw) : null,
        contactName: contactName || session.fullName,
        contactEmail: String(form.get("contactEmail") || "").trim() || session.email,
        contactPhone: contactPhone || session.phone,
        notes: String(form.get("notes") || "").trim() || null,
        consentPersonal,
        draft,
      });
      return apiSuccess({ application: app }, 201);
    }

    const body = await request.json();
    if (body.leasingOfferId) {
      if (body.consentPersonal !== true) {
        return apiError("Необходимо согласие на обработку персональных данных");
      }
      const contactName = String(body.contactName || "").trim();
      const contactPhone = String(body.contactPhone || "").trim();
      if (!contactName) return apiError("Укажите контактное лицо");
      if (!contactPhone || !isValidPhone(contactPhone)) return apiError("Укажите корректный телефон");
      const app = await createFromCatalogOffer({
        companyId: session.companyId,
        userId: session.id,
        userName: session.fullName,
        offerId: String(body.leasingOfferId),
        advancePct: Number(body.advancePct) || LEASING_CALC.defaultAdvancePct,
        termMonths: Number(body.termMonths) || LEASING_CALC.defaultTermMonths,
        desiredPayment: body.desiredPayment != null ? Number(body.desiredPayment) : body.indicativePayment != null ? Number(body.indicativePayment) : null,
        contactName,
        contactEmail: body.contactEmail?.trim() || session.email,
        contactPhone,
        consentPersonal: true,
        city: body.city?.trim() || null,
      });
      return apiSuccess({ application: app }, 201);
    }

    return apiError("Укажите технику из каталога или оформите заявку на свою технику");
  } catch (error) {
    return handleApiError(error);
  }
}
