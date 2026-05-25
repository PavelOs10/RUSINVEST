import { NextRequest } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;

    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return apiError("Документ не найден", 404);

    const filePath = path.resolve(UPLOAD_DIR, doc.filePath);
    const buffer = await readFile(filePath);

    return new Response(buffer, {
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `attachment; filename="${encodeURIComponent(doc.fileName)}"`,
        "Content-Length": String(doc.fileSize),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["dispatcher", "admin"] as import("@prisma/client").UserRole[]);
    const { id } = await params;
    const body = await request.json();

    const document = await prisma.document.update({
      where: { id },
      data: {
        verificationStatus: body.verificationStatus,
        reviewComment: body.reviewComment,
        reviewedByUserId: session.id,
        reviewedAt: new Date(),
      },
    });

    return Response.json(document);
  } catch (error) {
    return handleApiError(error);
  }
}
