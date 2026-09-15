import prisma from "@/lib/prisma";

export async function deleteCompanyById(companyId: string) {
  const company = await prisma.company.findUnique({
    where: { id: companyId },
    include: {
      users: { select: { id: true } },
      _count: {
        select: {
          shipperOrders: true,
          carrierTrips: true,
          carrierOwnOrders: true,
          vehicles: true,
          drivers: true,
          invoices: true,
        },
      },
    },
  });

  if (!company) {
    throw new Error("Компания не найдена");
  }
  if (company.companyType === "platform_operator") {
    throw new Error("Нельзя удалить компанию оператора платформы");
  }

  const { _count: counts } = company;
  if (counts.shipperOrders > 0) {
    throw new Error("Нельзя удалить: у компании есть заявки как у заказчика");
  }
  if (counts.carrierTrips > 0 || counts.carrierOwnOrders > 0) {
    throw new Error("Нельзя удалить: у компании есть рейсы или заявки перевозчика");
  }
  if (counts.invoices > 0) {
    throw new Error("Нельзя удалить: у компании есть счета");
  }

  const userIds = company.users.map((user) => user.id);
  if (userIds.length > 0) {
    const [ordersCount, tripsCount, documentsCount] = await Promise.all([
      prisma.order.count({ where: { createdByUserId: { in: userIds } } }),
      prisma.trip.count({ where: { dispatcherId: { in: userIds } } }),
      prisma.document.count({
        where: {
          OR: [{ uploadedByUserId: { in: userIds } }, { reviewedByUserId: { in: userIds } }],
        },
      }),
    ]);

    if (ordersCount > 0 || tripsCount > 0 || documentsCount > 0) {
      throw new Error("Нельзя удалить: у пользователей компании есть связанные заявки, рейсы или документы");
    }
  }

  const vehicleIds = (
    await prisma.vehicle.findMany({
      where: { companyId },
      select: { id: true },
    })
  ).map((vehicle) => vehicle.id);

  const driverIds = (
    await prisma.driver.findMany({
      where: { companyId },
      select: { id: true },
    })
  ).map((driver) => driver.id);

  const tripIds = (
    await prisma.trip.findMany({
      where: {
        OR: [
          { carrierCompanyId: companyId },
          { assignedVehicleId: { in: vehicleIds } },
          { assignedDriverId: { in: driverIds } },
        ],
      },
      select: { id: true },
    })
  ).map((trip) => trip.id);

  await prisma.$transaction(async (tx) => {
    if (tripIds.length > 0) {
      await tx.tripMoneyAudit.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.tripMoneyPayment.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.tripMoneyRequest.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.tripMoneyLimit.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.backhaulSuggestion.deleteMany({
        where: {
          OR: [{ baseTripId: { in: tripIds } }, { candidateTripId: { in: tripIds } }],
        },
      });
      await tx.financeRecord.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.document.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.tripEvent.deleteMany({ where: { tripId: { in: tripIds } } });
      await tx.trip.deleteMany({ where: { id: { in: tripIds } } });
    }

    await tx.document.deleteMany({
      where: {
        OR: [
          { entityType: "company", entityId: companyId },
          { entityType: "vehicle", entityId: { in: vehicleIds } },
        ],
      },
    });

    await tx.emptyEquipmentInstruction.deleteMany({ where: { companyId } });
    await tx.reconciliationActEvent.deleteMany({ where: { act: { companyId } } });
    await tx.reconciliationDiscrepancy.deleteMany({ where: { act: { companyId } } });
    await tx.reconciliationActLine.deleteMany({ where: { act: { companyId } } });
    await tx.reconciliationRequest.deleteMany({ where: { companyId } });
    await tx.platformContract.deleteMany({ where: { companyId } });

    await tx.vehicle.updateMany({
      where: { companyId },
      data: { assignedTrailerId: null, driverId: null },
    });
    await tx.driver.updateMany({
      where: { companyId },
      data: { assignedVehicleId: null },
    });

    if (driverIds.length > 0) {
      await tx.driverPhone.deleteMany({ where: { driverId: { in: driverIds } } });
      await tx.driverIdentityDocument.deleteMany({ where: { driverId: { in: driverIds } } });
      await tx.driver.deleteMany({ where: { id: { in: driverIds } } });
    }

    if (vehicleIds.length > 0) {
      await tx.vehicle.deleteMany({ where: { id: { in: vehicleIds } } });
    }

    if (userIds.length > 0) {
      await tx.user.deleteMany({ where: { id: { in: userIds } } });
    }

    await tx.company.delete({ where: { id: companyId } });
  });
}
