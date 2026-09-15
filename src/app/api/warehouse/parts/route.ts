import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { WAREHOUSE_WRITE_ROLES } from "@/lib/warehouse-options";
import { createSparePartCard } from "@/lib/warehouse-service";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession([...WAREHOUSE_WRITE_ROLES] as UserRole[]);
    const body = await request.json();
    const part = await createSparePartCard(session, body);
    return apiSuccess({ part }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
