import { NextRequest } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_WRITE_ROLES, type StockMovementType } from "@/lib/warehouse-options";
import { applyStockMovement } from "@/lib/warehouse-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const TYPES = new Set(["receipt", "write_off", "transfer", "reserve", "unreserve", "return", "adjustment"]);

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const contentType = request.headers.get("content-type") || "";
    let body: Record<string, unknown> = {};
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      body = Object.fromEntries(form.entries());
      const file = form.get("file");
      if (file instanceof File && file.size > 0) {
        const ext = path.extname(file.name).toLowerCase() || ".bin";
        const storedName = `warehouse/docs/${randomUUID()}${ext}`;
        const uploadPath = path.resolve(UPLOAD_DIR);
        await mkdir(path.join(uploadPath, "warehouse/docs"), { recursive: true });
        await writeFile(path.join(uploadPath, storedName), Buffer.from(await file.arrayBuffer()));
        body.documentName = file.name;
        body.documentPath = storedName;
      }
    } else {
      body = await request.json();
    }
    const type = String(body.type || "");
    if (!TYPES.has(type)) return apiError("Неизвестный тип операции");
    const movement = await applyStockMovement(session, {
      type: type as StockMovementType,
      sparePartId: String(body.sparePartId || ""),
      quantity: Number(body.quantity),
      fromWarehouseId: body.fromWarehouseId ? String(body.fromWarehouseId) : null,
      toWarehouseId: body.toWarehouseId ? String(body.toWarehouseId) : null,
      occurredAt: body.occurredAt ? String(body.occurredAt) : null,
      basis: body.basis ? String(body.basis) : null,
      comment: body.comment ? String(body.comment) : null,
      reason: body.reason ? String(body.reason) : null,
      unitPrice: body.unitPrice != null && body.unitPrice !== "" ? Number(body.unitPrice) : null,
      problemId: body.problemId ? String(body.problemId) : null,
      vehicleId: body.vehicleId ? String(body.vehicleId) : null,
      tripId: body.tripId ? String(body.tripId) : null,
      documentName: body.documentName ? String(body.documentName) : null,
      documentPath: body.documentPath ? String(body.documentPath) : null,
      storageCell: body.storageCell ? String(body.storageCell) : null,
      actorName: body.actorName ? String(body.actorName) : null,
      bankTransactionId: body.bankTransactionId ? String(body.bankTransactionId) : null,
    });
    return apiSuccess({ movement }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
