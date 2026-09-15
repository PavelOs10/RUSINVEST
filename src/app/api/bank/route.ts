import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { decimalToNumber } from "@/lib/utils";
import {
  buildLedgerWhere,
  computeTurnover,
  filtersFromSearchParams,
  getFinancePermission,
  getOrCreateNominalAccount,
  monthRange,
  parseLedgerDate,
  serializeTransaction,
  syncNominalAccountFromModules,
  tripIdsMatchingSearch,
  type LedgerFilters,
} from "@/lib/nominal-account";
import { companyTripMoneyFinancing } from "@/lib/trip-money-service";

export function filtersFromRequest(request: NextRequest): LedgerFilters & { take: number; skip: number } {
  return filtersFromSearchParams(request.nextUrl.searchParams);
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canViewFinance) {
      return apiSuccess({
        canViewFinance: false,
        canManageFinance: perms.canManageFinance,
        account: null,
        transactions: [],
        total: 0,
      });
    }

    await syncNominalAccountFromModules(session.companyId);
    const account = await getOrCreateNominalAccount(session.companyId);
    const company = await prisma.company.findUnique({
      where: { id: session.companyId },
      select: { id: true, companyName: true, inn: true, address: true, city: true },
    });

    const parsed = filtersFromRequest(request);
    const tripIds = await tripIdsMatchingSearch(session.companyId, parsed.q);
    const listFilters: LedgerFilters = {
      q: parsed.q,
      types: parsed.types,
      status: parsed.status,
      trip: parsed.trip,
      vehicle: parsed.vehicle,
      counterparty: parsed.counterparty,
      from: parsed.from,
      to: parsed.to,
      tripIds,
    };

    const where = buildLedgerWhere(account.id, listFilters);
    const source = request.nextUrl.searchParams.get("source") || undefined;
    const sourceId = request.nextUrl.searchParams.get("sourceId") || undefined;
    const [total, transactions, tripMoney, highlighted] = await Promise.all([
      prisma.bankTransaction.count({ where }),
      prisma.bankTransaction.findMany({
        where,
        orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
        take: parsed.take,
        skip: parsed.skip,
      }),
      companyTripMoneyFinancing(session.companyId),
      sourceId
        ? prisma.bankTransaction.findFirst({
            where: { accountId: account.id, sourceId, ...(source ? { source } : {}) },
          })
        : Promise.resolve(null),
    ]);

    const sp = request.nextUrl.searchParams;
    const customFrom = parseLedgerDate(sp.get("turnoverFrom"));
    const customTo = parseLedgerDate(sp.get("turnoverTo"), true);
    const turnoverRange =
      sp.get("period") === "custom" && customFrom && customTo
        ? { from: customFrom, to: customTo }
        : monthRange();
    const turnover = await computeTurnover(account.id, turnoverRange.from, turnoverRange.to);

    const financeUsers = await prisma.user.findMany({
      where: { companyId: session.companyId, status: "active", role: { not: "driver_light" } },
      select: {
        id: true,
        fullName: true,
        email: true,
        role: true,
        canViewFinance: true,
        canManageFinance: true,
      },
      orderBy: { fullName: "asc" },
    });

    const actionLog = await prisma.platformActionLog.findMany({
      where: { companyId: session.companyId, entityType: { in: ["bank_account", "bank_transaction", "bank_user"] } },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { user: { select: { fullName: true } } },
    });

    const limit = decimalToNumber(account.workingCapitalLimit);
    const used = decimalToNumber(account.workingCapitalUsed);

    return apiSuccess({
      canViewFinance: true,
      canManageFinance: perms.canManageFinance,
      account: {
        id: account.id,
        title: account.title,
        balance: decimalToNumber(account.balance),
        availableForWithdrawal: decimalToNumber(account.availableForTransfer),
        reservedAmount: decimalToNumber(account.reservedAmount),
        financingDebt: decimalToNumber(account.financingDebt),
        workingCapital: {
          limit,
          used,
          available: Math.max(0, limit - used),
        },
        tripMoney,
        notifyOnOperations: account.notifyOnOperations,
        notifyOnWithdrawals: account.notifyOnWithdrawals,
        notifyEmail: account.notifyEmail,
        dailyWithdrawalLimit: account.dailyWithdrawalLimit != null ? decimalToNumber(account.dailyWithdrawalLimit) : null,
        singleOperationLimit: account.singleOperationLimit != null ? decimalToNumber(account.singleOperationLimit) : null,
        largeOperationThreshold: decimalToNumber(account.largeOperationThreshold),
        requireLargeOpConfirmation: account.requireLargeOpConfirmation,
        company,
      },
      settlementAccounts: account.settlementAccounts.map((s) => ({
        id: s.id,
        label: s.label,
        companyName: s.companyName,
        bankName: s.bankName,
        bik: s.bik,
        accountNumber: s.accountNumber,
        correspondentAccount: s.correspondentAccount,
        inn: s.inn,
        isDefault: s.isDefault,
      })),
      tripMoney,
      turnover,
      transactions: (() => {
        const list = transactions.map(serializeTransaction);
        if (highlighted && !list.some((t) => t.id === highlighted.id)) {
          list.unshift(serializeTransaction(highlighted));
        }
        return list;
      })(),
      highlightId: highlighted?.id || null,
      total,
      take: parsed.take,
      skip: parsed.skip,
      financeUsers,
      actionLog: actionLog.map((row) => ({
        id: row.id,
        action: row.action,
        summary: row.summary,
        createdAt: row.createdAt.toISOString(),
        userName: row.user?.fullName ?? null,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const { createWithdrawal } = await import("@/lib/nominal-account");
    const body = await request.json();
    const amount = Number(body.amount);
    const tx = await createWithdrawal({
      companyId: session.companyId,
      userId: session.id,
      amount,
      settlementAccountId: body.settlementAccountId || null,
    });
    return apiSuccess({ transaction: serializeTransaction(tx) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const perms = await getFinancePermission(session.id);
    if (!perms.canManageFinance) return apiError("Недостаточно прав для изменения настроек счёта", 403);

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const account = await getOrCreateNominalAccount(session.companyId);

    const data: Prisma.BankAccountUpdateInput = {};
    const changes: string[] = [];

    if (typeof body.title === "string" && body.title.trim() && body.title.trim() !== account.title) {
      data.title = body.title.trim();
      changes.push("название счёта");
    }
    if (typeof body.notifyOnOperations === "boolean") {
      data.notifyOnOperations = body.notifyOnOperations;
      changes.push("уведомления об операциях");
    }
    if (typeof body.notifyOnWithdrawals === "boolean") {
      data.notifyOnWithdrawals = body.notifyOnWithdrawals;
      changes.push("уведомления о выводе");
    }
    if (body.notifyEmail !== undefined) {
      data.notifyEmail = String(body.notifyEmail || "").trim() || null;
      changes.push("email уведомлений");
    }
    if (body.dailyWithdrawalLimit !== undefined) {
      const n = body.dailyWithdrawalLimit === null || body.dailyWithdrawalLimit === "" ? null : Number(body.dailyWithdrawalLimit);
      data.dailyWithdrawalLimit = n == null || !Number.isFinite(n) ? null : n;
      changes.push("дневной лимит вывода");
    }
    if (body.singleOperationLimit !== undefined) {
      const n = body.singleOperationLimit === null || body.singleOperationLimit === "" ? null : Number(body.singleOperationLimit);
      data.singleOperationLimit = n == null || !Number.isFinite(n) ? null : n;
      changes.push("лимит одной операции");
    }
    if (body.largeOperationThreshold !== undefined) {
      const n = Number(body.largeOperationThreshold);
      if (Number.isFinite(n) && n >= 0) {
        data.largeOperationThreshold = n;
        changes.push("порог крупной операции");
      }
    }
    if (typeof body.requireLargeOpConfirmation === "boolean") {
      data.requireLargeOpConfirmation = body.requireLargeOpConfirmation;
      changes.push("подтверждение крупных операций");
    }

    const updated = await prisma.bankAccount.update({
      where: { id: account.id },
      data,
      include: { settlementAccounts: true },
    });

    if (changes.length) {
      const { writePlatformActionLog } = await import("@/lib/nominal-account");
      await writePlatformActionLog(prisma, {
        companyId: session.companyId,
        userId: session.id,
        action: "account_settings_updated",
        entityType: "bank_account",
        entityId: account.id,
        summary: `Изменены настройки номинального счёта: ${changes.join(", ")}`,
        payload: body as Prisma.InputJsonValue,
      });
    }

    return apiSuccess({ account: { id: updated.id, title: updated.title } });
  } catch (error) {
    return handleApiError(error);
  }
}
