import { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";

export function userSelect() {
  return {
    id: true,
    email: true,
    fullName: true,
    phone: true,
    role: true,
    staffRole: true,
    status: true,
    companyId: true,
    emailVerified: true,
    emailVerifiedAt: true,
    createdAt: true,
    lastLoginAt: true,
    totpEnabled: true,
    canOverrideTripResources: true,
    canCreateOrders: true,
    canManageFinance: true,
    canViewFinance: true,
    ownOrdersOnly: true,
    permissionOverrides: true,
    customRoleLabel: true,
    department: true,
    company: { select: { companyName: true, companyType: true, status: true } },
  };
}

export async function syncDriverRecord(user: {
  fullName: string;
  phone: string;
  companyId: string;
  role: UserRole;
}) {
  if (user.role !== "driver_light") return;

  const existing = await prisma.driver.findFirst({
    where: { companyId: user.companyId, phone: user.phone },
  });

  if (existing) {
    await prisma.driver.update({
      where: { id: existing.id },
      data: { fullName: user.fullName, status: "active" },
    });
    return;
  }

  await prisma.driver.create({
    data: {
      companyId: user.companyId,
      fullName: user.fullName,
      phone: user.phone,
    },
  });
}

export async function removeDriverRecord(companyId: string, phone: string) {
  const driver = await prisma.driver.findFirst({ where: { companyId, phone } });
  if (!driver) return;

  const activeTrips = await prisma.trip.count({
    where: {
      assignedDriverId: driver.id,
      status: { not: "completed" },
    },
  });

  if (activeTrips > 0) {
    throw new Error("У водителя есть активные рейсы");
  }

  await prisma.driver.delete({ where: { id: driver.id } });
}
