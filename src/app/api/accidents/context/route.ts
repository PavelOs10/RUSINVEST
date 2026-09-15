import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { ACCIDENT_READ_ROLES, loadAccidentContext, loadPlatformDocs, suggestGeo } from "@/lib/accident-service";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession(ACCIDENT_READ_ROLES);
    const { searchParams } = new URL(request.url);
    const vehicleId = searchParams.get("vehicleId");
    const driverId = searchParams.get("driverId");
    const at = searchParams.get("occurredAt");
    const ctx = await loadAccidentContext(session);
    let geo = null;
    if (vehicleId && at) {
      geo = await suggestGeo(session.companyId, vehicleId, new Date(at));
    }
    const platformDocs = vehicleId || driverId
      ? await loadPlatformDocs(session.companyId, vehicleId, driverId)
      : null;
    return apiSuccess({
      ...ctx,
      geo,
      platformDocs: platformDocs
        ? {
            sts: platformDocs.sts,
            policy: platformDocs.policy,
            license: platformDocs.license,
            stsName: platformDocs.stsDoc?.fileName || null,
            policyName: platformDocs.policyDoc?.fileName || null,
            policyNumber: platformDocs.policyDoc?.documentNumber || null,
            licenseNumber: platformDocs.licenseDoc
              ? [platformDocs.licenseDoc.series, platformDocs.licenseDoc.number].filter(Boolean).join(" ")
              : null,
          }
        : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
