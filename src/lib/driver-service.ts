import type { Prisma, PrismaClient } from "@prisma/client";

type DbClient = PrismaClient | Prisma.TransactionClient;
import {
  buildDriverFullName,
  extractLicenseNumber,
  type DriverIdentityDocInput,
  type DriverPhoneInput,
} from "@/lib/driver-options";

export type DriverPayload = {
  lastName: string;
  firstName: string;
  middleName?: string;
  birthDate?: string | null;
  inn?: string | null;
  citizenship?: string | null;
  snils?: string | null;
  status?: string;
  rating?: number | null;
  licenseCategories?: string[];
  drivingExperienceYears?: number | null;
  phones: DriverPhoneInput[];
  identityDocuments: DriverIdentityDocInput[];
  assignedVehicleId?: string | null;
  currentLocation?: string | null;
  notes?: string | null;
};

function parseDate(value?: string | null) {
  if (!value?.trim()) return null;
  return new Date(value);
}

export function buildDriverCoreData(payload: DriverPayload) {
  const fullName = buildDriverFullName(payload) || "Без имени";
  const primaryPhone = payload.phones.find((p) => p.phone.trim())?.phone.trim() || "";
  const licenseNumber = extractLicenseNumber(payload.identityDocuments);

  return {
    lastName: payload.lastName.trim(),
    firstName: payload.firstName.trim(),
    middleName: payload.middleName?.trim() || null,
    fullName,
    phone: primaryPhone,
    birthDate: parseDate(payload.birthDate),
    inn: payload.inn?.trim() || null,
    citizenship: payload.citizenship?.trim() || null,
    snils: payload.snils?.trim() || null,
    licenseNumber,
    licenseCategories: payload.licenseCategories?.filter(Boolean) || [],
    drivingExperienceYears:
      payload.drivingExperienceYears != null && payload.drivingExperienceYears !== ("" as unknown)
        ? Number(payload.drivingExperienceYears)
        : null,
    status: (payload.status as import("@prisma/client").DriverStatus) || "active",
    rating: payload.rating != null ? Number(payload.rating) : null,
    assignedVehicleId: payload.assignedVehicleId || null,
    currentLocation: payload.currentLocation?.trim() || null,
    notes: payload.notes?.trim() || null,
  };
}

export async function replaceDriverPhones(
  prisma: DbClient,
  driverId: string,
  phones: DriverPhoneInput[]
) {
  await prisma.driverPhone.deleteMany({ where: { driverId } });
  const valid = phones.map((p) => p.phone.trim()).filter(Boolean);
  if (!valid.length) return;
  await prisma.driverPhone.createMany({
    data: valid.map((phone, index) => ({
      driverId,
      phone,
      label: phones[index]?.label?.trim() || null,
      sortOrder: index,
    })),
  });
}

export async function replaceDriverIdentityDocuments(
  prisma: DbClient,
  driverId: string,
  documents: DriverIdentityDocInput[]
) {
  await prisma.driverIdentityDocument.deleteMany({ where: { driverId } });
  const valid = documents.filter((d) => d.number.trim());
  if (!valid.length) return;

  let primarySet = valid.some((d) => d.isPrimary);
  await prisma.driverIdentityDocument.createMany({
    data: valid.map((doc, index) => ({
      driverId,
      documentType: doc.documentType,
      series: doc.series?.trim() || null,
      number: doc.number.trim(),
      divisionCode: doc.divisionCode?.trim() || null,
      issueDate: parseDate(doc.issueDate),
      expiryDate: parseDate(doc.expiryDate),
      issuedBy: doc.issuedBy?.trim() || null,
      registrationAddress: doc.registrationAddress?.trim() || null,
      isPrimary: doc.isPrimary || (!primarySet && index === 0),
      sortOrder: index,
    })),
  });
}

export async function syncDriverVehicle(
  prisma: DbClient,
  companyId: string,
  driverId: string,
  assignedVehicleId: string | null
) {
  await prisma.vehicle.updateMany({
    where: { companyId, driverId },
    data: { driverId: null },
  });

  if (assignedVehicleId) {
    await prisma.driver.updateMany({
      where: {
        companyId,
        assignedVehicleId,
        NOT: { id: driverId },
      },
      data: { assignedVehicleId: null },
    });
    await prisma.vehicle.updateMany({
      where: { companyId, id: assignedVehicleId },
      data: { driverId: null },
    });
    await prisma.vehicle.update({
      where: { id: assignedVehicleId },
      data: { driverId },
    });
  }
}

export const driverDetailInclude = {
  vehicle: { select: { id: true, displayName: true, truckNumber: true, makeModel: true, assignedTrailerId: true } },
  assignedVehicle: {
    select: {
      id: true,
      displayName: true,
      truckNumber: true,
      makeModel: true,
      assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true, displayName: true } },
    },
  },
  phones: { orderBy: { sortOrder: "asc" as const } },
  identityDocuments: { orderBy: { sortOrder: "asc" as const } },
};
