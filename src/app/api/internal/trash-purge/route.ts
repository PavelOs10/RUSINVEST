import { NextRequest } from "next/server";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { purgeExpiredTrash } from "@/lib/trash-service";

export const runtime = "nodejs";

function isAllowedInternalPurge(request: NextRequest) {
  const secret = process.env.TRASH_PURGE_SECRET || process.env.CRON_SECRET || "";
  const auth = request.headers.get("authorization") || "";
  if (secret && auth === `Bearer ${secret}`) return true;
  if (secret) return false;
  const forwarded = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
  if (forwarded) return false;
  const host = request.headers.get("host") || "";
  return host.startsWith("127.0.0.1") || host.startsWith("localhost");
}

export async function POST(request: NextRequest) {
  try {
    if (!isAllowedInternalPurge(request)) return apiError("Не найдено", 404);
    const body = (await request.json().catch(() => ({}))) as { dryRun?: unknown };
    const dryRun = body.dryRun === true || request.nextUrl.searchParams.get("dryRun") === "1";
    const result = await purgeExpiredTrash({ dryRun });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
