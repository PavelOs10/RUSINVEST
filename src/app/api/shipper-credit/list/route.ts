import { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { getCreditPolicy, listShipperCreditRows, money } from "@/lib/credit-limit-service";

export async function GET() {
  try {
    await requireSession(["admin", "dispatcher"] as UserRole[]);
    const [rows, policy] = await Promise.all([listShipperCreditRows(), getCreditPolicy()]);
    return apiSuccess({
      rows,
      policy: {
        dispatcherMaxApproveAmount:
          policy.dispatcherMaxApproveAmount == null ? null : money(policy.dispatcherMaxApproveAmount),
      },
      pendingTotal: rows.reduce((s, r) => s + r.pendingRequests, 0),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
