import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { WAREHOUSE_READ_ROLES } from "@/lib/warehouse-options";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const movement = await prisma.sparePartMovement.findFirst({
      where: { id, companyId: session.companyId },
      select: { documentPath: true, documentName: true },
    });
    if (!movement?.documentPath) return new NextResponse(null, { status: 404 });
    if (movement.documentPath.includes("..") || path.isAbsolute(movement.documentPath)) {
      return new NextResponse(null, { status: 404 });
    }
    const filePath = path.join(path.resolve(UPLOAD_DIR), movement.documentPath);
    const buffer = await readFile(filePath);
    const ext = path.extname(movement.documentPath).toLowerCase();
    const types: Record<string, string> = {
      ".pdf": "application/pdf",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
      ".webp": "image/webp",
      ".doc": "application/msword",
      ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    };
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": types[ext] || "application/octet-stream",
        "Content-Disposition": `inline; filename="${encodeURIComponent(movement.documentName || "document")}"`,
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
