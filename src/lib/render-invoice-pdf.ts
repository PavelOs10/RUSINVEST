import prisma from "@/lib/prisma";
import { decimalToNumber } from "@/lib/utils";
import {
  applyDocumentPayload,
  buildInvoicePdf,
  composeDocumentInput,
  DOCUMENT_TITLES,
  parseDocumentPayload,
} from "@/lib/invoice-document";
import { buildServiceDescription, formatContainerNumber } from "@/lib/service-description";
import { loadCompanyBankRequisites } from "@/lib/company-bank";
import { paymentFormVatRate, extractVatAmount } from "@/lib/carrier-own-order-options";
import { contentDisposition, invoicePdfFileName } from "@/lib/carrier-invoice-options";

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

export async function loadInvoiceForPdf(id: string) {
  return prisma.invoice.findUnique({
    where: { id },
    include: {
      company: { select: COMPANY_SELECT },
      trip: {
        include: {
          carrierCompany: { select: COMPANY_SELECT },
          order: {
            include: {
              shipperCompany: { select: { companyName: true, inn: true, kpp: true, address: true, phone: true } },
              carrierCustomer: { select: { name: true, inn: true, kpp: true, address: true } },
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
    },
  });
}

export type InvoiceForPdf = NonNullable<Awaited<ReturnType<typeof loadInvoiceForPdf>>>;

export async function renderInvoicePdfBytes(invoice: InvoiceForPdf) {
  const order = invoice.trip?.order;
  const payload = parseDocumentPayload(invoice.payload);
  const containerNumber =
    formatContainerNumber(payload?.containerNumber) ||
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
        truckMakeModel: invoice.trip?.assignedVehicle?.makeModel || invoice.trip?.assignedVehicle?.displayName,
        truckNumber: invoice.trip?.assignedVehicle?.truckNumber,
        trailerNumber:
          invoice.trip?.assignedVehicle?.assignedTrailer?.trailerNumber ||
          invoice.trip?.assignedVehicle?.assignedTrailer?.truckNumber,
        containerNumber,
      })
    : null;
  const description = payload?.serviceName || service?.text || invoice.description || "Транспортные услуги";
  const amount = decimalToNumber(invoice.amount);
  const vatRate = payload?.vatRate === undefined ? paymentFormVatRate(order?.paymentForm) : payload.vatRate;
  const vatAmount = payload?.vatAmount ?? extractVatAmount(amount, vatRate);
  const performerCompany = invoice.trip?.carrierCompany || invoice.company;
  const customerRecord = order?.carrierCustomer;
  const shipper = order?.shipperCompany;
  const isOwn = order?.orderSource === "carrier_own";
  const bank = payload?.bank ?? (await loadCompanyBankRequisites(invoice.companyId));
  const documentNumber =
    invoice.documentKind === "upd" ? invoice.updNumber || invoice.invoiceNumber : invoice.invoiceNumber;

  return buildInvoicePdf(
    applyDocumentPayload(
      composeDocumentInput({
        documentKind: invoice.documentKind,
        customTitle: invoice.customTitle || DOCUMENT_TITLES[invoice.documentKind] || "Счёт на оплату",
        documentNumber,
        documentDate: invoice.documentDate || invoice.createdAt,
        performer: performerCompany,
        customer: isOwn
          ? {
              name: customerRecord?.name || invoice.counterpartyName || order?.externalCustomerName || "—",
              inn: customerRecord?.inn || order?.externalCustomerInn,
              kpp: customerRecord?.kpp,
              address: customerRecord?.address,
            }
          : {
              name: invoice.counterpartyName || shipper?.companyName || order?.externalCustomerName || "—",
              inn: shipper?.inn || order?.externalCustomerInn,
              kpp: shipper?.kpp,
              address: shipper?.address,
              phone: shipper?.phone,
            },
        serviceName: description,
        amount,
        vatRate,
        vatAmount,
        orderNumber: order?.carrierInternalNumber || order?.orderNumber,
        dueDate: invoice.dueDate,
        edoDeadline: invoice.edoDeadline,
        bank,
      }),
      payload
    )
  );
}

export function invoiceDownloadName(invoice: InvoiceForPdf) {
  const orderNumber = invoice.trip?.order?.orderNumber || "RI";
  const documentNumber =
    invoice.documentKind === "upd" ? invoice.updNumber || invoice.invoiceNumber : invoice.invoiceNumber;
  return invoicePdfFileName(orderNumber, invoice.documentKind, documentNumber);
}

export function invoiceDisposition(invoice: InvoiceForPdf, inline: boolean) {
  return contentDisposition(invoiceDownloadName(invoice), inline);
}
