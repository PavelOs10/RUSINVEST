import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  EPD_OPERATOR_NAME,
  EpdOperatorError,
  epdProvider,
  extractEpdExternalId,
  getEpdOperatorStatus,
} from "@/lib/kontur-epd";
import {
  EPD_KIT_ITEMS,
  asEpdDocumentStatus,
  normalizeEpdDocumentKind,
  type EpdDocumentStatus,
} from "@/lib/epd-options";
import { lookupCompanyByInn } from "@/lib/kontur-focus";
import {
  ETRN_MAPPING_VERSION,
  etrnRulesetReadiness,
  forwarderDocumentsAllowed,
  parseEtrnParticipants,
} from "@/lib/etrn-ruleset";
import type { UserRole } from "@prisma/client";

const EPD_ROLES = ["carrier_owner", "admin", "dispatcher"] as UserRole[];
const PICKUP_TYPES = ["port_issue", "loading", "empty_pickup"];
const DROPOFF_TYPES = ["unloading", "port_drop", "empty_return"];

const epdInclude = {
  events: { orderBy: { createdAt: "desc" as const } },
} as const;

async function loadTrip(tripId: string) {
  return prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      order: {
        select: {
          id: true,
          orderNumber: true,
          carrierInternalNumber: true,
          externalCustomerName: true,
          externalCustomerInn: true,
          cargoName: true,
          dropoffCity: true,
          dropoffAddress: true,
          dropoffContactName: true,
          pickupCity: true,
          pickupAddress: true,
          transportParticipants: true,
          etrnMappingVersion: true,
          carrierCustomer: { select: { name: true, inn: true, kpp: true, address: true } },
          routePoints: { select: { pointType: true, city: true, address: true, cargoName: true } },
        },
      },
      carrierCompany: { select: { companyName: true, inn: true, address: true } },
      assignedDriver: { select: { fullName: true, inn: true, licenseNumber: true } },
      assignedVehicle: {
        select: {
          truckNumber: true,
          displayName: true,
          makeModel: true,
          vin: true,
          assignedTrailer: { select: { vin: true, trailerNumber: true, truckNumber: true, displayName: true, makeModel: true } },
        },
      },
      documents: {
        select: {
          id: true,
          documentType: true,
          title: true,
          fileName: true,
          documentNumber: true,
          uploadedAt: true,
          actions: {
            orderBy: { createdAt: "desc" },
            select: {
              id: true,
              action: true,
              comment: true,
              createdAt: true,
              actor: { select: { fullName: true } },
            },
          },
        },
      },
      epdDocuments: {
        include: epdInclude,
        orderBy: { createdAt: "desc" },
      },
    },
  });
}

type LoadedTrip = NonNullable<Awaited<ReturnType<typeof loadTrip>>>;

function vehicleLabel(v?: { makeModel?: string | null; displayName?: string | null; truckNumber?: string | null; trailerNumber?: string | null } | null) {
  if (!v) return "";
  return [v.makeModel || v.displayName, v.trailerNumber || v.truckNumber].filter(Boolean).join(" ");
}

function tripReadiness(trip: LoadedTrip) {
  const participants = parseEtrnParticipants(trip.order.transportParticipants);
  const points = trip.order.routePoints || [];
  const trailer = trip.assignedVehicle?.assignedTrailer;
  return etrnRulesetReadiness({
    participants,
    customerName: trip.order.carrierCustomer?.name || trip.order.externalCustomerName,
    carrierName: trip.carrierCompany?.companyName,
    carrierInn: trip.carrierCompany?.inn,
    driverName: trip.assignedDriver?.fullName,
    driverInn: trip.assignedDriver?.inn,
    driverLicense: trip.assignedDriver?.licenseNumber,
    truckLabel: vehicleLabel(trip.assignedVehicle),
    truckVin: trip.assignedVehicle?.vin,
    trailerLabel: vehicleLabel(trailer),
    trailerVin: trailer?.vin,
    cargoName: trip.order.cargoName || points.find((p) => p.cargoName)?.cargoName,
    hasPickup:
      points.some((p) => PICKUP_TYPES.includes(p.pointType) && (p.city || p.address)) || Boolean(trip.order.pickupCity),
    hasDropoff:
      points.some((p) => DROPOFF_TYPES.includes(p.pointType) && (p.city || p.address)) || Boolean(trip.order.dropoffCity),
  });
}

function kitForTrip(trip: LoadedTrip) {
  const participants = parseEtrnParticipants(trip.order.transportParticipants);
  const allowed = forwarderDocumentsAllowed(participants);
  const stored = trip.epdDocuments || [];
  const docs = trip.documents;
  return EPD_KIT_ITEMS.filter((item) => {
    if (item.value === "forwarder_order") return allowed.orderToForwarder;
    if (item.value === "forwarder_receipt") return allowed.forwarderReceipt;
    if (item.value === "warehouse_receipt") return allowed.warehouseReceipt;
    return true;
  }).map((item) => {
    const paperDocs = docs.filter((d) => item.paperDocTypes.includes(d.documentType));
    const versions = stored.filter((d) => d.documentKind === item.value);
    const latest = versions[0];
    const status: EpdDocumentStatus = latest
      ? asEpdDocumentStatus(latest.status, "draft")
      : paperDocs.length
        ? "paper"
        : "not_created";
    return {
      value: item.value,
      label: item.label,
      description: item.description,
      status,
      externalId: latest?.externalId || null,
      mappingVersion: latest?.mappingVersion || null,
      operatorName: latest?.operatorName || null,
      versions: versions.map((d) => ({
        id: d.id,
        status: d.status,
        externalId: d.externalId,
        mappingVersion: d.mappingVersion,
        createdAt: d.createdAt,
        sentAt: d.sentAt,
        signedAt: d.signedAt,
      })),
      paperDocuments: paperDocs.map((d) => ({
        id: d.id,
        documentType: d.documentType,
        title: d.title || d.fileName,
        documentNumber: d.documentNumber,
        uploadedAt: d.uploadedAt,
      })),
    };
  });
}

function kindAllowed(kind: string, trip: LoadedTrip) {
  const allowed = forwarderDocumentsAllowed(parseEtrnParticipants(trip.order.transportParticipants));
  if (kind === "forwarder_order") return allowed.orderToForwarder;
  if (kind === "forwarder_receipt") return allowed.forwarderReceipt;
  if (kind === "warehouse_receipt") return allowed.warehouseReceipt;
  if (kind === "e_order" || kind === "etrn") return true;
  return false;
}

function serializeEpdDocuments(trip: LoadedTrip) {
  return (trip.epdDocuments || []).map((d) => ({
    id: d.id,
    documentKind: d.documentKind,
    status: d.status,
    mappingVersion: d.mappingVersion,
    operatorName: d.operatorName,
    externalId: d.externalId,
    errorCode: d.errorCode,
    errorText: d.errorText,
    createdAt: d.createdAt,
    sentAt: d.sentAt,
    signedAt: d.signedAt,
    events: d.events.map((e) => ({
      id: e.id,
      action: e.action,
      message: e.message,
      actorName: e.actorName,
      createdAt: e.createdAt,
    })),
  }));
}

function epdHttpStatus(error: EpdOperatorError) {
  return error.code === "not_configured" ? 503 : 502;
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(EPD_ROLES);
    const tripId = request.nextUrl.searchParams.get("tripId");
    const operator = getEpdOperatorStatus();

    if (!tripId) return apiSuccess({ operator, focusConfigured: Boolean(process.env.KONTUR_FOCUS_API_KEY) });

    const trip = await loadTrip(tripId);
    if (!trip) return apiError("Рейс не найден", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Нет доступа", 403);
    }

    const kit = kitForTrip(trip);
    const attorneys = trip.documents
      .filter((d) => d.documentType === "power_of_attorney")
      .map((d) => ({
        id: d.id,
        title: d.title || d.fileName,
        documentNumber: d.documentNumber,
        uploadedAt: d.uploadedAt,
      }));

    const paperHistory = trip.documents.flatMap((d) =>
      d.actions.map((a) => ({
        id: a.id,
        at: a.createdAt,
        actor: a.actor?.fullName || "—",
        action: a.action,
        comment: a.comment,
        documentType: d.documentType,
        documentTitle: d.title || d.fileName,
        externalId: null as string | null,
      }))
    );
    const epdHistory = (trip.epdDocuments || []).flatMap((d) =>
      d.events.map((e) => ({
        id: e.id,
        at: e.createdAt,
        actor: e.actorName || "—",
        action: e.action,
        comment: e.message,
        documentType: d.documentKind,
        documentTitle: d.documentKind,
        externalId: d.externalId,
      }))
    );
    const history = [...paperHistory, ...epdHistory]
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 80);

    const customer = trip.order.carrierCustomer;
    const readiness = tripReadiness(trip);
    return apiSuccess({
      operator,
      focusConfigured: Boolean(process.env.KONTUR_FOCUS_API_KEY),
      order: {
        orderNumber: trip.order.carrierInternalNumber || trip.order.orderNumber,
        pickupCity: trip.order.pickupCity,
        pickupAddress: trip.order.pickupAddress,
        dropoffCity: trip.order.dropoffCity,
        dropoffAddress: trip.order.dropoffAddress,
        consigneeContact: trip.order.dropoffContactName,
      },
      carrier: {
        name: trip.carrierCompany?.companyName || "",
        inn: trip.carrierCompany?.inn || "",
        address: trip.carrierCompany?.address || "",
      },
      customer: {
        name: customer?.name || trip.order.externalCustomerName || "",
        inn: customer?.inn || trip.order.externalCustomerInn || "",
        kpp: customer?.kpp || "",
        address: customer?.address || "",
      },
      kit,
      attorneys,
      history,
      documents: serializeEpdDocuments(trip),
      readiness: { ready: readiness.ready, missing: readiness.missing, scenario: readiness.scenario },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(EPD_ROLES);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const action = String(body.action || "create_draft");
    const tripId = String(body.tripId || "");
    if (!tripId) return apiError("Не указан рейс");

    const trip = await loadTrip(tripId);
    if (!trip) return apiError("Рейс не найден", 404);
    if (session.role === "carrier_owner" && trip.carrierCompanyId !== session.companyId) {
      return apiError("Нет доступа", 403);
    }

    if (action === "lookup_requisites") {
      const inn = String(body.inn || "").replace(/\D/g, "");
      if (!inn) return apiError("Укажите ИНН участника");
      try {
        const company = await lookupCompanyByInn(inn);
        if (!company) return apiError("Реквизиты по ИНН не найдены", 404);
        return apiSuccess({ company });
      } catch (error) {
        return apiError(error instanceof Error ? error.message : "Контур.Фокус недоступен", 502);
      }
    }

    const documentKind = normalizeEpdDocumentKind(String(body.documentKind || body.documentId || "etrn"));
    const readiness = tripReadiness(trip);

    if (action === "create_draft") {
      if (!kindAllowed(String(documentKind), trip)) {
        return apiError("Этот экспедиторский документ не формируется при текущем сценарии ЭТрН");
      }
      if (documentKind === "etrn" && !readiness.ready) {
        return NextResponse.json(
          { error: "Не хватает данных для формирования ЭТрН", missing: readiness.missing },
          { status: 400 }
        );
      }

      const payload = {
        documentKind: String(documentKind),
        mappingVersion: ETRN_MAPPING_VERSION,
        orderNumber: trip.order.carrierInternalNumber || trip.order.orderNumber,
        participants: Array.isArray(body.participants)
          ? (body.participants as EpdParticipantInput[]).map((p) => ({
              role: String(p?.role || ""),
              name: String(p?.name || ""),
              inn: String(p?.inn || ""),
            }))
          : [],
        driverName: String(body.driverName || trip.assignedDriver?.fullName || ""),
        vehicle: String(body.vehicle || vehicleLabel(trip.assignedVehicle)),
        trailer: String(body.trailer || vehicleLabel(trip.assignedVehicle?.assignedTrailer)),
        cargo: String(body.cargo || trip.order.cargoName || ""),
        containerNumber: String(body.containerNumber || ""),
        points: Array.isArray(body.points)
          ? (body.points as EpdPointInput[]).map((p) => ({
              role: String(p?.role || ""),
              address: String(p?.address || ""),
              plannedDate: String(p?.plannedDate || ""),
            }))
          : [],
      };

      try {
        const result = await epdProvider.createDocument(payload);
        const created = await prisma.epdDocument.create({
          data: {
            companyId: trip.carrierCompanyId,
            orderId: trip.orderId,
            tripId: trip.id,
            documentKind: String(documentKind),
            formatVersion: ETRN_MAPPING_VERSION,
            mappingVersion: ETRN_MAPPING_VERSION,
            status: "draft",
            operatorName: EPD_OPERATOR_NAME,
            externalId: extractEpdExternalId(result),
            payload: { request: payload, response: result } as Prisma.InputJsonValue,
            events: {
              create: {
                actorUserId: session.id,
                actorName: session.fullName,
                action: "created",
                message: "Черновик создан у оператора",
                payload: result as Prisma.InputJsonValue,
              },
            },
          },
          include: epdInclude,
        });
        return apiSuccess({ draft: result, document: created });
      } catch (error) {
        if (error instanceof EpdOperatorError) {
          return apiError(error.message, epdHttpStatus(error));
        }
        throw error;
      }
    }

    const target = await findEpdTarget(trip, body, String(documentKind));
    if (!target) return apiError("Документ ЭПД не найден", 404);
    if (!target.externalId) return apiError("У документа нет идентификатора оператора");

    if (action === "send") {
      if (!readiness.ready) {
        return NextResponse.json(
          { error: "Не хватает данных для отправки ЭТрН", missing: readiness.missing },
          { status: 400 }
        );
      }
      try {
        const result = await epdProvider.sendDocument(target.externalId);
        const updated = await appendEpdEvent(target.id, session, "sent", "Документ отправлен оператору", result, {
          status: "sent_to_operator",
          sentAt: new Date(),
        });
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) {
          await appendEpdEvent(target.id, session, "exchange_error", error.message, { code: error.code });
          return apiError(error.message, epdHttpStatus(error));
        }
        throw error;
      }
    }

    if (action === "status" || action === "get_status") {
      try {
        const result = await epdProvider.getStatus(target.externalId);
        const nextStatus = asEpdDocumentStatus(String(result.status || result.state || target.status), asEpdDocumentStatus(target.status));
        const updated = await appendEpdEvent(target.id, session, "status", "Статус получен от оператора", result, {
          status: nextStatus,
        });
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) return apiError(error.message, epdHttpStatus(error));
        throw error;
      }
    }

    if (action === "sign") {
      try {
        const result = await epdProvider.sign(target.externalId, (body.payload as Record<string, unknown>) || {});
        const updated = await appendEpdEvent(target.id, session, "signed", "Документ подписан", result, {
          status: "signed",
          signedAt: new Date(),
        });
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) return apiError(error.message, epdHttpStatus(error));
        throw error;
      }
    }

    if (action === "cancel") {
      try {
        const result = await epdProvider.cancel(target.externalId, String(body.reason || ""));
        const updated = await appendEpdEvent(target.id, session, "cancelled", "Документ аннулирован", result, {
          status: "revoked",
        });
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) return apiError(error.message, epdHttpStatus(error));
        throw error;
      }
    }

    if (action === "correct") {
      try {
        const result = await epdProvider.correct(target.externalId, (body.payload as Record<string, unknown>) || {});
        const updated = await appendEpdEvent(target.id, session, "corrected", "Отправлена корректировка", result);
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) return apiError(error.message, epdHttpStatus(error));
        throw error;
      }
    }

    if (action === "errors" || action === "get_errors") {
      try {
        const result = await epdProvider.getErrors(target.externalId);
        const updated = await appendEpdEvent(target.id, session, "errors", "Получены ошибки оператора", result);
        return apiSuccess({ result, document: updated });
      } catch (error) {
        if (error instanceof EpdOperatorError) return apiError(error.message, epdHttpStatus(error));
        throw error;
      }
    }

    return apiError("Неизвестное действие");
  } catch (error) {
    return handleApiError(error);
  }
}

async function findEpdTarget(trip: LoadedTrip, body: Record<string, unknown>, kind: string) {
  const id = String(body.documentId || body.epdDocumentId || "");
  if (id) {
    return (trip.epdDocuments || []).find((d) => d.id === id) || null;
  }
  const externalId = String(body.externalId || "");
  if (externalId) {
    return (trip.epdDocuments || []).find((d) => d.externalId === externalId) || null;
  }
  return (trip.epdDocuments || []).find((d) => d.documentKind === kind) || null;
}

async function appendEpdEvent(
  documentId: string,
  session: { id: string; fullName: string },
  action: string,
  message: string,
  payload: Record<string, unknown> | { code: string },
  patch?: Prisma.EpdDocumentUpdateInput
) {
  await prisma.epdDocumentEvent.create({
    data: {
      documentId,
      actorUserId: session.id,
      actorName: session.fullName,
      action,
      message,
      payload: payload as Prisma.InputJsonValue,
    },
  });
  return prisma.epdDocument.update({
    where: { id: documentId },
    data: patch || {},
    include: epdInclude,
  });
}

type EpdParticipantInput = { role?: unknown; name?: unknown; inn?: unknown };
type EpdPointInput = { role?: unknown; address?: unknown; plannedDate?: unknown };
