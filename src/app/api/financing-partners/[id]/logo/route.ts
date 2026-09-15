import { readFile } from "fs/promises";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSession } from "@/lib/auth";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export const runtime = "nodejs";

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const partner = await prisma.financingPartner.findUnique({
      where: { id },
      select: { logoPath: true, isActive: true },
    });
    if (!partner?.logoPath) return new NextResponse(null, { status: 404 });
    if (!partner.isActive) {
      const session = await getSession();
      if (session?.role !== "admin") return new NextResponse(null, { status: 404 });
    }

    const uploadRoot = path.resolve(UPLOAD_DIR);
    const candidate = path.normalize(path.join(uploadRoot, partner.logoPath));
    if (!candidate.startsWith(uploadRoot + path.sep) && candidate !== uploadRoot) {
      return new NextResponse(null, { status: 404 });
    }
    const buffer = await readFile(candidate);
    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(buffer.length),
        "Cache-Control": partner.isActive ? "public, max-age=86400" : "private, max-age=3600",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
