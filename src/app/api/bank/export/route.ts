import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, handleApiError } from "@/lib/api-helpers";
import {
  buildLedgerWhere,
  filtersFromSearchParams,
  getFinancePermission,
  getOrCreateNominalAccount,
  serializeTransaction,
  syncNominalAccountFromModules,
  tripIdsMatchingSearch,
} from "@/lib/nominal-account";
import {
  buildNominalCsv,
  buildNominalXlsx,
  contentDispositionAttachment,
  nominalExportFilename,
} from "@/lib/nominal-account-export";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canViewFinance) return apiError("Нет доступа к финансовым данным", 403);

    await syncNominalAccountFromModules(session.companyId);
    const account = await getOrCreateNominalAccount(session.companyId);
    const parsed = filtersFromSearchParams(request.nextUrl.searchParams);
    const tripIds = await tripIdsMatchingSearch(session.companyId, parsed.q);

    const transactions = await prisma.bankTransaction.findMany({
      where: buildLedgerWhere(account.id, {
        q: parsed.q,
        types: parsed.types,
        status: parsed.status,
        trip: parsed.trip,
        vehicle: parsed.vehicle,
        counterparty: parsed.counterparty,
        from: parsed.from,
        to: parsed.to,
        tripIds,
      }),
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 5000,
    });
    const rows = transactions.map((tx) => {
      const s = serializeTransaction(tx);
      return {
        operationNumber: s.operationNumber,
        occurredAt: s.occurredAt,
        type: s.type,
        status: s.status,
        amount: s.amount,
        counterparty: s.counterparty,
        tripNumber: s.tripNumber,
        vehicleLabel: s.vehicleLabel,
        purpose: s.purpose,
        source: s.source,
      };
    });

    const format = request.nextUrl.searchParams.get("format") || "xlsx";
    const filename = nominalExportFilename(format === "csv" ? "csv" : "xlsx", parsed.from ?? null, parsed.to ?? null);
    if (format === "csv") {
      const csv = buildNominalCsv(rows);
      return new NextResponse(csv, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": contentDispositionAttachment(filename),
        },
      });
    }

    const xlsx = await buildNominalXlsx(rows);
    return new NextResponse(new Uint8Array(xlsx), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": contentDispositionAttachment(filename),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
