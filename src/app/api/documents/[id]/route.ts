import { NextRequest } from "next/server";
import { readFile, stat, readdir } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

async function resolveDocumentFile(storedPath: string) {
  const uploadRoot = path.resolve(UPLOAD_DIR);
  const candidates = [
    path.isAbsolute(storedPath) ? path.resolve(storedPath) : path.join(uploadRoot, path.basename(storedPath)),
    path.join(uploadRoot, storedPath),
    path.join(process.cwd(), "uploads", path.basename(storedPath)),
    path.join(process.cwd(), storedPath),
  ];

  for (const candidate of candidates) {
    try {
      let info = await stat(candidate);
      if (info.isDirectory()) {
        const files = await readdir(candidate);
        const match = files.find((f) => !f.startsWith("."));
        if (!match) continue;
        const nested = path.join(candidate, match);
        info = await stat(nested);
        if (info.isFile()) return nested;
        continue;
      }
      if (info.isFile()) return candidate;
    } catch {
      continue;
    }
  }

  throw new Error("Файл документа не найден на сервере");
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession();
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    const inline = searchParams.get("inline") === "1" && searchParams.get("download") !== "1";

    const doc = await prisma.document.findUnique({ where: { id } });
    if (!doc) return apiError("Документ не найден", 404);

    const filePath = await resolveDocumentFile(doc.filePath);
    const buffer = await readFile(filePath);
    const disposition = inline ? "inline" : "attachment";

    return new Response(buffer, {
      headers: {
        "Content-Type": doc.mimeType || "application/octet-stream",
        "Content-Disposition": `${disposition}; filename="${encodeURIComponent(doc.fileName)}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["dispatcher", "admin", "shipper", "shipping_line"] as import("@prisma/client").UserRole[]);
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
