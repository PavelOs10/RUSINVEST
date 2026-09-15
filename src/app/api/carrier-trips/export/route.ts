import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { buildTripsPdf, buildTripsXlsx, type TripExportRow } from "@/lib/trips-export";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as import("@prisma/client").UserRole[]);
    if (!session) return apiError("Не авторизован", 401);
    const format = (request.nextUrl.searchParams.get("format") || "xlsx").toLowerCase();
    if (format !== "xlsx" && format !== "pdf") return apiError("Укажите format=xlsx или format=pdf");

    const body = (await request.json().catch(() => ({}))) as { rows?: TripExportRow[] };
    const rows = Array.isArray(body.rows) ? body.rows : [];

    if (format === "xlsx") {
      const buf = await buildTripsXlsx(rows);
      return new NextResponse(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="zayavki.xlsx"',
        },
      });
    }

    const pdf = await buildTripsPdf(rows);
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="zayavki.pdf"',
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
