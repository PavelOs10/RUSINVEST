import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_READ_ROLES } from "@/lib/warehouse-options";
import { listWarehouseMeta } from "@/lib/warehouse-service";

export async function GET() {
  try {
    const session = await requireSession([...WAREHOUSE_READ_ROLES] as UserRole[]);
    const meta = await listWarehouseMeta(session.companyId);
    return apiSuccess(meta);
  } catch (error) {
    return handleApiError(error);
  }
}
