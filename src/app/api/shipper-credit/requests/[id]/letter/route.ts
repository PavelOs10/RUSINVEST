import { NextRequest } from "next/server";
import { readFile, stat } from "fs/promises";
import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { handleApiError } from "@/lib/api-helpers";
import { readGuaranteeLetter } from "@/lib/credit-limit-service";
import { contentDisposition } from "@/lib/document-file";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["admin", "dispatcher", "shipper"] as UserRole[]);
    const { id } = await params;
    const letter = await readGuaranteeLetter(session, id);
    const info = await stat(letter.filePath);
    if (!info.isFile()) {
      throw new Error("Файл не найден на сервере");
    }
    const buffer = await readFile(letter.filePath);
    const inline = new URL(request.url).searchParams.get("inline") === "1";
    return new Response(buffer, {
      headers: {
        "Content-Type": letter.mime,
        "Content-Disposition": contentDisposition(letter.fileName, inline),
        "Content-Length": String(buffer.length),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
