import { unlink } from "fs/promises";
import path from "path";
import type { Prisma, UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import { logDocumentAction } from "@/lib/document-access";
import { trashPurgeCutoff, trashRetentionDays } from "@/lib/trash-retention";

export { DEFAULT_TRASH_RETENTION_DAYS, daysUntilTrashPurge, trashPurgeCutoff, trashRetentionDays } from "@/lib/trash-retention";

export const TRASH_ENTITY_TYPES = ["order", "document", "invoice", "fuel_refuel"] as const;
export type TrashEntityType = (typeof TRASH_ENTITY_TYPES)[number];

export const TRASH_TABS = ["all", "documents", "trips", "other"] as const;
export type TrashTab = (typeof TRASH_TABS)[number];

export const DELETION_REASONS = [
  { value: "error", label: "Ошибка" },
  { value: "duplicate", label: "Дубликат" },
  { value: "created_wrong", label: "Создан неправильно" },
  { value: "not_needed", label: "Не требуется" },
  { value: "other", label: "Прочее" },
] as const;

export type DeletionReason = (typeof DELETION_REASONS)[number]["value"];

export type SessionLike = {
  id: string;
  fullName: string;
  role: UserRole | string;
  companyId: string;
};

export type TrashListQuery = {
  tab?: string | null;
  type?: string | null;
  q?: string | null;
  who?: string | null;
  from?: string | null;
  to?: string | null;
  mine?: string | null;
  organization?: string | null;
};

export type TrashItem = {
  id: string;
  entityType: TrashEntityType;
  typeLabel: string;
  tab: Exclude<TrashTab, "all">;
  name: string;
  counterparty: string | null;
  organization: string | null;
  organizationId: string | null;
  deletedById: string | null;
  deletedByName: string | null;
  deletedAt: string | null;
  reason: string | null;
  comment: string | null;
  status: "marked_for_deletion";
  statusLabel: string;
  href: string;
  canRestore: boolean;
  canDeleteForever: boolean;
};

const INVOICE_KIND_LABELS: Record<string, string> = {
  invoice: "Счёт",
  act: "Акт",
  upd: "УПД",
  factura: "Счёт-фактура",
  attorney: "Доверенность",
  carrier_invoice: "Счёт перевозчика",
};

export function deletionReasonLabel(value?: string | null) {
  if (!value) return null;
  return DELETION_REASONS.find((r) => r.value === value)?.label || value;
}

export function isPlatformRole(role: string) {
  return role === "admin" || role === "dispatcher";
}

export function canDeleteForever(role: string) {
  return role === "admin" || role === "dispatcher" || role === "carrier_owner" || role === "shipper";
}

export const TRASH_ROLES = ["carrier_owner", "shipper", "admin", "dispatcher"] as const;

function flagsOf(flags: unknown): Record<string, unknown> {
  if (flags && typeof flags === "object" && !Array.isArray(flags)) return flags as Record<string, unknown>;
  return {};
}

function text(value: unknown) {
  const v = String(value ?? "").trim();
  return v || null;
}

function parseDayStart(iso?: string | null) {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return new Date(`${iso}T00:00:00.000+03:00`);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseDayEnd(iso?: string | null) {
  if (!iso) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return new Date(`${iso}T23:59:59.999+03:00`);
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function inDateRange(at: Date | null, from: Date | null, to: Date | null) {
  if (!at) return !from && !to ? true : false;
  if (from && at < from) return false;
  if (to && at > to) return false;
  return true;
}

function openHref(role: string, type: TrashEntityType, id: string, tripId?: string | null) {
  if (type === "order") {
    if (role === "shipper") return `/shipper/orders/${id}`;
    if (role === "admin" || role === "dispatcher") {
      return tripId ? `/dispatcher/trips` : `/dispatcher/orders`;
    }
    return tripId ? `/carrier/trips/${tripId}` : `/carrier/trips`;
  }
  if (type === "document") {
    if (role === "shipper") return `/shipper/documents`;
    if (role === "admin" || role === "dispatcher") return `/dispatcher/documents`;
    return tripId ? `/carrier/trips/${tripId}` : `/carrier/documents`;
  }
  if (type === "invoice") {
    if (role === "shipper") return `/shipper/documents?type=upd`;
    if (role === "admin" || role === "dispatcher") return `/dispatcher/invoices`;
    return `/carrier/documents?type=upd`;
  }
  if (role === "admin" || role === "dispatcher") return `/carrier/fleet/fuel`;
  return `/carrier/fleet/fuel`;
}

export async function logTrashAction(input: {
  companyId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  payload?: Record<string, unknown>;
}) {
  await prisma.platformActionLog.create({
    data: {
      companyId: input.companyId,
      userId: input.userId || null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      summary: input.summary,
      payload: (input.payload || {}) as Prisma.InputJsonValue,
    },
  });
}

async function loadMarkLogs(entityIds: string[]) {
  if (!entityIds.length) return new Map<string, { payload: Record<string, unknown>; userName: string | null; createdAt: Date }>();
  const logs = await prisma.platformActionLog.findMany({
    where: {
      entityId: { in: entityIds },
      action: { in: ["trash_mark", "marked_for_deletion", "mark_for_deletion"] },
    },
    include: { user: { select: { fullName: true } } },
    orderBy: { createdAt: "desc" },
    take: 800,
  });
  const map = new Map<string, { payload: Record<string, unknown>; userName: string | null; createdAt: Date }>();
  for (const log of logs) {
    if (!log.entityId || map.has(log.entityId)) continue;
    map.set(log.entityId, {
      payload: flagsOf(log.payload),
      userName: log.user?.fullName || null,
      createdAt: log.createdAt,
    });
  }
  return map;
}

function companyScopeOrders(session: SessionLike): Prisma.OrderWhereInput {
  if (isPlatformRole(session.role)) return { markedForDeletion: true };
  if (session.role === "shipper") {
    return { markedForDeletion: true, shipperCompanyId: session.companyId };
  }
  return {
    markedForDeletion: true,
    OR: [
      { ownerCarrierCompanyId: session.companyId },
      { trips: { some: { carrierCompanyId: session.companyId } } },
    ],
  };
}

function companyScopeDocuments(session: SessionLike): Prisma.DocumentWhereInput {
  if (isPlatformRole(session.role)) return { markedForDeletion: true };
  if (session.role === "shipper") {
    return {
      markedForDeletion: true,
      OR: [
        { trip: { order: { shipperCompanyId: session.companyId } } },
        { uploadedBy: { companyId: session.companyId } },
      ],
    };
  }
  return {
    markedForDeletion: true,
    OR: [
      { trip: { carrierCompanyId: session.companyId } },
      { trip: { order: { ownerCarrierCompanyId: session.companyId } } },
      { uploadedBy: { companyId: session.companyId } },
    ],
  };
}

function companyScopeInvoices(session: SessionLike): Prisma.InvoiceWhereInput {
  if (isPlatformRole(session.role)) return { markedForDeletion: true };
  if (session.role === "shipper") {
    return {
      markedForDeletion: true,
      trip: { order: { shipperCompanyId: session.companyId } },
    };
  }
  return {
    markedForDeletion: true,
    OR: [{ companyId: session.companyId }, { trip: { carrierCompanyId: session.companyId } }],
  };
}

function companyScopeFuel(session: SessionLike): Prisma.FuelRefuelWhereInput | null {
  if (session.role === "shipper") return null;
  if (isPlatformRole(session.role)) return { markedForDeletion: true };
  return { markedForDeletion: true, companyId: session.companyId };
}

export async function countTrash(session: SessionLike) {
  const fuelWhere = companyScopeFuel(session);
  const [orders, documents, invoices, fuel] = await Promise.all([
    prisma.order.count({ where: companyScopeOrders(session) }),
    prisma.document.count({ where: companyScopeDocuments(session) }),
    prisma.invoice.count({ where: companyScopeInvoices(session) }),
    fuelWhere ? prisma.fuelRefuel.count({ where: fuelWhere }) : Promise.resolve(0),
  ]);
  return { total: orders + documents + invoices + fuel, orders, documents, invoices, fuel };
}

function tabOf(type: TrashEntityType): Exclude<TrashTab, "all"> {
  if (type === "order") return "trips";
  if (type === "document" || type === "invoice") return "documents";
  return "other";
}

export async function listTrash(session: SessionLike, query: TrashListQuery) {
  const tab = (TRASH_TABS.includes(query.tab as TrashTab) ? query.tab : "all") as TrashTab;
  const typeFilter = TRASH_ENTITY_TYPES.includes(query.type as TrashEntityType)
    ? (query.type as TrashEntityType)
    : null;
  const q = (query.q || "").trim().toLowerCase();
  const who = (query.who || "").trim().toLowerCase();
  const mine = query.mine === "1" || query.mine === "true";
  const org = (query.organization || "").trim();
  const from = parseDayStart(query.from);
  const to = parseDayEnd(query.to);
  const want = (t: TrashEntityType) => !typeFilter || typeFilter === t;

  const fuelWhere = companyScopeFuel(session);
  const [orders, documents, invoices, fuel] = await Promise.all([
    want("order") && (tab === "all" || tab === "trips")
      ? prisma.order.findMany({
          where: companyScopeOrders(session),
          include: {
            shipperCompany: { select: { companyName: true } },
            ownerCarrierCompany: { select: { id: true, companyName: true } },
            createdBy: { select: { fullName: true } },
            trips: { select: { id: true, carrierCompanyId: true, carrierCompany: { select: { companyName: true } } }, take: 1 },
          },
          orderBy: { deletionRequestedAt: "desc" },
          take: 300,
        })
      : Promise.resolve([]),
    want("document") && (tab === "all" || tab === "documents")
      ? prisma.document.findMany({
          where: companyScopeDocuments(session),
          include: {
            deletionRequestedBy: { select: { fullName: true } },
            uploadedBy: { select: { fullName: true, companyId: true } },
            trip: {
              select: {
                id: true,
                carrierCompanyId: true,
                carrierCompany: { select: { companyName: true } },
                order: {
                  select: {
                    orderNumber: true,
                    shipperCompany: { select: { companyName: true } },
                    ownerCarrierCompany: { select: { companyName: true } },
                    externalCustomerName: true,
                  },
                },
              },
            },
            actions: {
              where: { action: { in: ["marked_for_deletion", "mark_for_deletion"] } },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { comment: true, createdAt: true, actor: { select: { fullName: true } } },
            },
          },
          orderBy: { deletionRequestedAt: "desc" },
          take: 300,
        })
      : Promise.resolve([]),
    want("invoice") && (tab === "all" || tab === "documents")
      ? prisma.invoice.findMany({
          where: companyScopeInvoices(session),
          include: {
            company: { select: { id: true, companyName: true } },
            trip: {
              select: {
                id: true,
                carrierCompanyId: true,
                carrierCompany: { select: { companyName: true } },
                order: { select: { orderNumber: true, externalCustomerName: true, shipperCompany: { select: { companyName: true } } } },
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 300,
        })
      : Promise.resolve([]),
    want("fuel_refuel") && (tab === "all" || tab === "other") && fuelWhere
      ? prisma.fuelRefuel.findMany({
          where: fuelWhere,
          include: {
            company: { select: { id: true, companyName: true } },
            vehicle: { select: { truckNumber: true } },
          },
          orderBy: { updatedAt: "desc" },
          take: 300,
        })
      : Promise.resolve([]),
  ]);

  const markLogs = await loadMarkLogs([
    ...orders.map((o) => o.id),
    ...documents.map((d) => d.id),
    ...invoices.map((i) => i.id),
    ...fuel.map((f) => f.id),
  ]);

  const userIds = [
    ...orders.map((o) => o.deletionRequestedById),
    ...invoices.map((i) => i.deletionRequestedById),
    ...fuel.map((f) => text(flagsOf(f.flags).deletedById)),
  ].filter((id): id is string => Boolean(id));
  const users = userIds.length
    ? await prisma.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true, fullName: true } })
    : [];
  const userMap = new Map(users.map((u) => [u.id, u.fullName]));

  const forever = canDeleteForever(session.role);
  const items: TrashItem[] = [];

  for (const order of orders) {
    const log = markLogs.get(order.id);
    const deletedById = order.deletionRequestedById;
    const deletedAt = order.deletionRequestedAt || log?.createdAt || null;
    const orgName =
      order.ownerCarrierCompany?.companyName ||
      order.trips[0]?.carrierCompany?.companyName ||
      order.shipperCompany.companyName;
    const orgId = order.ownerCarrierCompany?.id || order.trips[0]?.carrierCompanyId || order.shipperCompanyId;
    items.push({
      id: order.id,
      entityType: "order",
      typeLabel: order.orderSource === "carrier_own" ? "Заявка" : "Рейс / заявка",
      tab: "trips",
      name: order.orderNumber,
      counterparty: order.externalCustomerName || order.shipperCompany.companyName,
      organization: orgName,
      organizationId: orgId,
      deletedById,
      deletedByName: (deletedById && userMap.get(deletedById)) || log?.userName || null,
      deletedAt: deletedAt ? deletedAt.toISOString() : null,
      reason: deletionReasonLabel(text(log?.payload.reason)),
      comment: text(log?.payload.comment),
      status: "marked_for_deletion",
      statusLabel: "Помечен на удаление",
      href: openHref(session.role, "order", order.id, order.trips[0]?.id),
      canRestore: true,
      canDeleteForever: forever,
    });
  }

  for (const doc of documents) {
    const lastAction = doc.actions[0];
    const log = markLogs.get(doc.id);
    const reasonRaw = lastAction?.comment || text(log?.payload.reason);
    const orgName =
      doc.trip?.carrierCompany?.companyName ||
      doc.trip?.order.ownerCarrierCompany?.companyName ||
      doc.trip?.order.shipperCompany?.companyName ||
      null;
    const name =
      doc.documentNumber ||
      doc.title ||
      `${DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType} · ${doc.fileName}`;
    items.push({
      id: doc.id,
      entityType: "document",
      typeLabel: DOCUMENT_TYPE_LABELS[doc.documentType] || "Документ",
      tab: "documents",
      name,
      counterparty:
        doc.trip?.order.externalCustomerName ||
        doc.trip?.order.shipperCompany?.companyName ||
        doc.trip?.order.orderNumber ||
        null,
      organization: orgName,
      organizationId: doc.trip?.carrierCompanyId || doc.uploadedBy.companyId,
      deletedById: doc.deletionRequestedById,
      deletedByName: doc.deletionRequestedBy?.fullName || lastAction?.actor.fullName || log?.userName || null,
      deletedAt: (doc.deletionRequestedAt || lastAction?.createdAt || log?.createdAt || null)?.toISOString() ?? null,
      reason: deletionReasonLabel(reasonRaw) || reasonRaw,
      comment: text(log?.payload.comment),
      status: "marked_for_deletion",
      statusLabel: "Помечен на удаление",
      href: openHref(session.role, "document", doc.id, doc.tripId),
      canRestore: true,
      canDeleteForever: forever,
    });
  }

  for (const inv of invoices) {
    const log = markLogs.get(inv.id);
    const deletedById = inv.deletionRequestedById || text(log?.payload.userId);
    const deletedAt = inv.deletionRequestedAt || log?.createdAt || null;
    items.push({
      id: inv.id,
      entityType: "invoice",
      typeLabel: INVOICE_KIND_LABELS[inv.documentKind] || "Счёт",
      tab: "documents",
      name: inv.customTitle || inv.invoiceNumber,
      counterparty: inv.counterpartyName || inv.trip?.order.externalCustomerName || inv.trip?.order.shipperCompany?.companyName || null,
      organization: inv.company.companyName,
      organizationId: inv.companyId,
      deletedById,
      deletedByName: (deletedById && userMap.get(deletedById)) || log?.userName || null,
      deletedAt: deletedAt ? deletedAt.toISOString() : null,
      reason: deletionReasonLabel(text(log?.payload.reason)),
      comment: text(log?.payload.comment) || inv.comment,
      status: "marked_for_deletion",
      statusLabel: "Помечен на удаление",
      href: openHref(session.role, "invoice", inv.id, inv.tripId),
      canRestore: true,
      canDeleteForever: forever,
    });
  }

  for (const row of fuel) {
    const flags = flagsOf(row.flags);
    const log = markLogs.get(row.id);
    const deletedById = text(flags.deletedById);
    const deletedAtRaw = text(flags.deletedAt);
    const deletedAt = deletedAtRaw ? new Date(deletedAtRaw) : log?.createdAt || row.updatedAt;
    items.push({
      id: row.id,
      entityType: "fuel_refuel",
      typeLabel: "Заправка",
      tab: "other",
      name: `${row.vehicle.truckNumber} · ${row.volumeLiters} л`,
      counterparty: row.providerName || row.stationName,
      organization: row.company.companyName,
      organizationId: row.companyId,
      deletedById,
      deletedByName: (deletedById && userMap.get(deletedById)) || log?.userName || text(flags.deletedByName),
      deletedAt: deletedAt ? deletedAt.toISOString() : null,
      reason: deletionReasonLabel(text(flags.deleteReason) || text(log?.payload.reason)),
      comment: text(flags.deleteComment) || text(log?.payload.comment) || row.comment,
      status: "marked_for_deletion",
      statusLabel: "Помечен на удаление",
      href: openHref(session.role, "fuel_refuel", row.id),
      canRestore: true,
      canDeleteForever: forever,
    });
  }

  const whoers = new Set<string>();
  const orgs = new Set<string>();
  for (const item of items) {
    if (item.deletedByName) whoers.add(item.deletedByName);
    if (item.organization) orgs.add(item.organization);
  }

  let filtered = items.filter((item) => {
    if (org && item.organization !== org && item.organizationId !== org) return false;
    if (mine && item.deletedById !== session.id) return false;
    if (who && !(item.deletedByName || "").toLowerCase().includes(who)) return false;
    if (!inDateRange(item.deletedAt ? new Date(item.deletedAt) : null, from, to)) return false;
    if (q) {
      const hay = [item.name, item.counterparty, item.organization, item.typeLabel, item.reason, item.comment]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    const ta = a.deletedAt ? new Date(a.deletedAt).getTime() : 0;
    const tb = b.deletedAt ? new Date(b.deletedAt).getTime() : 0;
    return tb - ta;
  });

  const counts = {
    all: items.length,
    documents: items.filter((i) => i.tab === "documents").length,
    trips: items.filter((i) => i.tab === "trips").length,
    other: items.filter((i) => i.tab === "other").length,
  };

  return {
    items: filtered,
    counts,
    who: [...whoers].sort(),
    organizations: [...orgs].sort(),
    canDeleteForever: forever,
    showOrganization: isPlatformRole(session.role),
    retentionDays: trashRetentionDays(),
  };
}

async function assertTrashAccess(session: SessionLike, type: TrashEntityType, id: string) {
  if (type === "order") {
    const row = await prisma.order.findFirst({
      where: { id, ...companyScopeOrders(session) },
      select: { id: true, orderNumber: true, ownerCarrierCompanyId: true, shipperCompanyId: true },
    });
    if (!row) return null;
    return { companyId: row.ownerCarrierCompanyId || row.shipperCompanyId, name: row.orderNumber };
  }
  if (type === "document") {
    const row = await prisma.document.findFirst({
      where: { id, ...companyScopeDocuments(session) },
      select: {
        id: true,
        fileName: true,
        documentNumber: true,
        title: true,
        trip: { select: { carrierCompanyId: true } },
        uploadedBy: { select: { companyId: true } },
      },
    });
    if (!row) return null;
    return {
      companyId: row.trip?.carrierCompanyId || row.uploadedBy.companyId,
      name: row.documentNumber || row.title || row.fileName,
    };
  }
  if (type === "invoice") {
    const row = await prisma.invoice.findFirst({
      where: { id, ...companyScopeInvoices(session) },
      select: { id: true, invoiceNumber: true, companyId: true },
    });
    if (!row) return null;
    return { companyId: row.companyId, name: row.invoiceNumber };
  }
  const fuelWhere = companyScopeFuel(session);
  if (!fuelWhere) return null;
  const row = await prisma.fuelRefuel.findFirst({
    where: { id, ...fuelWhere },
    select: { id: true, companyId: true, volumeLiters: true },
  });
  if (!row) return null;
  return { companyId: row.companyId, name: `Заправка ${row.volumeLiters} л` };
}

export async function restoreTrashItems(session: SessionLike, ids: Array<{ type: TrashEntityType; id: string }>) {
  const restored: string[] = [];
  for (const item of ids) {
    if (!TRASH_ENTITY_TYPES.includes(item.type)) continue;
    const access = await assertTrashAccess(session, item.type, item.id);
    if (!access) continue;
    if (item.type === "order") {
      await prisma.order.update({
        where: { id: item.id },
        data: { markedForDeletion: false },
      });
    } else if (item.type === "document") {
      await prisma.document.update({
        where: { id: item.id },
        data: { markedForDeletion: false },
      });
      await logDocumentAction(item.id, session.id, "unmarked_for_deletion", "Восстановлен из корзины");
    } else if (item.type === "invoice") {
      await prisma.invoice.update({
        where: { id: item.id },
        data: { markedForDeletion: false, deletionRequestedAt: null, deletionRequestedById: null },
      });
    } else {
      if (!isPlatformRole(session.role)) {
        const { setOperationMarkedForDeletion } = await import("@/lib/fuel-control-service");
        await setOperationMarkedForDeletion(session, item.id, false);
      } else {
        const existing = await prisma.fuelRefuel.findUnique({ where: { id: item.id }, select: { flags: true } });
        const flags = flagsOf(existing?.flags);
        delete flags.markedForDeletion;
        delete flags.deleteReason;
        delete flags.deleteComment;
        await prisma.fuelRefuel.update({
          where: { id: item.id },
          data: { markedForDeletion: false, flags: flags as Prisma.InputJsonValue },
        });
      }
    }
    await logTrashAction({
      companyId: access.companyId,
      userId: session.id,
      action: "trash_restore",
      entityType: item.type,
      entityId: item.id,
      summary: `${session.fullName} восстановил «${access.name}»`,
      payload: { name: access.name },
    });
    restored.push(item.id);
  }
  return { restored: restored.length, ids: restored };
}

export async function permanentlyDeleteTrashItems(
  session: SessionLike,
  ids: Array<{ type: TrashEntityType; id: string }>
) {
  if (!canDeleteForever(session.role)) {
    throw new Error("FORBIDDEN");
  }
  const deleted: string[] = [];
  const errors: Array<{ id: string; error: string }> = [];
  for (const item of ids) {
    if (!TRASH_ENTITY_TYPES.includes(item.type)) continue;
    const access = await assertTrashAccess(session, item.type, item.id);
    if (!access) continue;
    try {
      await hardDeleteTrashEntity(item.type, item.id);
      await logTrashAction({
        companyId: access.companyId,
        userId: session.id,
        action: "trash_delete_forever",
        entityType: item.type,
        entityId: item.id,
        summary: `${session.fullName} окончательно удалил «${access.name}»`,
        payload: { name: access.name },
      });
      deleted.push(item.id);
    } catch (error) {
      errors.push({ id: item.id, error: trashDeleteErrorMessage(error) });
    }
  }
  return { deleted: deleted.length, ids: deleted, errors };
}

export async function trashHistory(session: SessionLike, entityType: string, entityId: string) {
  const access = await assertTrashAccess(session, entityType as TrashEntityType, entityId);
  if (!access && !isPlatformRole(session.role)) return [];
  const logs = await prisma.platformActionLog.findMany({
    where: {
      entityId,
      entityType,
      action: { in: ["trash_mark", "trash_restore", "trash_delete_forever", "trash_auto_purge", "marked_for_deletion", "unmarked_for_deletion"] },
    },
    include: { user: { select: { fullName: true } } },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  return logs.map((log) => ({
    at: log.createdAt.toISOString(),
    user: log.user?.fullName || "Система",
    action: log.action,
    summary: log.summary,
  }));
}

const UPLOAD_ROOT = path.resolve(process.env.UPLOAD_DIR || "./uploads");
const TRASH_PURGE_BATCH = 80;

export type TrashPurgeResult = {
  cutoff: string;
  retentionDays: number;
  dryRun: boolean;
  deleted: number;
  skipped: number;
  errors: number;
  byType: Record<TrashEntityType, { deleted: number; skipped: number; errors: number }>;
};

type PurgeCounters = TrashPurgeResult["byType"][TrashEntityType];

function emptyPurgeCounters(): Record<TrashEntityType, PurgeCounters> {
  return {
    order: { deleted: 0, skipped: 0, errors: 0 },
    document: { deleted: 0, skipped: 0, errors: 0 },
    invoice: { deleted: 0, skipped: 0, errors: 0 },
    fuel_refuel: { deleted: 0, skipped: 0, errors: 0 },
  };
}

class TrashDeleteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrashDeleteError";
  }
}

function trashDeleteErrorMessage(error: unknown) {
  if (error instanceof TrashDeleteError) return error.message;
  return "Нельзя удалить: есть связанные записи";
}

function isPaidInvoice(row: { status: string; paidAmount: unknown }) {
  if (row.status === "paid") return true;
  return Number(row.paidAmount ?? 0) > 0;
}

async function unlinkUpload(filePath?: string | null) {
  if (!filePath) return;
  try {
    const abs = path.normalize(path.isAbsolute(filePath) ? filePath : path.join(UPLOAD_ROOT, filePath));
    if (!abs.startsWith(UPLOAD_ROOT + path.sep) && abs !== UPLOAD_ROOT) return;
    await unlink(abs);
  } catch {
    /* файл мог уже отсутствовать */
  }
}

function collectDocumentPaths(doc: {
  filePath: string;
  previousFilePath?: string | null;
  versions?: Array<{ filePath: string }>;
}) {
  return [doc.filePath, doc.previousFilePath, ...(doc.versions || []).map((row) => row.filePath)].filter(
    (value): value is string => Boolean(value)
  );
}

async function hardDeleteOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: {
      id: true,
      trips: {
        select: {
          id: true,
          financeRecord: { select: { paymentStatus: true } },
          invoices: { select: { status: true, paidAmount: true } },
          payments: { select: { id: true } },
          tripMoneyPayments: { select: { status: true } },
          settlementPayoutItems: { select: { id: true } },
        },
      },
    },
  });
  if (!order) return;
  const hasPaid = order.trips.some(
    (trip) =>
      trip.financeRecord?.paymentStatus === "paid" ||
      trip.invoices.some((invoice) => isPaidInvoice(invoice)) ||
      trip.payments.length > 0 ||
      trip.tripMoneyPayments.some((row) => row.status === "paid") ||
      trip.settlementPayoutItems.length > 0
  );
  if (hasPaid) throw new TrashDeleteError("Нельзя удалить: по заявке есть оплата");

  const tripIds = order.trips.map((trip) => trip.id);
  const docs = tripIds.length
    ? await prisma.document.findMany({
        where: { OR: [{ tripId: { in: tripIds } }, { entityType: "trip", entityId: { in: tripIds } }] },
        select: { id: true, filePath: true, previousFilePath: true, versions: { select: { filePath: true } } },
      })
    : [];
  const filePaths = docs.flatMap(collectDocumentPaths);

  await prisma.$transaction(
    async (tx) => {
      if (tripIds.length) {
        if (docs.length) await tx.document.deleteMany({ where: { id: { in: docs.map((doc) => doc.id) } } });
        await tx.paymentChange.deleteMany({ where: { tripId: { in: tripIds } } });
        await tx.invoice.deleteMany({ where: { tripId: { in: tripIds } } });
        await tx.payment.deleteMany({ where: { tripId: { in: tripIds } } });
        await tx.financeRecord.deleteMany({ where: { tripId: { in: tripIds } } });
        await tx.backhaulSuggestion.deleteMany({
          where: { OR: [{ baseTripId: { in: tripIds } }, { candidateTripId: { in: tripIds } }] },
        });
        await tx.trip.deleteMany({ where: { id: { in: tripIds } } });
      }
      await tx.backhaulSuggestion.deleteMany({ where: { candidateOrderId: orderId } });
      await tx.order.updateMany({ where: { linkedPlatformOrderId: orderId }, data: { linkedPlatformOrderId: null } });
      await tx.order.delete({ where: { id: orderId } });
    },
    { timeout: 60_000 }
  );
  for (const filePath of filePaths) await unlinkUpload(filePath);
}

async function hardDeleteDocument(documentId: string) {
  const doc = await prisma.document.findUnique({
    where: { id: documentId },
    select: { filePath: true, previousFilePath: true, versions: { select: { filePath: true } } },
  });
  if (!doc) return;
  const filePaths = collectDocumentPaths(doc);
  await prisma.document.delete({ where: { id: documentId } });
  for (const filePath of filePaths) await unlinkUpload(filePath);
}

async function hardDeleteInvoice(invoiceId: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, status: true, paidAmount: true },
  });
  if (!invoice) return;
  if (isPaidInvoice(invoice)) throw new TrashDeleteError("Нельзя удалить: документ оплачен");
  await prisma.invoice.delete({ where: { id: invoiceId } });
}

async function hardDeleteFuel(operationId: string) {
  const files = await prisma.fuelOperationFile.findMany({
    where: { operationId },
    select: { filePath: true },
  });
  await prisma.fuelRefuel.delete({ where: { id: operationId } });
  for (const file of files) await unlinkUpload(file.filePath);
}

async function hardDeleteTrashEntity(type: TrashEntityType, id: string) {
  if (type === "order") {
    await hardDeleteOrder(id);
    return;
  }
  if (type === "document") {
    await hardDeleteDocument(id);
    return;
  }
  if (type === "invoice") {
    await hardDeleteInvoice(id);
    return;
  }
  await hardDeleteFuel(id);
}

function markedAtFromLog(
  logs: Map<string, { createdAt: Date }>,
  id: string,
  fallback?: Date | null
) {
  return logs.get(id)?.createdAt || fallback || null;
}

async function purgeOne(
  type: TrashEntityType,
  id: string,
  companyId: string,
  name: string,
  dryRun: boolean,
  counters: PurgeCounters
) {
  if (dryRun) {
    counters.deleted += 1;
    return;
  }
  try {
    await hardDeleteTrashEntity(type, id);
    await logTrashAction({
      companyId,
      action: "trash_auto_purge",
      entityType: type,
      entityId: id,
      summary: `Система окончательно удалила «${name}» по истечении срока хранения`,
      payload: { name, retentionDays: trashRetentionDays() },
    });
    counters.deleted += 1;
  } catch (error) {
    if (error instanceof TrashDeleteError) {
      counters.skipped += 1;
      return;
    }
    counters.errors += 1;
    console.error(`[trash-purge] ${type}:${id}`, error);
  }
}

let purgeRunning = false;

export async function purgeExpiredTrash(options?: { dryRun?: boolean }): Promise<TrashPurgeResult> {
  const dryRun = Boolean(options?.dryRun);
  const retentionDays = trashRetentionDays();
  const cutoff = trashPurgeCutoff();
  const byType = emptyPurgeCounters();
  const result = (): TrashPurgeResult => ({
    cutoff: cutoff.toISOString(),
    retentionDays,
    dryRun,
    deleted: Object.values(byType).reduce((sum, row) => sum + row.deleted, 0),
    skipped: Object.values(byType).reduce((sum, row) => sum + row.skipped, 0),
    errors: Object.values(byType).reduce((sum, row) => sum + row.errors, 0),
    byType,
  });

  if (purgeRunning && !dryRun) {
    return { ...result(), skipped: 1 };
  }
  if (!dryRun) purgeRunning = true;

  try {
    const [expiredOrders, undatedOrders, expiredDocuments, undatedDocuments, expiredInvoices, undatedInvoices, fuel] =
      await Promise.all([
        prisma.order.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: { lte: cutoff } },
          select: {
            id: true,
            orderNumber: true,
            deletionRequestedAt: true,
            ownerCarrierCompanyId: true,
            shipperCompanyId: true,
          },
          take: TRASH_PURGE_BATCH,
        }),
        prisma.order.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: null },
          select: {
            id: true,
            orderNumber: true,
            deletionRequestedAt: true,
            ownerCarrierCompanyId: true,
            shipperCompanyId: true,
          },
          take: 40,
        }),
        prisma.document.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: { lte: cutoff } },
          select: {
            id: true,
            documentNumber: true,
            title: true,
            fileName: true,
            deletionRequestedAt: true,
            trip: { select: { carrierCompanyId: true } },
            uploadedBy: { select: { companyId: true } },
          },
          take: TRASH_PURGE_BATCH,
        }),
        prisma.document.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: null },
          select: {
            id: true,
            documentNumber: true,
            title: true,
            fileName: true,
            deletionRequestedAt: true,
            trip: { select: { carrierCompanyId: true } },
            uploadedBy: { select: { companyId: true } },
          },
          take: 40,
        }),
        prisma.invoice.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: { lte: cutoff } },
          select: {
            id: true,
            invoiceNumber: true,
            companyId: true,
            deletionRequestedAt: true,
            status: true,
            paidAmount: true,
          },
          take: TRASH_PURGE_BATCH,
        }),
        prisma.invoice.findMany({
          where: { markedForDeletion: true, deletionRequestedAt: null },
          select: {
            id: true,
            invoiceNumber: true,
            companyId: true,
            deletionRequestedAt: true,
            status: true,
            paidAmount: true,
          },
          take: 40,
        }),
        prisma.fuelRefuel.findMany({
          where: { markedForDeletion: true },
          select: { id: true, companyId: true, volumeLiters: true, flags: true, updatedAt: true },
          take: TRASH_PURGE_BATCH,
        }),
      ]);

    const byId = <T extends { id: string }>(primary: T[], extra: T[]) => {
      const seen = new Set(primary.map((row) => row.id));
      return [...primary, ...extra.filter((row) => !seen.has(row.id))];
    };
    const orders = byId(expiredOrders, undatedOrders);
    const documents = byId(expiredDocuments, undatedDocuments);
    const invoices = byId(expiredInvoices, undatedInvoices);

    const markLogs = await loadMarkLogs([
      ...orders.map((row) => row.id),
      ...documents.map((row) => row.id),
      ...invoices.map((row) => row.id),
      ...fuel.map((row) => row.id),
    ]);

    for (const order of orders) {
      const markedAt = markedAtFromLog(markLogs, order.id, order.deletionRequestedAt);
      if (!markedAt || markedAt > cutoff) {
        if (!markedAt) byType.order.skipped += 1;
        continue;
      }
      await purgeOne(
        "order",
        order.id,
        order.ownerCarrierCompanyId || order.shipperCompanyId,
        order.orderNumber,
        dryRun,
        byType.order
      );
    }

    for (const doc of documents) {
      const markedAt = markedAtFromLog(markLogs, doc.id, doc.deletionRequestedAt);
      if (!markedAt || markedAt > cutoff) {
        if (!markedAt) byType.document.skipped += 1;
        continue;
      }
      await purgeOne(
        "document",
        doc.id,
        doc.trip?.carrierCompanyId || doc.uploadedBy.companyId,
        doc.documentNumber || doc.title || doc.fileName,
        dryRun,
        byType.document
      );
    }

    for (const invoice of invoices) {
      const markedAt = markedAtFromLog(markLogs, invoice.id, invoice.deletionRequestedAt);
      if (!markedAt || markedAt > cutoff) {
        if (!markedAt) byType.invoice.skipped += 1;
        continue;
      }
      if (isPaidInvoice(invoice)) {
        byType.invoice.skipped += 1;
        continue;
      }
      await purgeOne("invoice", invoice.id, invoice.companyId, invoice.invoiceNumber, dryRun, byType.invoice);
    }

    for (const row of fuel) {
      const flags = flagsOf(row.flags);
      const deletedAtRaw = text(flags.deletedAt);
      const fromFlags = deletedAtRaw ? new Date(deletedAtRaw) : null;
      const markedAt = markedAtFromLog(markLogs, row.id, fromFlags && !Number.isNaN(fromFlags.getTime()) ? fromFlags : null);
      if (!markedAt || markedAt > cutoff) {
        if (!markedAt) byType.fuel_refuel.skipped += 1;
        continue;
      }
      await purgeOne("fuel_refuel", row.id, row.companyId, `Заправка ${row.volumeLiters} л`, dryRun, byType.fuel_refuel);
    }

    return result();
  } finally {
    if (!dryRun) purgeRunning = false;
  }
}
