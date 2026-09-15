import { NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import {
  buildServiceDescription,
  DOCUMENT_TITLES,
  parseDocumentPayload,
  type BankRequisites,
  type InvoiceDocumentPayload,
} from "@/lib/invoice-document";
import { formatContainerNumber } from "@/lib/service-description";
import { loadCompanyBankRequisites } from "@/lib/company-bank";
import { paymentFormVatRate, extractVatAmount } from "@/lib/carrier-own-order-options";

const MANAGER_ROLES = ["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[];

const INVOICE_INCLUDE = {
  trip: {
    include: {
      carrierCompany: { select: { id: true, companyName: true } },
      order: {
        select: {
          orderNumber: true,
          carrierInternalNumber: true,
          orderSource: true,
          paymentForm: true,
          containerNumbers: true,
          externalCustomerName: true,
          externalCustomerInn: true,
          pickupCity: true,
          dropoffCity: true,
          portCode: true,
          customsRegime: true,
          customsAddress: true,
          orderDirection: true,
          carrierCustomer: { select: { name: true, inn: true, kpp: true, address: true } },
          shipperCompany: { select: { companyName: true, inn: true, kpp: true, address: true } },
        },
      },
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: {
        select: {
          makeModel: true,
          truckNumber: true,
          displayName: true,
          assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
        },
      },
    },
  },
} satisfies Prisma.InvoiceInclude;

type InvoiceWithTrip = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_INCLUDE }>;

function text(value: unknown) {
  const clean = String(value ?? "").trim();
  return clean || null;
}

function num(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

function cleanPayload(payload: InvoiceDocumentPayload): InvoiceDocumentPayload {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  ) as InvoiceDocumentPayload;
}

async function loadBankRequisites(companyId: string): Promise<BankRequisites | null> {
  return loadCompanyBankRequisites(companyId);
}

async function assertAccess(invoice: InvoiceWithTrip, role: string, companyId: string) {
  if (role === "admin" || role === "dispatcher") return;
  if (invoice.companyId === companyId) return;
  if (invoice.trip?.carrierCompanyId === companyId) return;
  throw new Error("FORBIDDEN");
}

/** Значения для окна «Создание документа» в режиме редактирования. */
function buildForm(invoice: InvoiceWithTrip, bank: BankRequisites | null) {
  const payload = parseDocumentPayload(invoice.payload) || {};
  const order = invoice.trip?.order;
  const vehicle = invoice.trip?.assignedVehicle;
  const trailer = vehicle?.assignedTrailer?.trailerNumber || vehicle?.assignedTrailer?.truckNumber;
  const containerNumber =
    payload.containerNumber ||
    formatContainerNumber(invoice.containerNumber) ||
    formatContainerNumber(order?.containerNumbers);
  const service = order
    ? buildServiceDescription({
        pickupCity: order.pickupCity,
        dropoffCity: order.dropoffCity,
        portCode: order.portCode,
        customsRegime: order.customsRegime,
        customsAddress: order.customsAddress,
        orderDirection: order.orderDirection,
        driverName: invoice.trip?.assignedDriver?.fullName,
        truckMakeModel: vehicle?.makeModel || vehicle?.displayName,
        truckNumber: vehicle?.truckNumber,
        trailerNumber: trailer,
        containerNumber,
      })
    : null;
  const amount = decimalToNumber(invoice.amount);
  const liveVatRate = paymentFormVatRate(order?.paymentForm);
  const vatRate = payload.vatRate === undefined ? liveVatRate : payload.vatRate;
  const customer = order?.orderSource === "carrier_own" ? order?.carrierCustomer : order?.shipperCompany;
  const customerName =
    payload.customerName ||
    invoice.counterpartyName ||
    (customer && "name" in customer ? customer.name : customer?.companyName) ||
    order?.externalCustomerName ||
    "";
  const basis = order?.carrierInternalNumber || order?.orderNumber;

  return {
    documentKind: invoice.documentKind,
    title: payload.title || invoice.customTitle || DOCUMENT_TITLES[invoice.documentKind] || DOCUMENT_TITLES.invoice,
    documentNumber:
      payload.documentNumber ||
      (invoice.documentKind === "upd" ? invoice.updNumber || invoice.invoiceNumber : invoice.invoiceNumber),
    documentDate: String(payload.documentDate || invoice.createdAt.toISOString()).slice(0, 10),
    dueDate: String(payload.dueDate || invoice.dueDate.toISOString()).slice(0, 10),
    customerName,
    customerInn: payload.customerInn || customer?.inn || order?.externalCustomerInn || "",
    customerKpp: payload.customerKpp || customer?.kpp || "",
    customerAddress: payload.customerAddress || (customer && "address" in customer ? customer.address : "") || "",
    contractBasis: payload.contractBasis || (basis ? `Договор-заявка № ${basis}` : ""),
    serviceName: payload.serviceName || invoice.description || service?.text || "Транспортные услуги",
    route: payload.route || service?.route || "",
    vehicle:
      payload.vehicle ||
      [vehicle?.makeModel || vehicle?.displayName, vehicle?.truckNumber, trailer ? `п/п ${trailer}` : ""]
        .filter(Boolean)
        .join(", "),
    driver: payload.driver || invoice.trip?.assignedDriver?.fullName || "",
    containerNumber: containerNumber || "",
    quantity: payload.quantity ?? 1,
    unit: payload.unit || "усл.",
    price: payload.price ?? amount,
    amount: payload.amount ?? amount,
    vatRate,
    vatAmount: payload.vatAmount ?? extractVatAmount(amount, vatRate ?? null),
    total: payload.total ?? amount,
    comment: payload.comment || invoice.comment || "",
    bank: payload.bank || bank || { bankName: "", bik: "", correspondentAccount: "", account: "" },
    paymentRecipient: payload.paymentRecipient || invoice.trip?.carrierCompany?.companyName || "",
    paymentPurpose:
      payload.paymentPurpose ||
      (basis ? `Оплата за транспортные услуги по заявке № ${basis}` : "Оплата за транспортные услуги"),
    servicePeriod: payload.servicePeriod || "",
    workContent: payload.workContent || "",
  };
}

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(MANAGER_ROLES);
    const { id } = await params;
    const invoice = await prisma.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!invoice) return apiError("Документ не найден", 404);
    await assertAccess(invoice, session.role, session.companyId);

    const bank = await loadBankRequisites(invoice.companyId);
    return apiSuccess({
      id: invoice.id,
      documentKind: invoice.documentKind,
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      markedForDeletion: invoice.markedForDeletion,
      pdfUrl: `/api/finance/invoices/${invoice.id}/pdf?inline=1`,
      form: buildForm(invoice, bank),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Правки 3: «Редактировать» открывает то же окно «Создание документа» и
 * сохраняет снимок полей — печатная форма строится из него.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(MANAGER_ROLES);
    const { id } = await params;
    const invoice = await prisma.invoice.findUnique({ where: { id }, include: INVOICE_INCLUDE });
    if (!invoice) return apiError("Документ не найден", 404);
    await assertAccess(invoice, session.role, session.companyId);
    if (invoice.status === "cancelled") return apiError("Аннулированный документ изменить нельзя", 409);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

    const nextNumber = text(body.invoiceNumber) || invoice.invoiceNumber;
    if (nextNumber !== invoice.invoiceNumber) {
      const clash = await prisma.invoice.findFirst({
        where: { invoiceNumber: nextNumber, NOT: { id: invoice.id } },
      });
      if (clash) return apiError("Документ с таким номером уже есть", 409);
    }

    const bankFields = ["bankName", "bik", "correspondentAccount", "account"] as const;
    const bankSource = (body.bank && typeof body.bank === "object" ? body.bank : body) as Record<string, unknown>;
    const bank = bankFields.some((f) => text(bankSource[f]))
      ? {
          bankName: text(bankSource.bankName),
          bik: text(bankSource.bik),
          correspondentAccount: text(bankSource.correspondentAccount),
          account: text(bankSource.account),
        }
      : undefined;

    const previous = parseDocumentPayload(invoice.payload) || {};
    const patch = cleanPayload({
      documentKind: invoice.documentKind,
      title: text(body.customTitle) || undefined,
      documentNumber: nextNumber,
      documentDate: text(body.date) || undefined,
      customerName: text(body.counterpartyName) || undefined,
      customerInn: text(body.customerInn) || undefined,
      customerKpp: text(body.customerKpp) || undefined,
      customerAddress: text(body.customerAddress) || undefined,
      contractBasis: text(body.contractBasis) || undefined,
      serviceName: text(body.serviceName) || undefined,
      route: text(body.route) || undefined,
      vehicle: text(body.vehicle) || undefined,
      driver: text(body.driver) || undefined,
      containerNumber: text(body.containerNumber) || undefined,
      quantity: num(body.quantity) ?? undefined,
      unit: text(body.unit) || undefined,
      price: num(body.price) ?? undefined,
      amount: num(body.amount) ?? undefined,
      vatRate: "vatRate" in body ? num(body.vatRate) : undefined,
      vatAmount: num(body.vatAmount) ?? undefined,
      total: num(body.total) ?? undefined,
      dueDate: text(body.dueDate) || undefined,
      comment: text(body.comment) || undefined,
      bank,
      paymentRecipient: text(body.paymentRecipient) || undefined,
      paymentPurpose: text(body.paymentPurpose) || undefined,
      servicePeriod: text(body.servicePeriod) || undefined,
      workContent: text(body.workContent) || undefined,
    });
    const payload = { ...previous, ...patch };

    const nextAmount = num(body.total) ?? num(body.amount) ?? decimalToNumber(invoice.amount);
    const nextDue = text(body.dueDate) ? new Date(String(body.dueDate)) : invoice.dueDate;

    const updated = await prisma.invoice.update({
      where: { id: invoice.id },
      data: {
        invoiceNumber: nextNumber,
        updNumber: invoice.documentKind === "upd" ? nextNumber : invoice.updNumber,
        customTitle: text(body.customTitle),
        counterpartyName: text(body.counterpartyName) ?? invoice.counterpartyName,
        containerNumber: text(body.containerNumber) ?? invoice.containerNumber,
        description: text(body.serviceName) ?? invoice.description,
        comment: text(body.comment),
        amount: nextAmount,
        dueDate: nextDue,
        edoDeadline: nextDue,
        payload: payload as Prisma.InputJsonValue,
      },
    });

    return apiSuccess({
      invoiceId: updated.id,
      invoiceNumber: updated.invoiceNumber,
      pdfUrl: `/api/finance/invoices/${updated.id}/pdf?inline=1`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
