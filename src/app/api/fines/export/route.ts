import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber, formatDate } from "@/lib/utils";
import {
  FINE_STATUSES,
  getFineAppealStatus,
  getFineLifecycleStatus,
  getFinePaymentStatus,
  getFineStatusLabel,
  getFineSyncStatus,
  internalFineNo,
  isFineOverdue,
  matchesFineKpi,
  matchesFineTab,
  type FineTab,
} from "@/lib/fine-options";
import {
  buildFinesPdf,
  buildFinesXlsx,
  type FineExportRow,
} from "@/lib/fines-export";

function violatorLabel(fine: {
  vehicle: { truckNumber: string; displayName: string | null } | null;
  driver: { fullName: string } | null;
}): string {
  if (fine.vehicle) {
    const plate = fine.vehicle.truckNumber;
    return fine.vehicle.displayName ? `${fine.vehicle.displayName} (${plate})` : plate;
  }
  if (fine.driver) return fine.driver.fullName;
  return "—";
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const { searchParams } = new URL(request.url);
    const format = (searchParams.get("format") || "xlsx").toLowerCase();
    if (format !== "xlsx" && format !== "pdf") {
      return apiError("Укажите format=xlsx или format=pdf");
    }

    const q = searchParams.get("q")?.trim() || "";
    const from = searchParams.get("from");
    const to = searchParams.get("to");
    const status = searchParams.get("status");
    const driverId = searchParams.get("driverId");
    const vehicleId = searchParams.get("vehicleId");
    const article = searchParams.get("article");
    const source = searchParams.get("source");
    const tab = (searchParams.get("tab") || "all") as FineTab;
    const kpi = searchParams.get("kpi") || "";
    const paymentStatus = searchParams.get("paymentStatus");
    const appealStatus = searchParams.get("appealStatus");
    const lifecycle = searchParams.get("lifecycle");
    const attention = searchParams.get("attention");

    const where: Prisma.FineWhereInput = { companyId: session.companyId };

    if (status && FINE_STATUSES.includes(status as (typeof FINE_STATUSES)[number])) {
      where.status = status;
    }
    if (driverId) where.driverId = driverId === "none" ? null : driverId;
    if (vehicleId) where.vehicleId = vehicleId === "none" ? null : vehicleId;
    if (article) where.article = article;
    if (source) where.source = source;

    if (from || to) {
      const violationDate: Prisma.DateTimeFilter = {};
      if (from) violationDate.gte = new Date(`${from}T00:00:00+03:00`);
      if (to) violationDate.lte = new Date(`${to}T23:59:59.999+03:00`);
      where.violationDate = violationDate;
    }

    const loaded = await prisma.fine.findMany({
      where,
      include: {
        vehicle: { select: { id: true, truckNumber: true, displayName: true } },
        driver: { select: { id: true, fullName: true } },
      },
      orderBy: [{ violationDate: "desc" }, { createdAt: "desc" }],
    });

    const needle = q.toLowerCase().replace(",", ".");
    const fines = loaded.filter((f) => {
      const dto = {
        id: f.id,
        fineNumber: f.fineNumber,
        article: f.article,
        status: f.status,
        paidAt: f.paidAt,
        dueDate: f.dueDate,
        amount: decimalToNumber(f.amount),
        source: f.source,
        vehicleId: f.vehicleId,
        driverId: f.driverId,
      };
      if (lifecycle && getFineLifecycleStatus(dto) !== lifecycle) return false;
      if (paymentStatus && getFinePaymentStatus(dto) !== paymentStatus) return false;
      if (appealStatus && getFineAppealStatus(dto) !== appealStatus) return false;
      if (attention === "no_driver" && dto.driverId) return false;
      if (attention === "overdue" && !isFineOverdue(dto)) return false;
      if (attention === "integration_error" && getFineSyncStatus(dto) !== "error") return false;
      if (attention === "needs_check" && dto.vehicleId) return false;
      if (!matchesFineTab(dto, tab) || !matchesFineKpi(dto, kpi)) return false;
      if (!needle) return true;
      const hay = [
        internalFineNo(f.id),
        f.fineNumber,
        f.article || "",
        f.location || "",
        f.vehicle?.truckNumber || "",
        f.vehicle?.displayName || "",
        f.driver?.fullName || "",
        String(dto.amount),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });

    const rows: FineExportRow[] = fines.map((f) => ({
      fineNumber: f.fineNumber,
      article: f.article || "",
      status: getFineStatusLabel(f.status),
      violator: violatorLabel(f),
      violationDate: f.violationDate ? formatDate(f.violationDate) : "",
      location: f.location || "",
      amount: String(decimalToNumber(f.amount)),
      discount: f.discountAmount != null ? String(decimalToNumber(f.discountAmount)) : "",
      dueDate: f.dueDate ? formatDate(f.dueDate) : "",
      paidAt: f.paidAt ? formatDate(f.paidAt) : "",
    }));

    const stamp = new Date().toISOString().slice(0, 10);

    if (format === "pdf") {
      const bytes = await buildFinesPdf(rows);
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="fines-${stamp}.pdf"`,
        },
      });
    }

    const xlsx = await buildFinesXlsx(rows);
    return new Response(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="fines-${stamp}.xlsx"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
