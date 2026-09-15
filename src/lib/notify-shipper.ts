import prisma from "@/lib/prisma";
import { queueShipperWebhook } from "@/lib/shipper-webhooks";

const SHIPPER_TRIP_EVENTS: Record<string, { title: string; body: (orderNumber: string) => string }> = {
  en_route: { title: "Перевозка началась", body: (n) => `По заявке ${n} машина выехала` },
  at_pickup: { title: "Прибытие на погрузку", body: (n) => `По заявке ${n} перевозчик прибыл на погрузку` },
  loaded: { title: "Погрузка", body: (n) => `Заявка ${n}: груз погружен` },
  at_dropoff: { title: "Прибытие на выгрузку", body: (n) => `По заявке ${n} машина на выгрузке` },
  unloaded: { title: "Выгрузка", body: (n) => `Заявка ${n}: груз выгружен` },
  completed: { title: "Документы", body: (n) => `Заявка ${n} завершена, ожидаются закрывающие документы` },
};

export async function notifyShipperTripStatus(params: {
  shipperCompanyId: string;
  orderId: string;
  orderNumber: string;
  orderSource?: string | null;
  status: string;
  tripId?: string;
}) {
  if (params.orderSource === "carrier_own") return;
  const spec = SHIPPER_TRIP_EVENTS[params.status];
  if (!spec) return;
  try {
    await prisma.notification.create({
      data: {
        companyId: params.shipperCompanyId,
        type: `trip_${params.status}`,
        title: spec.title,
        body: spec.body(params.orderNumber),
        link: `/shipper/orders/${params.orderId}`,
      },
    });
  } catch {
    /* не критично */
  }
  queueShipperWebhook({
    companyId: params.shipperCompanyId,
    event: "trip.status",
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    tripId: params.tripId,
    tripStatus: params.status,
  });
}

export async function notifyShipperInvoice(params: {
  shipperCompanyId: string;
  orderId: string;
  orderNumber: string;
  invoiceNumber: string;
}) {
  try {
    await prisma.notification.create({
      data: {
        companyId: params.shipperCompanyId,
        type: "invoice_formed",
        title: "Счёт сформирован",
        body: `По заявке ${params.orderNumber} выставлен счёт ${params.invoiceNumber}`,
        link: `/shipper/invoices`,
      },
    });
  } catch {
    /* не критично */
  }
  queueShipperWebhook({
    companyId: params.shipperCompanyId,
    event: "invoice.formed",
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    invoiceNumber: params.invoiceNumber,
  });
}

export async function notifyShipperDelay(params: {
  shipperCompanyId: string;
  orderId: string;
  orderNumber: string;
  comment?: string | null;
}) {
  try {
    await prisma.notification.create({
      data: {
        companyId: params.shipperCompanyId,
        type: "trip_delay",
        title: "Опоздание / проблема",
        body: params.comment?.trim()
          ? `Заявка ${params.orderNumber}: ${params.comment.trim()}`
          : `По заявке ${params.orderNumber} отмечена проблема по рейсу`,
        link: `/shipper/orders/${params.orderId}`,
      },
    });
  } catch {
    /* не критично */
  }
}
