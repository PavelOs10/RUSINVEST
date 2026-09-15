import { NextRequest, NextResponse } from "next/server";
import { type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { PORT_PASS_READ_ROLES, docsNeedAttention } from "@/lib/port-pass-options";
import { PASS_INCLUDE, checkRequiredDocs, companyPassWhere, passListFilters, serializePass } from "@/lib/port-pass-service";
import { buildPortPassXlsx, passToExportRow, toCsv } from "@/lib/port-pass-xlsx";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession([...PORT_PASS_READ_ROLES] as UserRole[]);
    const sp = new URL(request.url).searchParams;
    const format = (sp.get("format") || "xlsx").toLowerCase();
    const adminAll = session.role === "admin" && sp.get("admin") === "1";
    const base = await companyPassWhere(session, adminAll);
    const filters = passListFilters(sp);
    const where = Object.keys(filters).length ? { AND: [base, filters] } : base;
    const passes = await prisma.portPass.findMany({ where, include: PASS_INCLUDE, orderBy: { createdAt: "desc" } });
    let serialized = await Promise.all(
      passes.map(async (p) => {
        const docs = await checkRequiredDocs({
          passType: p.passType,
          objectType: p.objectType,
          driverId: p.driverId,
          vehicleId: p.vehicleId,
          trailerId: p.trailerId,
          extraFiles: Array.isArray(p.filesJson) ? (p.filesJson as never) : [],
        });
        return serializePass(p, { docs });
      })
    );
    if (sp.get("needsDocs") === "1") serialized = serialized.filter((p) => docsNeedAttention(p.docs || []));
    const rows = serialized.map((p) => passToExportRow(p));
    const stamp = new Date().toISOString().slice(0, 10);
    if (format === "csv") {
      return new NextResponse("\uFEFF" + toCsv(rows), {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="propuska-${stamp}.csv"`,
        },
      });
    }
    if (format !== "xlsx") return apiError("Укажите format=xlsx или csv");
    const xlsx = await buildPortPassXlsx(rows);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="propuska-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
