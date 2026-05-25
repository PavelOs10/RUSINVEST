import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireSession();
    const { id } = await params;
    const instruction = await prisma.emptyEquipmentInstruction.findUnique({ where: { id } });
    if (!instruction) return NextResponse.json({ error: "Не найдено" }, { status: 404 });

    const data = await readFile(instruction.filePath);
    return new NextResponse(data, {
      headers: {
        "Content-Type": instruction.mimeType,
        "Content-Disposition": `attachment; filename="${encodeURIComponent(instruction.fileName)}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
