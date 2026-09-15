import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  confirmOrderAssignment,
  proposeCarrierAssignment,
  rejectOrderAssignment,
} from "@/lib/order-assignment";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["dispatcher", "admin", "carrier_owner"]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "");

    if (action === "propose" || action === "confirm_phone" || action === "confirm_platform") {
      if (session.role !== "dispatcher" && session.role !== "admin") {
        throw new Error("FORBIDDEN");
      }
    }

    if (action === "propose") {
      const assignment = await proposeCarrierAssignment({
        orderId: id,
        carrierCompanyId: String(body.carrierCompanyId || ""),
        session,
      });
      return apiSuccess(assignment, 201);
    }

    if (action === "confirm_phone" || action === "confirm_platform") {
      const result = await confirmOrderAssignment({
        orderId: id,
        carrierCompanyId: String(body.carrierCompanyId || ""),
        session,
        method: action === "confirm_phone" ? "rusinvest_phone" : "rusinvest_platform",
        confirmationBasis: body.confirmationBasis ? String(body.confirmationBasis) : null,
        driverId: body.driverId || null,
        vehicleId: body.vehicleId || null,
      });
      return apiSuccess(result, 201);
    }

    if (action === "reject") {
      const result = await rejectOrderAssignment({
        orderId: id,
        session,
        assignmentId: body.assignmentId || null,
        rejectReason: String(body.rejectReason || body.reason || ""),
      });
      return apiSuccess(result);
    }

    throw new Error("Неизвестное действие назначения");
  } catch (error) {
    return handleApiError(error);
  }
}
