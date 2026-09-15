import prisma from "@/lib/prisma";
import {
  AVTODOR_CATALOG_RATES,
  AVTODOR_CATALOG_SOURCE_URL,
  AVTODOR_VEHICLE_CATEGORY,
} from "./avtodor";

const PLATON_SEED_ID = "platon-2026-03";

/** Если таблицы пустые — заполняем опубликованные тарифы (идемпотентно). */
export async function ensureRouteCostTariffsSeeded() {
  const [platonCount, tollCount] = await Promise.all([
    prisma.platonTariff.count(),
    prisma.tollRate.count(),
  ]);

  if (platonCount === 0) {
    await prisma.platonTariff.create({
      data: {
        id: PLATON_SEED_ID,
        ratePerKm: 5.19,
        validFrom: new Date("2026-03-01T00:00:00.000Z"),
        validTo: new Date("2027-01-31T00:00:00.000Z"),
        sourceUrl: "https://platon.ru",
        status: "PUBLISHED",
        note: "Официальный тариф Платона на 01.03.2026–31.01.2027",
      },
    });
  }

  if (tollCount === 0) {
    const rows = AVTODOR_CATALOG_RATES.flatMap((row) => {
      const base = {
        operatorCode: row.operatorCode,
        roadRef: row.roadRef,
        roadName: row.roadName,
        scheme: "CLOSED_ENTRY_EXIT",
        vehicleCategory: AVTODOR_VEHICLE_CATEGORY,
        dayType: "ANY",
        paymentMethod: "BASE",
        priceRub: row.priceRub,
        validFrom: new Date(`${row.validFrom}T00:00:00.000Z`),
        sourceUrl: AVTODOR_CATALOG_SOURCE_URL,
        status: "PUBLISHED",
      };
      return [
        {
          id: `toll-${row.roadRef}-${row.entryCode}-${row.exitCode}-iv`.toLowerCase(),
          ...base,
          entryCode: row.entryCode,
          exitCode: row.exitCode,
          direction: "BOTH",
        },
        {
          id: `toll-${row.roadRef}-${row.exitCode}-${row.entryCode}-iv`.toLowerCase(),
          ...base,
          entryCode: row.exitCode,
          exitCode: row.entryCode,
          direction: "BOTH",
        },
      ];
    });

    await prisma.tollRate.createMany({ data: rows, skipDuplicates: true });
  }
}
