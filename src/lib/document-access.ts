import type { SessionUser } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveDocumentKit } from "@/lib/trip-document-kit";

/**
 * Список типов для модалки «Добавить документы по заявке» — порядок и подписи
 * согласованы с заказчиком. Финансовые документы (счёт, акт, УПД, счёт-фактура)
 * здесь отсутствуют намеренно: они выписываются на вкладке «Исходящие».
 */
export const ORDER_ARCHIVE_DOC_TYPES = [
  { value: "order_request", label: "Договор-заявка" },
  { value: "transport_note", label: "Транспортная накладная" },
  { value: "ttn", label: "Товарно-транспортная накладная (ТТН)" },
  { value: "cmr", label: "CMR" },
  { value: "empty_pickup_doc", label: "Получение порожнего контейнера" },
  { value: "empty_return_doc", label: "ТТН о сдаче порожнего оборудования" },
  { value: "vgm", label: "VGM" },
  { value: "container_inspection_act", label: "Акт осмотра или повреждения контейнера" },
  { value: "waybill", label: "Путевой лист" },
  { value: "power_of_attorney", label: "Доверенность" },
  { value: "bill_of_lading", label: "Коносамент" },
  { value: "other", label: "Дополнительный документ заказчика" },
] as const;

/** Дефолт обязательных копий только для заявок платформы. Внутренние — без обязательных. */
export const PLATFORM_REQUIRED_DOC_TYPES = [
  "transport_note",
  "empty_return_doc",
  "power_of_attorney",
] as const;

/** @deprecated используйте requiredDocsForOrder */
export const REQUIRED_ARCHIVE_DOC_TYPES = PLATFORM_REQUIRED_DOC_TYPES;

export type ArchiveDocType = (typeof ORDER_ARCHIVE_DOC_TYPES)[number]["value"];

export function parseRequiredDocumentTypes(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(ORDER_ARCHIVE_DOC_TYPES.map((t) => t.value));
  return [...new Set(raw.map((v) => String(v)).filter((v) => allowed.has(v as ArchiveDocType)))];
}

export function requiredDocsForOrder(input: {
  orderSource?: string | null;
  linkedPlatformOrderId?: string | null;
  requiredDocumentTypes?: string[] | null;
  optionalDocumentTypes?: string[] | null;
  orderDirection?: string | null;
  pickupType?: string | null;
  returnContainerRequired?: boolean | null;
  specialRequirements?: string | null;
  customsRegime?: string | null;
}) {
  return resolveDocumentKit(input).required;
}

export function isRequiredArchiveDocType(value: string, required: readonly string[] = PLATFORM_REQUIRED_DOC_TYPES) {
  return required.includes(value);
}

export const COPY_KIND_OPTIONS = [
  { value: "scan", label: "Скан-копия" },
  { value: "original", label: "Оригинал" },
  { value: "edo", label: "ЭДО" },
] as const;

export const ARCHIVE_VERIFICATION_LABELS: Record<string, string> = {
  uploaded: "На проверке",
  under_review: "На проверке",
  approved: "Подтверждён",
  rejected: "Отклонён",
  missing: "Ожидает загрузки",
  awaiting_upload: "Ожидает загрузки",
  not_uploaded_driver: "Не загружено водителем",
  required_from_carrier: "Требуется от перевозчика",
  replacement_required: "Требуется исправление",
  not_required: "Не требуется",
};

const STAFF_ROLES = new Set(["dispatcher", "admin"]);

export type TripDocContext = {
  tripId: string;
  carrierCompanyId: string | null;
  assignedDriverId: string | null;
  orderSource: string;
  linkedPlatformOrderId: string | null;
  orderId: string;
  shipperCompanyId: string;
};

export async function loadTripDocContext(tripId: string): Promise<TripDocContext | null> {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    select: {
      id: true,
      carrierCompanyId: true,
      assignedDriverId: true,
      order: {
        select: {
          id: true,
          orderSource: true,
          linkedPlatformOrderId: true,
          shipperCompanyId: true,
        },
      },
    },
  });
  if (!trip) return null;
  return {
    tripId: trip.id,
    carrierCompanyId: trip.carrierCompanyId,
    assignedDriverId: trip.assignedDriverId,
    orderSource: trip.order.orderSource,
    linkedPlatformOrderId: trip.order.linkedPlatformOrderId,
    orderId: trip.order.id,
    shipperCompanyId: trip.order.shipperCompanyId,
  };
}

export function isCarrierOwnOrder(ctx: TripDocContext) {
  return ctx.orderSource === "carrier_own";
}

export function isInternalArchive(ctx: TripDocContext) {
  return isCarrierOwnOrder(ctx) && !ctx.linkedPlatformOrderId;
}

export async function isAssignedDriver(session: SessionUser, assignedDriverId: string | null) {
  if (session.role !== "driver_light" || !assignedDriverId) return false;
  const driver = await prisma.driver.findFirst({
    where: { id: assignedDriverId, companyId: session.companyId, phone: session.phone },
    select: { id: true },
  });
  return Boolean(driver);
}

export async function canViewTripDocuments(session: SessionUser, ctx: TripDocContext) {
  if (session.role === "carrier_owner" && ctx.carrierCompanyId === session.companyId) return true;
  if (session.role === "shipper" && ctx.shipperCompanyId === session.companyId) return true;
  if (await isAssignedDriver(session, ctx.assignedDriverId)) return true;
  const internal = isInternalArchive(ctx);
  if (internal && STAFF_ROLES.has(session.role)) return false;
  if (STAFF_ROLES.has(session.role)) return true;
  return false;
}

export async function canManageTripDocuments(session: SessionUser, ctx: TripDocContext) {
  if (session.role === "carrier_owner" && ctx.carrierCompanyId === session.companyId) return true;
  if (await isAssignedDriver(session, ctx.assignedDriverId)) return true;
  return false;
}

export function canReviewPlatformDocuments(session: SessionUser, ctx: TripDocContext) {
  if (!STAFF_ROLES.has(session.role)) return false;
  return !isInternalArchive(ctx);
}

export async function canViewNonTripDocument(
  session: SessionUser,
  doc: { entityType?: string; entityId?: string; sharedWithRusinvest?: boolean }
) {
  if (!doc.entityType || !doc.entityId) return false;
  if (STAFF_ROLES.has(session.role)) {
    if (doc.entityType !== "order") return true;
    const order = await prisma.order.findUnique({
      where: { id: doc.entityId },
      select: { orderSource: true },
    });
    return Boolean(order && (order.orderSource !== "carrier_own" || doc.sharedWithRusinvest));
  }
  if (doc.entityType === "company") return doc.entityId === session.companyId;
  if (doc.entityType === "vehicle" && session.role === "carrier_owner") {
    return Boolean(
      await prisma.vehicle.findFirst({
        where: { id: doc.entityId, companyId: session.companyId },
        select: { id: true },
      })
    );
  }
  if (doc.entityType === "order") {
    const order = await prisma.order.findUnique({
      where: { id: doc.entityId },
      select: {
        shipperCompanyId: true,
        ownerCarrierCompanyId: true,
        assignments: {
          where: { status: "confirmed", carrierCompanyId: session.companyId },
          select: { id: true },
          take: 1,
        },
        trips: {
          where: { carrierCompanyId: session.companyId },
          select: { id: true },
          take: 1,
        },
      },
    });
    if (!order) return false;
    if (session.role === "shipper") return order.shipperCompanyId === session.companyId;
    if (session.role === "carrier_owner") {
      return (
        order.ownerCarrierCompanyId === session.companyId ||
        order.assignments.length > 0 ||
        order.trips.length > 0
      );
    }
  }
  return false;
}

export async function filterReadableDocuments<
  T extends {
    tripId?: string | null;
    sharedWithRusinvest?: boolean;
    entityType?: string;
    entityId?: string;
  },
>(session: SessionUser, docs: T[]) {
  const tripIds = [...new Set(docs.map((d) => d.tripId).filter(Boolean))] as string[];
  const contexts = new Map<string, TripDocContext>();
  await Promise.all(
    tripIds.map(async (id) => {
      const ctx = await loadTripDocContext(id);
      if (ctx) contexts.set(id, ctx);
    })
  );

  const result: T[] = [];
  for (const doc of docs) {
    if (!doc.tripId) {
      if (await canViewNonTripDocument(session, doc)) result.push(doc);
      continue;
    }
    const ctx = contexts.get(doc.tripId);
    if (!ctx) continue;
    if (isCarrierOwnOrder(ctx) && STAFF_ROLES.has(session.role) && !doc.sharedWithRusinvest) continue;
    if (await canViewTripDocuments(session, ctx)) result.push(doc);
  }
  return result;
}

export async function persistOrderDocumentKit(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      orderSource: true,
      linkedPlatformOrderId: true,
      requiredDocumentTypes: true,
      optionalDocumentTypes: true,
      orderDirection: true,
      pickupType: true,
      returnContainerRequired: true,
      specialRequirements: true,
      customsRegime: true,
    },
  });
  if (!order) return null;
  const kit = resolveDocumentKit(order);
  const needsRequired = !order.requiredDocumentTypes.length && kit.required.length > 0;
  const needsOptional = !order.optionalDocumentTypes.length && kit.optional.length > 0;
  if (needsRequired || needsOptional) {
    await prisma.order.update({
      where: { id: orderId },
      data: {
        ...(needsRequired ? { requiredDocumentTypes: kit.required } : {}),
        ...(needsOptional ? { optionalDocumentTypes: kit.optional } : {}),
      },
    });
  }
  return kit;
}

export async function logDocumentAction(documentId: string, actorId: string, action: string, comment?: string | null) {
  await prisma.documentAction.create({
    data: { documentId, actorId, action, comment: comment || null },
  });
}

export async function notifyCompanyUsers(companyId: string, title: string, body: string, link?: string) {
  const users = await prisma.user.findMany({
    where: { companyId, status: "active" },
    select: { id: true },
  });
  if (!users.length) return;
  await prisma.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      companyId,
      type: "document",
      title,
      body,
      link: link || null,
    })),
  });
}

export async function notifyAssignedDriver(
  driverId: string | null | undefined,
  title: string,
  body: string,
  link?: string
) {
  if (!driverId) return;
  const driver = await prisma.driver.findUnique({
    where: { id: driverId },
    select: { phone: true, companyId: true },
  });
  if (!driver) return;
  const user = await prisma.user.findFirst({
    where: { companyId: driver.companyId, role: "driver_light", status: "active", phone: driver.phone },
    select: { id: true },
  });
  if (!user) return;
  await prisma.notification.create({
    data: {
      userId: user.id,
      companyId: driver.companyId,
      type: "document",
      title,
      body,
      link: link || "/driver",
    },
  });
}

export async function notifyDispatchers(title: string, body: string, link?: string) {
  const users = await prisma.user.findMany({
    where: { role: { in: ["dispatcher", "admin"] }, status: "active" },
    select: { id: true, companyId: true },
  });
  if (!users.length) return;
  await prisma.notification.createMany({
    data: users.map((u) => ({
      userId: u.id,
      companyId: u.companyId,
      type: "document",
      title,
      body,
      link: link || null,
    })),
  });
}
