import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";

type Tx = Prisma.TransactionClient | typeof prisma;

const CRITICAL_FIELDS = [
  "status",
  "ratePrice",
  "pickupCity",
  "pickupAddress",
  "dropoffCity",
  "dropoffAddress",
  "readyDate",
  "deliveryDate",
  "containerType",
  "containerTypeDetailed",
  "containerNumbers",
  "dispatchPriority",
  "specialRequirements",
  "isPublic",
  "publicExpiresAt",
  "publicWeightVisible",
  "publicPayoutVisible",
  "carrierPayout",
  "cancelledAt",
  "cancelledByRole",
  "cancelReason",
] as const;

type CriticalField = (typeof CRITICAL_FIELDS)[number];

function stringifyValue(value: unknown): string | null {
  if (value === undefined || value === null || value === "") return null;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(String).join(", ");
  if (typeof value === "object" && value !== null && "toString" in value) {
    return String(value);
  }
  return String(value);
}

export async function recordOrderFieldChanges(params: {
  tx?: Tx;
  orderId: string;
  userId: string;
  reason?: string | null;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
}) {
  const db = params.tx ?? prisma;
  const reason = params.reason ? String(params.reason).trim() || null : null;
  const rows: Prisma.OrderChangeLogCreateManyInput[] = [];

  for (const field of CRITICAL_FIELDS) {
    if (!(field in params.after)) continue;
    const oldValue = stringifyValue(params.before[field]);
    const newValue = stringifyValue(params.after[field]);
    if (oldValue === newValue) continue;
    rows.push({
      orderId: params.orderId,
      userId: params.userId,
      field,
      oldValue,
      newValue,
      reason,
    });
  }

  if (!rows.length) return;
  await db.orderChangeLog.createMany({ data: rows });
}

export function isCriticalOrderField(field: string): field is CriticalField {
  return (CRITICAL_FIELDS as readonly string[]).includes(field);
}
