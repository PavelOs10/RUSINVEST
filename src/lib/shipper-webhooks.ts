import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "crypto";
import prisma from "@/lib/prisma";
import { DomainError } from "@/lib/domain-error";
import { logIntegrationExchange } from "@/lib/platform-integrations";
import { computeTripKit } from "@/lib/trip-document-kit";

export const SHIPPER_WEBHOOK_EVENTS = [
  "order.admitted",
  "order.assigned",
  "trip.status",
  "trip.problem",
  "docs.confirmed",
  "invoice.formed",
] as const;

export type ShipperWebhookEvent = (typeof SHIPPER_WEBHOOK_EVENTS)[number];

const EVENT_SET = new Set<string>(SHIPPER_WEBHOOK_EVENTS);
const MAX_WEBHOOKS = 10;

function secretKey() {
  return createHash("sha256")
    .update(process.env.JWT_SECRET || "dev-secret")
    .digest();
}

function encryptSecret(raw: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const enc = Buffer.concat([cipher.update(raw, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

function decryptSecret(stored: string) {
  const [ivHex, tagHex, dataHex] = stored.split(":");
  if (!ivHex || !tagHex || !dataHex) throw new Error("bad_cipher");
  const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, "hex")), decipher.final()]).toString("utf8");
}

function hashSecret(raw: string) {
  return createHash("sha256").update(raw).digest("hex");
}

export function newWebhookSecret() {
  return `whsec_${randomBytes(24).toString("hex")}`;
}

export function parseWebhookEvents(value: unknown): ShipperWebhookEvent[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => String(v)).filter((v): v is ShipperWebhookEvent => EVENT_SET.has(v)))];
}

export function assertWebhookUrl(raw: string) {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new DomainError("Укажите корректный URL вебхука", 400, "WEBHOOK_URL");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new DomainError("Вебхук принимает только http(s)", 400, "WEBHOOK_URL");
  }
  if (parsed.username || parsed.password) {
    throw new DomainError("URL вебхука не должен содержать логин и пароль", 400, "WEBHOOK_URL");
  }
  if (parsed.protocol === "http:" && parsed.hostname !== "localhost" && parsed.hostname !== "127.0.0.1") {
    throw new DomainError("Для внешних адресов используйте HTTPS", 400, "WEBHOOK_URL");
  }
  return parsed.toString();
}

export function publicWebhookRow(row: {
  id: string;
  name: string;
  url: string;
  secretPrefix: string;
  events: string[];
  isActive: boolean;
  revokedAt: Date | null;
  lastDeliveryAt: Date | null;
  lastStatus: string | null;
  createdAt: Date;
}) {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    secretPrefix: row.secretPrefix,
    events: row.events,
    isActive: row.isActive && !row.revokedAt,
    revokedAt: row.revokedAt,
    lastDeliveryAt: row.lastDeliveryAt,
    lastStatus: row.lastStatus,
    createdAt: row.createdAt,
  };
}

export async function createCompanyWebhook(params: {
  companyId: string;
  createdById: string;
  name: string;
  url: string;
  events: ShipperWebhookEvent[];
}) {
  const active = await prisma.companyWebhook.count({
    where: { companyId: params.companyId, revokedAt: null },
  });
  if (active >= MAX_WEBHOOKS) {
    throw new DomainError("Не больше 10 активных вебхуков на компанию", 400, "WEBHOOK_LIMIT");
  }
  if (!params.events.length) {
    throw new DomainError("Выберите хотя бы одно событие", 400, "WEBHOOK_EVENTS");
  }
  const url = assertWebhookUrl(params.url);
  const raw = newWebhookSecret();
  const created = await prisma.companyWebhook.create({
    data: {
      companyId: params.companyId,
      createdById: params.createdById,
      name: params.name.trim() || "Вебхук",
      url,
      secretHash: hashSecret(raw),
      secretCipher: encryptSecret(raw),
      secretPrefix: raw.slice(0, 10),
      events: params.events,
    },
  });
  return { ...publicWebhookRow(created), secret: raw };
}

export async function rotateCompanyWebhook(id: string, companyId: string) {
  const row = await prisma.companyWebhook.findFirst({
    where: { id, companyId, revokedAt: null },
  });
  if (!row) throw new DomainError("Вебхук не найден или отозван", 404, "NOT_FOUND");
  const raw = newWebhookSecret();
  const updated = await prisma.companyWebhook.update({
    where: { id },
    data: {
      secretHash: hashSecret(raw),
      secretCipher: encryptSecret(raw),
      secretPrefix: raw.slice(0, 10),
    },
  });
  return { ...publicWebhookRow(updated), secret: raw, rotated: true };
}

type WebhookPayload = {
  event: ShipperWebhookEvent;
  occurredAt: string;
  orderId?: string;
  orderNumber?: string;
  tripId?: string;
  tripStatus?: string;
  invoiceNumber?: string;
  problemId?: string;
  title?: string;
};

export async function dispatchShipperWebhook(input: {
  companyId: string;
  event: ShipperWebhookEvent;
  orderId?: string;
  orderNumber?: string;
  tripId?: string;
  tripStatus?: string;
  invoiceNumber?: string;
  problemId?: string;
  title?: string;
}) {
  const hooks = await prisma.companyWebhook.findMany({
    where: {
      companyId: input.companyId,
      revokedAt: null,
      isActive: true,
      events: { has: input.event },
    },
  });
  if (!hooks.length) return;
  const bodyObj: WebhookPayload = {
    event: input.event,
    occurredAt: new Date().toISOString(),
    orderId: input.orderId,
    orderNumber: input.orderNumber,
    tripId: input.tripId,
    tripStatus: input.tripStatus,
    invoiceNumber: input.invoiceNumber,
    problemId: input.problemId,
    title: input.title,
  };
  const body = JSON.stringify(bodyObj);

  await Promise.all(
    hooks.map(async (hook) => {
      let secret: string;
      try {
        secret = decryptSecret(hook.secretCipher);
      } catch {
        await logIntegrationExchange({
          provider: "shipper_webhook",
          companyId: input.companyId,
          status: "error",
          errorClass: "secret",
          summary: `${input.event} secret`,
          meta: { webhookId: hook.id, event: input.event },
        });
        return;
      }
      const timestamp = String(Date.now());
      const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
      let httpStatus = 0;
      let ok = false;
      let errorClass: string | null = null;
      try {
        const response = await fetch(hook.url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "User-Agent": "Rusinvest-Webhooks/1.0",
            "X-Rusinvest-Event": input.event,
            "X-Rusinvest-Timestamp": timestamp,
            "X-Rusinvest-Signature": signature,
            "X-Rusinvest-Webhook-Id": hook.id,
          },
          body,
          signal: AbortSignal.timeout(15_000),
        });
        httpStatus = response.status;
        ok = response.ok;
        if (!ok) errorClass = "http";
      } catch (error) {
        errorClass = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network";
      }
      await prisma.companyWebhook.update({
        where: { id: hook.id },
        data: {
          lastDeliveryAt: new Date(),
          lastStatus: ok ? "ok" : errorClass || "error",
        },
      });
      await logIntegrationExchange({
        provider: "shipper_webhook",
        companyId: input.companyId,
        status: ok ? "ok" : "error",
        errorClass,
        summary: `${input.event} ${ok ? "ok" : errorClass || "error"}`,
        meta: { webhookId: hook.id, event: input.event, httpStatus, orderId: input.orderId || null },
      });
    })
  );
}

export function queueShipperWebhook(input: Parameters<typeof dispatchShipperWebhook>[0]) {
  void dispatchShipperWebhook(input).catch(() => undefined);
}

export async function retryShipperWebhookDelivery(meta: { webhookId?: string; event?: string; orderId?: string | null }) {
  const webhookId = String(meta.webhookId || "");
  if (!webhookId) throw new DomainError("В записи нет вебхука для повтора", 400, "NO_RETRY");
  const hook = await prisma.companyWebhook.findFirst({
    where: { id: webhookId, revokedAt: null, isActive: true },
  });
  if (!hook) throw new DomainError("Вебхук отозван или не найден", 404, "NOT_FOUND");
  const event = EVENT_SET.has(String(meta.event)) ? (meta.event as ShipperWebhookEvent) : "trip.status";
  await dispatchShipperWebhook({
    companyId: hook.companyId,
    event,
    orderId: meta.orderId || undefined,
  });
}

export async function maybeDispatchDocsConfirmed(tripId: string) {
  const trip = await prisma.trip.findUnique({
    where: { id: tripId },
    include: {
      order: {
        select: {
          shipperCompanyId: true,
          orderNumber: true,
          orderSource: true,
          requiredDocumentTypes: true,
          optionalDocumentTypes: true,
          orderDirection: true,
          pickupType: true,
          returnContainerRequired: true,
          specialRequirements: true,
          customsRegime: true,
        },
      },
      documents: true,
    },
  });
  if (!trip || trip.order.orderSource === "carrier_own") return;
  const kit = computeTripKit({
    order: trip.order,
    documents: trip.documents,
    completedAt: trip.actualArrivalAt,
    deadlineHours: 0,
  });
  if (kit.kitStatus !== "confirmed") return;
  queueShipperWebhook({
    companyId: trip.order.shipperCompanyId,
    event: "docs.confirmed",
    orderId: trip.orderId,
    orderNumber: trip.order.orderNumber,
    tripId,
  });
}
