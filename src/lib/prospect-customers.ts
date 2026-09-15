import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import { maskInn, isValidInn } from "@/lib/formatters";
import { PROSPECT_FUNNEL_STAGES } from "@/lib/prospect-constants";

export { PROSPECT_FUNNEL_STAGES };

/**
 * Агрегация сигналов по ИНН без имён перевозчиков.
 * Оценка не выдаётся: нет утверждённой модели скоринга (раздел VI).
 */
export async function syncProspectsFromSignals() {
  const customers = await prisma.carrierCustomer.findMany({
    where: { inn: { not: "" } },
    select: { inn: true, name: true, city: true, kpp: true, companyId: true, _count: { select: { orders: true } } },
  });

  const byInn = new Map<
    string,
    { name: string; city: string | null; kpp: string | null; carriers: Set<string>; orders: number }
  >();

  for (const row of customers) {
    const inn = maskInn(row.inn) || row.inn.replace(/\D/g, "");
    if (!isValidInn(inn)) continue;
    const current = byInn.get(inn) || {
      name: row.name,
      city: row.city,
      kpp: row.kpp,
      carriers: new Set<string>(),
      orders: 0,
    };
    current.carriers.add(row.companyId);
    current.orders += row._count.orders;
    if (!current.city && row.city) current.city = row.city;
    byInn.set(inn, current);
  }

  const shippers = await prisma.company.findMany({
    where: { companyType: { in: ["shipper", "mixed"] }, inn: { not: null } },
    select: { id: true, inn: true, companyName: true, city: true, kpp: true, status: true },
  });

  for (const [inn, agg] of byInn) {
    const shipper = shippers.find((c) => c.inn === inn);
    const source = shipper ? "existing_shipper" : "inn_aggregate";
    const funnelStage = shipper?.status === "active" ? "converted" : undefined;
    await prisma.prospectCustomer.upsert({
      where: { inn },
      create: {
        inn,
        companyName: shipper?.companyName || agg.name,
        city: shipper?.city || agg.city,
        kpp: shipper?.kpp || agg.kpp,
        source,
        linkedCompanyId: shipper?.id ?? null,
        funnelStage: funnelStage || "new",
        externalOrderCount: agg.orders,
        sourceCarrierCount: agg.carriers.size,
        lastSignalAt: new Date(),
      },
      update: {
        companyName: shipper?.companyName || agg.name,
        city: shipper?.city || agg.city,
        kpp: shipper?.kpp || agg.kpp,
        source,
        linkedCompanyId: shipper?.id ?? null,
        ...(funnelStage ? { funnelStage } : {}),
        externalOrderCount: agg.orders,
        sourceCarrierCount: agg.carriers.size,
        lastSignalAt: new Date(),
      },
    });
  }

  for (const shipper of shippers) {
    const inn = shipper.inn ? maskInn(shipper.inn) || shipper.inn.replace(/\D/g, "") : "";
    if (!isValidInn(inn) || byInn.has(inn)) continue;
    await prisma.prospectCustomer.upsert({
      where: { inn },
      create: {
        inn,
        companyName: shipper.companyName,
        city: shipper.city,
        kpp: shipper.kpp,
        source: "existing_shipper",
        linkedCompanyId: shipper.id,
        funnelStage: shipper.status === "active" ? "converted" : "new",
      },
      update: {
        companyName: shipper.companyName,
        linkedCompanyId: shipper.id,
        source: "existing_shipper",
        funnelStage: shipper.status === "active" ? "converted" : undefined,
      },
    });
  }
}

export function prospectAssessment(row: {
  externalOrderCount: number;
  linkedCompanyId: string | null;
  source: string;
}) {
  if (row.linkedCompanyId) {
    return {
      label: "Уже заказчик платформы",
      detail: "Точная оценка расширения не рассчитывается: нет утверждённой модели факторов.",
    };
  }
  if (row.externalOrderCount <= 0) {
    return {
      label: "Недостаточно данных",
      detail: "Нет подтверждённых внешних сигналов. Оценка не выдаётся.",
    };
  }
  return {
    label: "Есть внешняя активность",
    detail: `Внешние перевозки по ИНН: ${row.externalOrderCount} (без раскрытия перевозчиков). Числовая оценка не считается.`,
  };
}

/**
 * Сигнал с внешней заявки перевозчика: агрегация по ИНН без имени перевозчика.
 * Вызывается при создании/сохранении carrier_own, а не только с экрана админа.
 */
export async function signalProspectFromExternalOrder(
  order: {
    id: string;
    orderSource?: string | null;
    externalCustomerInn?: string | null;
    externalCustomerName?: string | null;
    carrierCustomer?: { inn: string | null; name: string; city?: string | null; kpp?: string | null } | null;
  },
  opts?: { created?: boolean }
) {
  if (order.orderSource && order.orderSource !== "carrier_own") return null;
  const rawInn = order.externalCustomerInn || order.carrierCustomer?.inn || "";
  const inn = maskInn(rawInn) || String(rawInn).replace(/\D/g, "");
  if (!isValidInn(inn)) return null;
  const name = (order.externalCustomerName || order.carrierCustomer?.name || "Потенциальный заказчик").trim();

  const prospect = await prisma.prospectCustomer.upsert({
    where: { inn },
    create: {
      inn,
      companyName: name,
      city: order.carrierCustomer?.city || null,
      kpp: order.carrierCustomer?.kpp || null,
      source: "inn_aggregate",
      funnelStage: "new",
      externalOrderCount: 1,
      sourceCarrierCount: 1,
      lastSignalAt: new Date(),
    },
    update: {
      lastSignalAt: new Date(),
      ...(opts?.created ? { externalOrderCount: { increment: 1 } } : {}),
      ...(name && name !== "Потенциальный заказчик" ? { companyName: name } : {}),
    },
  });

  const { recordAutomation, AUTOMATION_KINDS } = await import("@/lib/automations");
  await recordAutomation({
    kind: AUTOMATION_KINDS.external_to_prospect,
    sourceType: "order",
    sourceId: order.id,
    targetType: "prospect_customer",
    targetId: prospect.id,
    summary: `Внешняя заявка дала сигнал по ИНН без раскрытия перевозчика`,
  });
  return prospect;
}

export async function createManualProspect(input: {
  inn: string;
  companyName: string;
  city?: string | null;
  notes?: string | null;
  ownerUserId?: string | null;
}) {
  const inn = maskInn(input.inn) || input.inn.replace(/\D/g, "");
  if (!isValidInn(inn)) throw new DomainError("ИНН должен содержать 10 или 12 цифр", 400, "INVALID_INN");
  const existing = await prisma.prospectCustomer.findUnique({ where: { inn } });
  if (existing) throw new DomainError("Карточка с таким ИНН уже есть", 409, "PROSPECT_EXISTS");
  return prisma.prospectCustomer.create({
    data: {
      inn,
      companyName: input.companyName.trim(),
      city: input.city?.trim() || null,
      notes: input.notes?.trim() || null,
      ownerUserId: input.ownerUserId || null,
      source: "manual",
    },
  });
}
