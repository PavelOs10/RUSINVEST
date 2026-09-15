import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  PORT_PASS_OBJECT_TYPES,
  PORT_PASS_READ_ROLES,
  PORT_PASS_TYPES,
  PORT_PASS_WRITE_ROLES,
  catalogPrice,
  docsNeedAttention,
  objectsForPassType,
} from "@/lib/port-pass-options";
import {
  PASS_INCLUDE,
  authorRoleLabel,
  canWritePass,
  checkRequiredDocs,
  companyPassWhere,
  findDuplicatePass,
  generatePassNumber,
  kpiForCompany,
  notifyAdmins,
  objectLabelFromParts,
  passListFilters,
  resolvePassScope,
  serializePass,
} from "@/lib/port-pass-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...PORT_PASS_READ_ROLES] as UserRole[]);
    const url = new URL(request.url);
    const adminAll = session.role === "admin" && url.searchParams.get("admin") === "1";
    const needsDocsOnly = url.searchParams.get("needsDocs") === "1";

    const base = await companyPassWhere(session, adminAll);
    const filters = passListFilters(url.searchParams);
    const where: Prisma.PortPassWhereInput = Object.keys(filters).length ? { AND: [base, filters] } : base;

    const [passes, kpi] = await Promise.all([
      prisma.portPass.findMany({ where, include: PASS_INCLUDE, orderBy: { createdAt: "desc" } }),
      kpiForCompany(base),
    ]);

    let serialized = await Promise.all(
      passes.map(async (p) => {
        const docs = await checkRequiredDocs({
          passType: p.passType,
          objectType: p.objectType,
          driverId: p.driverId,
          vehicleId: p.vehicleId,
          trailerId: p.trailerId,
          extraFiles: Array.isArray(p.filesJson) ? (p.filesJson as never) : [],
        });
        return serializePass(p, { docs });
      })
    );
    if (needsDocsOnly) serialized = serialized.filter((p) => docsNeedAttention(p.docs || []));

    return apiSuccess({ passes: serialized, kpi });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...PORT_PASS_WRITE_ROLES] as UserRole[]);
    if (!canWritePass(session)) return apiError("Нет прав", 403);
    const body = await request.json();
    const scope = await resolvePassScope(session);

    const passType = String(body.passType || "");
    const objectType = String(body.objectType || "");
    if (!PORT_PASS_TYPES.some((t) => t.value === passType)) return apiError("Укажите тип пропуска");
    if (!PORT_PASS_OBJECT_TYPES.some((t) => t.value === objectType)) return apiError("Укажите состав заявки");
    if (!body.validFrom || !body.validTo) return apiError("Укажите срок действия");
    const validFrom = new Date(body.validFrom);
    const validTo = new Date(body.validTo);
    if (Number.isNaN(validFrom.getTime()) || Number.isNaN(validTo.getTime()) || validTo < validFrom) {
      return apiError("Некорректный период действия");
    }

    const portObject = body.portObject ? String(body.portObject) : null;
    if (portObject && !objectsForPassType(passType).some((o) => o.value === portObject)) {
      return apiError("Неизвестный объект доступа");
    }

    let driverId: string | null = body.driverId || null;
    let vehicleId: string | null = body.vehicleId || null;
    let trailerId: string | null = body.trailerId || null;
    const tripId: string | null = body.tripId || null;

    if (scope.isDriver) {
      driverId = scope.driverId;
      if (vehicleId && vehicleId !== scope.assignedVehicleId) return apiError("Можно оформить пропуск только на свою сцепку");
      if (!vehicleId) vehicleId = scope.assignedVehicleId;
    }

    if (objectType === "driver" && !driverId) return apiError("Выберите водителя");
    if (objectType === "vehicle" && !vehicleId) return apiError("Выберите ТС");
    if ((objectType === "driver_vehicle" || objectType === "truck_trailer") && (!driverId || !vehicleId)) {
      return apiError("Укажите водителя и ТС");
    }
    if (objectType === "truck_trailer" && !trailerId) return apiError("Выберите прицеп");

    if (driverId) {
      const d = await prisma.driver.findFirst({ where: { id: driverId, companyId: session.companyId } });
      if (!d) return apiError("Водитель не найден");
    }
    if (vehicleId) {
      const v = await prisma.vehicle.findFirst({
        where: { id: vehicleId, companyId: session.companyId },
        include: { assignedTrailer: true, driver: true },
      });
      if (!v) return apiError("ТС не найдено");
      if (!trailerId && v.assignedTrailerId) trailerId = v.assignedTrailerId;
    }
    if (trailerId) {
      const t = await prisma.vehicle.findFirst({ where: { id: trailerId, companyId: session.companyId } });
      if (!t) return apiError("Прицеп не найден");
    }
    if (tripId) {
      const trip = await prisma.trip.findFirst({ where: { id: tripId, carrierCompanyId: session.companyId } });
      if (!trip) return apiError("Рейс не найден");
    }

    const duplicate = await findDuplicatePass({
      companyId: session.companyId,
      passType,
      portObject,
      driverId,
      vehicleId,
      trailerId,
      validFrom,
      validTo,
    });
    if (duplicate && !body.confirmDuplicate) {
      return apiError("Похожий действующий пропуск уже есть. Подтвердите создание, если это не дубль.", 409, {
        duplicate,
      });
    }

    const extraFiles = Array.isArray(body.filesJson) ? body.filesJson : [];
    const docs = await checkRequiredDocs({ passType, objectType, driverId, vehicleId, trailerId, extraFiles });
    const missing = docs.filter((d) => !d.ready);
    const asDraft = body.status === "draft";
    let initialStatus = asDraft ? "draft" : missing.length ? "needs_docs" : "in_progress";

    const knownPrice = catalogPrice(passType, portObject);
    const amountRaw = body.amount;
    const amount =
      amountRaw === "" || amountRaw == null
        ? knownPrice != null
          ? new Prisma.Decimal(knownPrice)
          : null
        : new Prisma.Decimal(Number(amountRaw));

    const driver = driverId ? await prisma.driver.findFirst({ where: { id: driverId } }) : null;
    const vehicle = vehicleId ? await prisma.vehicle.findFirst({ where: { id: vehicleId } }) : null;
    const objectLabel = objectLabelFromParts({
      passType,
      portObject,
      customObject: body.objectLabel,
      driverName: driver?.fullName,
      plate: vehicle?.truckNumber,
    });

    let passNumber = await generatePassNumber();
    for (let i = 0; i < 5; i++) {
      const clash = await prisma.portPass.findUnique({ where: { passNumber } });
      if (!clash) break;
      passNumber = await generatePassNumber();
    }

    const pass = await prisma.portPass.create({
      data: {
        companyId: session.companyId,
        passNumber,
        passType,
        portObject,
        objectType,
        driverId,
        vehicleId,
        trailerId,
        tripId,
        objectLabel,
        validFrom,
        validTo,
        amount,
        paymentStatus: "unpaid",
        status: initialStatus,
        repeatedFromId: body.repeatedFromId || null,
        filesJson: extraFiles.length ? extraFiles : undefined,
        docsSnapshotJson: docs,
        statusLog: {
          create: {
            status: initialStatus,
            event: asDraft ? "Черновик сохранён" : missing.length ? "Заявка создана — не хватает документов" : "Заявка создана",
            createdBy: session.fullName || session.email,
          },
        },
        ...(body.comment
          ? {
              comments: {
                create: {
                  authorName: session.fullName || session.email,
                  authorRole: authorRoleLabel(session.role),
                  text: String(body.comment),
                },
              },
            }
          : {}),
      },
      include: PASS_INCLUDE,
    });

    await notifyAdmins({
      type: "port_pass_created",
      title: `Новая заявка на пропуск ${pass.passNumber}`,
      body: `${pass.company.companyName}: ${objectLabel}`,
      link: `/admin/port-passes?id=${pass.id}`,
    });

    return apiSuccess({ pass: serializePass(pass, { docs, duplicateOf: duplicate }) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
