import { NextRequest } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 10 * 1024 * 1024;

export async function GET(request: NextRequest) {
  try {
    await requireSession();
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get("entityType");
    const entityId = searchParams.get("entityId");
    const tripId = searchParams.get("tripId");

    const where: Record<string, unknown> = {};
    if (entityType && entityId) {
      where.entityType = entityType;
      where.entityId = entityId;
    }
    if (tripId) where.tripId = tripId;

    const documents = await prisma.document.findMany({
      where,
      include: {
        uploadedBy: { select: { fullName: true } },
        reviewedBy: { select: { fullName: true } },
      },
      orderBy: { uploadedAt: "desc" },
    });

    return apiSuccess(documents);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const formData = await request.formData();

    const file = formData.get("file") as File | null;
    const entityType = formData.get("entityType") as string;
    const entityId = formData.get("entityId") as string;
    const documentType = formData.get("documentType") as string;
    const tripId = formData.get("tripId") as string | null;

    if (!file || !entityType || !entityId || !documentType) {
      return apiError("Не все поля заполнены");
    }

    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 10 МБ)");

    const uploadPath = path.resolve(UPLOAD_DIR);
    await mkdir(uploadPath, { recursive: true });

    const ext = path.extname(file.name) || ".bin";
    const storedName = `${randomUUID()}${ext}`;
    const filePath = path.join(uploadPath, storedName);

    const buffer = Buffer.from(await file.arrayBuffer());
    await writeFile(filePath, buffer);

    const document = await prisma.document.create({
      data: {
        entityType: entityType as "order" | "trip" | "company" | "vehicle",
        entityId,
        documentType: documentType as "order_request" | "transport_note" | "pod" | "eir" | "container_photo" | "invoice" | "additional_charge_doc",
        fileName: file.name,
        filePath: storedName,
        fileSize: file.size,
        mimeType: file.type || "application/octet-stream",
        uploadedByUserId: session.id,
        tripId: tripId || (entityType === "trip" ? entityId : null),
        verificationStatus: "uploaded",
      },
      include: { uploadedBy: { select: { fullName: true } } },
    });

    return apiSuccess(document, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
