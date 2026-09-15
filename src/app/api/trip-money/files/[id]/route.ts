import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { resolveTripMoneyFile } from "@/lib/trip-money-files";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { id } = await params;
    const kind = new URL(request.url).searchParams.get("kind") || "basis";
    const inline = new URL(request.url).searchParams.get("inline") === "1";

    const req = await prisma.tripMoneyRequest.findUnique({
      where: { id },
      include: { payment: true },
    });
    if (!req) return apiError("Заявка не найдена", 404);
    if (session.role === "carrier_owner" && req.companyId !== session.companyId) {
      return apiError("Документ недоступен", 403);
    }

    const stored =
      kind === "payment"
        ? { path: req.payment?.paymentDocPath, name: req.payment?.paymentDocName, mime: req.payment?.paymentDocMime }
        : { path: req.basisFilePath, name: req.basisFileName, mime: req.basisMimeType };

    if (!stored.path) {
      if (kind !== "payment" && req.basisUrl) {
        return Response.redirect(req.basisUrl, 302);
      }
      return apiError("Файл не сформирован", 404);
    }

    const filePath = resolveTripMoneyFile(stored.path);
    const info = await stat(filePath);
    if (!info.isFile()) return apiError("Файл не найден", 404);
    const buffer = await readFile(filePath);
    const filename = stored.name || "document";
    return new Response(buffer, {
      headers: {
        "Content-Type": stored.mime || "application/octet-stream",
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${encodeURIComponent(filename)}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
