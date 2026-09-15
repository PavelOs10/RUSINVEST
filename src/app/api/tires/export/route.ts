import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { TIRE_READ_ROLES, listExportRows } from "@/lib/tire-service";
import { TIRE_EXPORT_HEADERS, buildTireXlsx, tireToExportRow } from "@/lib/tire-xlsx";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...TIRE_READ_ROLES] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "xlsx").toLowerCase();
    const tires = await listExportRows(session, {
      q: searchParams.get("q"),
      status: searchParams.get("status"),
      vehicleId: searchParams.get("vehicleId"),
      trailerId: searchParams.get("trailerId"),
      manufacturer: searchParams.get("manufacturer"),
      model: searchParams.get("model"),
      size: searchParams.get("size"),
      seasonality: searchParams.get("seasonality"),
      warehouseId: searchParams.get("warehouseId"),
      condition: searchParams.get("condition"),
      tab: searchParams.get("tab"),
      attention: searchParams.get("attention"),
    });
    const rows = tires.map((t) => tireToExportRow(t));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      const csv = [TIRE_EXPORT_HEADERS, ...rows]
        .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
        .join("\n");
      return new NextResponse("\uFEFF" + csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="tires-${stamp}.csv"`,
        },
      });
    }
    if (format !== "xlsx") return apiError("Укажите format=xlsx или csv");
    const xlsx = await buildTireXlsx(rows);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="tires-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
