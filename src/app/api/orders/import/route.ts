import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { assertCanStartNewOps } from "@/lib/company-access";
import { assertCanCreateShipperOrders } from "@/lib/shipper-access";
import { importPlatformOrdersCsv } from "@/lib/order-import";

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["shipper", "dispatcher", "admin"]);
    assertCanStartNewOps(session);
    assertCanCreateShipperOrders(session);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return apiError("Приложите CSV-файл", 400);
    const csv = await file.text();
    const shipperCompanyId =
      session.role === "shipper" ? session.companyId : String(form.get("shipperCompanyId") || session.companyId);
    const result = await importPlatformOrdersCsv({
      session,
      csv,
      intakeChannel: session.role === "shipper" ? "cabinet" : "rusinvest_manual",
      shipperCompanyId,
    });
    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
