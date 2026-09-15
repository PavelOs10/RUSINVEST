import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  applyDocumentPayload,
  buildInvoicePdf,
  buildServiceDescription,
  composeDocumentInput,
  DOCUMENT_TITLES,
  type BankRequisites,
  type DocumentParty,
  type InvoiceDocumentPayload,
} from "@/lib/invoice-document";
import { loadCompanyBankRequisites } from "@/lib/company-bank";
import { formatContainerNumber } from "@/lib/service-description";
import { decimalToNumber, formatDate } from "@/lib/utils";
import { nextOutgoingDocumentNumber } from "@/lib/services";
import { extractVatAmount, paymentFormHasVat, paymentFormVatRate } from "@/lib/carrier-own-order-options";

const COMPANY_SELECT = {
  id: true,
  companyName: true,
  inn: true,
  kpp: true,
  address: true,
  phone: true,
  email: true,
  contactPerson: true,
} as const;

const TRIP_INCLUDE = {
  order: {
    include: {
      routePoints: { select: { extras: true } },
      shipperCompany: { select: { companyName: true, inn: true, kpp: true, address: true, phone: true } },
      carrierCustomer: { select: { name: true, inn: true, kpp: true, address: true } },
    },
  },
  carrierCompany: { select: COMPANY_SELECT },
  assignedDriver: { select: { fullName: true } },
  assignedVehicle: {
    select: {
      makeModel: true,
      truckNumber: true,
      displayName: true,
      assignedTrailer: { select: { truckNumber: true, trailerNumber: true } },
    },
  },
  invoices: true,
} satisfies Prisma.TripInclude;

type DocumentTrip = Prisma.TripGetPayload<{ include: typeof TRIP_INCLUDE }>;

function text(value: unknown) {
  const clean = String(value ?? "").trim();
  return clean || null;
}

function num(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(String(value).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

/** Undefined-ключи не должны попадать в снимок: они означают «взять из рейса». */
function cleanPayload(payload: InvoiceDocumentPayload): InvoiceDocumentPayload {
  return Object.fromEntries(
    Object.entries(payload).filter(([, value]) => value !== undefined)
  ) as InvoiceDocumentPayload;
}

async function loadBankRequisites(companyId: string): Promise<BankRequisites | null> {
  return loadCompanyBankRequisites(companyId);
}

function tripContainerNumber(trip: DocumentTrip, override?: unknown) {
  return (
    formatContainerNumber(override ? String(override) : "") ||
    formatContainerNumber(trip.order.containerNumbers) ||
    formatContainerNumber(
      trip.order.routePoints.map((p) => p.extras).find((v) => String(v || "").trim()) || ""
    )
  );
}

function tripServiceDescription(trip: DocumentTrip, containerNumber: string) {
  try {
    const service = buildServiceDescription({
      pickupCity: trip.order.pickupCity,
      dropoffCity: trip.order.dropoffCity,
      portCode: trip.order.portCode,
      customsRegime: trip.order.customsRegime,
      customsAddress: trip.order.customsAddress,
      orderDirection: trip.order.orderDirection,
      driverName: trip.assignedDriver?.fullName,
      truckMakeModel: trip.assignedVehicle?.makeModel || trip.assignedVehicle?.displayName,
      truckNumber: trip.assignedVehicle?.truckNumber,
      trailerNumber:
        trip.assignedVehicle?.assignedTrailer?.trailerNumber ||
        trip.assignedVehicle?.assignedTrailer?.truckNumber,
      containerNumber,
    });
    return service;
  } catch {
    return { text: "Транспортные услуги", route: "", warnings: [] as string[] };
  }
}

function tripCustomer(trip: DocumentTrip): DocumentParty {
  const isOwn = trip.order.orderSource === "carrier_own";
  if (isOwn) {
    const customer = trip.order.carrierCustomer;
    return {
      name: customer?.name || trip.order.externalCustomerName || "—",
      inn: customer?.inn || trip.order.externalCustomerInn,
      kpp: customer?.kpp,
      address: customer?.address,
    };
  }
  const shipper = trip.order.shipperCompany;
  return {
    name: shipper?.companyName || trip.order.externalCustomerName || "—",
    inn: shipper?.inn || trip.order.externalCustomerInn,
    kpp: shipper?.kpp,
    address: shipper?.address,
    phone: shipper?.phone,
  };
}

function tripVehicleLabel(trip: DocumentTrip) {
  const vehicle = trip.assignedVehicle;
  if (!vehicle) return "";
  const trailer = vehicle.assignedTrailer?.trailerNumber || vehicle.assignedTrailer?.truckNumber;
  return [vehicle.makeModel || vehicle.displayName, vehicle.truckNumber, trailer ? `п/п ${trailer}` : ""]
    .filter(Boolean)
    .join(", ");
}

function tripServicePeriod(trip: DocumentTrip) {
  const from = trip.actualDepartureAt || trip.plannedDepartureAt;
  const to = trip.actualArrivalAt || trip.plannedArrivalAt;
  if (!from && !to) return "";
  if (from && to) return `${formatDate(from)} — ${formatDate(to)}`;
  return formatDate((from || to) as Date);
}

async function loadTrip(id: string) {
  return prisma.trip.findUnique({ where: { id }, include: TRIP_INCLUDE });
}

/**
 * Окно «Создание документа» открывается с заполненными, но редактируемыми
 * полями — все значения собираются здесь из рейса и заявки.
 */
async function buildPrefill(trip: DocumentTrip, kind: string, companyId: string) {
  const containerNumber = tripContainerNumber(trip);
  const service = tripServiceDescription(trip, containerNumber);
  const amount = decimalToNumber(trip.revenue ?? trip.order.ratePrice ?? 0);
  const vatRate = paymentFormVatRate(trip.order.paymentForm);
  const customer = tripCustomer(trip);
  const performer = trip.carrierCompany;
  const bank = await loadBankRequisites(companyId);
  const documentNumber = await nextOutgoingDocumentNumber(companyId, kind);
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 14);
  const basis = trip.order.carrierInternalNumber || trip.order.orderNumber;

  return {
    documentKind: kind,
    title: DOCUMENT_TITLES[kind] || DOCUMENT_TITLES.invoice,
    documentNumber,
    documentNumberAuto: documentNumber,
    documentDate: new Date().toISOString().slice(0, 10),
    dueDate: dueDate.toISOString().slice(0, 10),
    customerName: customer.name,
    customerInn: customer.inn || "",
    customerKpp: customer.kpp || "",
    customerAddress: customer.address || "",
    contractBasis: basis ? `Договор-заявка № ${basis}` : "",
    serviceName: service.text,
    route: service.route,
    vehicle: tripVehicleLabel(trip),
    driver: trip.assignedDriver?.fullName || "",
    containerNumber,
    quantity: 1,
    unit: "усл.",
    price: amount,
    amount,
    vatRate,
    vatAmount: extractVatAmount(amount, vatRate),
    total: amount,
    comment: "",
    bank: bank || { bankName: "", bik: "", correspondentAccount: "", account: "" },
    paymentRecipient: performer?.companyName || "",
    paymentPurpose: basis
      ? `Оплата за транспортные услуги по заявке № ${basis}`
      : "Оплата за транспортные услуги",
    servicePeriod: tripServicePeriod(trip),
    workContent: service.text,
    warnings: service.warnings,
  };
}

/** Тело запроса из окна «Создание документа» → снимок печатной формы. */
function payloadFromBody(body: Record<string, unknown>, kind: string): InvoiceDocumentPayload {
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

  return cleanPayload({
    documentKind: kind,
    title: text(body.customTitle) || undefined,
    documentNumber: text(body.invoiceNumber) || undefined,
    documentDate: text(body.date) || undefined,
    customerName: text(body.counterpartyName) || undefined,
    customerInn: text(body.customerInn) || undefined,
    customerKpp: text(body.customerKpp) || undefined,
    customerAddress: text(body.customerAddress) || undefined,
    contractBasis: text(body.contractBasis) || undefined,
    serviceName: text(body.serviceName) || text(body.description) || undefined,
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
}

async function buildPdfBytes(
  trip: DocumentTrip,
  kind: string,
  documentNumber: string,
  payload: InvoiceDocumentPayload,
  companyId: string
) {
  const containerNumber = tripContainerNumber(trip, payload.containerNumber);
  const service = tripServiceDescription(trip, containerNumber);
  const amount = decimalToNumber(trip.revenue ?? trip.order.ratePrice ?? 0);
  const vatRate = paymentFormVatRate(trip.order.paymentForm);
  const base = composeDocumentInput({
    documentKind: kind,
    customTitle: payload.title,
    documentNumber,
    documentDate: payload.documentDate || new Date(),
    performer: trip.carrierCompany || { companyName: "Исполнитель" },
    customer: tripCustomer(trip),
    serviceName: payload.serviceName || service.text,
    amount: payload.total ?? payload.amount ?? amount,
    vatRate: payload.vatRate === undefined ? vatRate : payload.vatRate,
    vatAmount: payload.vatAmount ?? extractVatAmount(payload.total ?? payload.amount ?? amount, payload.vatRate === undefined ? vatRate : payload.vatRate),
    orderNumber: trip.order.carrierInternalNumber || trip.order.orderNumber,
    dueDate: payload.dueDate,
    bank: payload.bank ?? (await loadBankRequisites(companyId)),
  });
  return buildInvoicePdf(applyDocumentPayload(base, payload));
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const kind = _request.nextUrl.searchParams.get("kind") || "invoice";

    const trip = await loadTrip(id);
    if (!trip) return apiError("Рейс не найден", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }
    const companyId = trip.carrierCompanyId;
    if (!companyId) return apiError("У рейса не указан перевозчик", 422);

    return apiSuccess(await buildPrefill(trip, kind, companyId));
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    const { id } = await params;

    const trip = await loadTrip(id);

    if (!trip) return apiError("Рейс не найден", 404);
    if (!trip.order) return apiError("У рейса нет связанной заявки", 422);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      throw new Error("FORBIDDEN");
    }

    const isOwn = trip.order.orderSource === "carrier_own";

    // Исполнитель документа — перевозчик (бренд в шапке и теле).
    // Платформа РУСИНВЕСТ — только в нижнем колонтитуле PDF.
    const companyId = trip.carrierCompanyId;
    if (!companyId) {
      return apiError("У рейса не указан перевозчик — невозможно выставить счёт", 422);
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const containerNumber = tripContainerNumber(trip, body.containerNumber);

    // buildServiceDescription only reads strings and is guarded, but keep a
    // fallback so a formatting issue never blocks invoice creation.
    const service = tripServiceDescription(trip, containerNumber);
    const description = text(body.serviceName) || service.text;
    const descriptionWarnings = service.warnings;

    const kit = Boolean(body.kit);
    const requestedKind = String(body.documentKind || "");
    const requestedKinds = Array.isArray(body.documentKinds)
      ? (body.documentKinds as unknown[]).map((k) => String(k)).filter(Boolean)
      : [];

    // Предпросмотр из окна «Создание документа»: PDF собирается на лету,
    // документ в базе не создаётся — он появится только по «Создать документ».
    if (body.preview) {
      const kind = requestedKind || requestedKinds[0] || "invoice";
      const payload = payloadFromBody(body, kind);
      const documentNumber =
        payload.documentNumber || (await nextOutgoingDocumentNumber(companyId, kind));
      const pdf = await buildPdfBytes(trip, kind, documentNumber, payload, companyId);
      return new NextResponse(new Uint8Array(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `inline; filename="preview-${kind}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const tripAmountRaw = trip.revenue ?? trip.order.ratePrice;
    const tripAmount = tripAmountRaw != null ? decimalToNumber(tripAmountRaw) : null;
    const customAmount = num(body.total) ?? num(body.amount) ?? tripAmount;
    if (customAmount == null || customAmount <= 0) {
      return apiError("Не задана сумма документа — невозможно сформировать счёт", 422);
    }

    if (kit || requestedKind || requestedKinds.length) {
      const form = String(body.paymentForm || trip.order.paymentForm || "");
      const kinds = requestedKinds.length
        ? requestedKinds
        : kit
          ? paymentFormHasVat(form)
            ? ["invoice", "act", "upd"]
            : ["invoice", "act"]
          : [requestedKind || "invoice"];
      const comment = body.comment ? String(body.comment) : null;
      const counterpartyName =
        (body.counterpartyName ? String(body.counterpartyName) : "") ||
        trip.order.externalCustomerName ||
        null;
      const docDate = body.date ? new Date(String(body.date)) : new Date();
      const due = body.dueDate ? new Date(String(body.dueDate)) : new Date(docDate);
      if (!body.dueDate) due.setDate(due.getDate() + 14);
      const customTitle = body.customTitle ? String(body.customTitle).trim() : "";
      const customNumber = body.invoiceNumber ? String(body.invoiceNumber).trim() : "";
      const created: Array<{ id: string; invoiceNumber: string; documentKind: string }> = [];
      for (let i = 0; i < kinds.length; i += 1) {
        const kind = kinds[i];
        const invoiceNumber =
          i === 0 && customNumber ? customNumber : await nextOutgoingDocumentNumber(companyId, kind);
        const payload = {
          ...payloadFromBody(body, kind),
          serviceName: description,
          documentNumber: invoiceNumber,
          documentDate: docDate.toISOString(),
          dueDate: due.toISOString(),
          // Название и вид документа у каждой позиции комплекта свои.
          title: i === 0 && customTitle ? customTitle : DOCUMENT_TITLES[kind] || DOCUMENT_TITLES.invoice,
        };
        const invoice = await prisma.invoice.create({
          data: {
            invoiceNumber,
            companyId,
            tripId: trip.id,
            amount: customAmount,
            dueDate: due,
            edoDeadline: due,
            updNumber: kind === "upd" ? invoiceNumber : null,
            description,
            status: "issued",
            documentKind: kind,
            edoStatus: "draft",
            workflowStatus: "formed",
            comment,
            counterpartyName,
            customTitle: customTitle || null,
            containerNumber: containerNumber || null,
            payload: payload as Prisma.InputJsonValue,
          },
        });
        created.push({ id: invoice.id, invoiceNumber: invoice.invoiceNumber, documentKind: kind });
      }
      return apiSuccess({
        invoices: created,
        invoiceId: created[0]?.id,
        invoiceNumber: created[0]?.invoiceNumber,
        amount: customAmount,
        description,
        warnings: descriptionWarnings,
        pdfUrl: `/api/finance/invoices/${created[0]?.id}/pdf?inline=1`,
        kit: kinds,
      });
    }

    let invoice = trip.invoices[0];

    if (!invoice) {
      // Order numbers can contain non-ASCII; strip them but keep the trip id
      // suffix so multiple trips of the same order never collide on the
      // unique invoiceNumber.
      const orderPart =
        trip.order.orderNumber.replace(/[^0-9A-Za-zА-Яа-яЁё-]/g, "").replace(/^-+|-+$/g, "") ||
        trip.order.id.slice(0, 8);
      const invoiceNumber = `СЧ-${orderPart}-${trip.id.slice(0, 6)}`;
      const due = new Date();
      due.setDate(due.getDate() + 14);
      const invoiceDescription = isOwn
        ? `${description} | Заказчик: ${trip.order.externalCustomerName || "—"}`
        : description;
      try {
        invoice = await prisma.invoice.create({
          data: {
            invoiceNumber,
            companyId,
            tripId: trip.id,
            amount: customAmount,
            dueDate: due,
            edoDeadline: due,
            updNumber: `УПД-${orderPart}-${trip.id.slice(0, 6)}`,
            description: invoiceDescription,
            status: "issued",
            edoStatus: "draft",
            workflowStatus: "formed",
            containerNumber: containerNumber || null,
          },
        });
      } catch (createError) {
        // Another request may have created the invoice concurrently.
        if (createError instanceof Prisma.PrismaClientKnownRequestError && createError.code === "P2002") {
          const existing = await prisma.invoice.findFirst({ where: { tripId: trip.id } });
          if (!existing) {
            return apiError("Счёт с таким номером уже существует", 409);
          }
          invoice = existing;
        } else {
          throw createError;
        }
      }
    } else if (!invoice.description) {
      invoice = await prisma.invoice.update({
        where: { id: invoice.id },
        data: { description },
      });
    }

    return apiSuccess({
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      updNumber: invoice.updNumber,
      amount: decimalToNumber(invoice.amount),
      description: invoice.description || description,
      pdfUrl: `/api/finance/invoices/${invoice.id}/pdf`,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
