import { NextRequest } from "next/server";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET() {
  try {
    const session = await requireSession(["shipping_line", "shipper", "carrier_owner"]);
    let shippingLine: string | null = null;

    if (session.role === "shipping_line") {
      const company = await prisma.company.findUnique({
        where: { id: session.companyId },
        select: { shippingLineName: true },
      });
      shippingLine = company?.shippingLineName || null;
    } else {
      const url = new URL("http://local");
      // optional query via request - handled in separate call
    }

    if (!shippingLine && session.role === "shipping_line") {
      return apiSuccess({ instruction: null });
    }

    const instruction = shippingLine
      ? await prisma.emptyEquipmentInstruction.findFirst({
          where: { shippingLine },
          orderBy: { uploadedAt: "desc" },
        })
      : null;

    return apiSuccess({ instruction });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipping_line"]);
    const company = await prisma.company.findUnique({
      where: { id: session.companyId },
      select: { shippingLineName: true },
    });
    if (!company?.shippingLineName) throw new Error("Не указано название морской линии для компании");

    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    if (!file) throw new Error("Файл не выбран");

    const bytes = Buffer.from(await file.arrayBuffer());
    const dir = path.join(UPLOAD_DIR, "empty-equipment", session.companyId);
    await mkdir(dir, { recursive: true });
    const safeName = file.name.replace(/[^\w.\-()а-яА-Я]/g, "_");
    const filePath = path.join(dir, `${Date.now()}_${safeName}`);
    await writeFile(filePath, bytes);

    const instruction = await prisma.emptyEquipmentInstruction.create({
      data: {
        shippingLine: company.shippingLineName,
        companyId: session.companyId,
        fileName: file.name,
        filePath,
        fileSize: bytes.length,
        mimeType: file.type || "application/octet-stream",
        uploadedByUserId: session.id,
      },
    });

    return apiSuccess({ instruction }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
