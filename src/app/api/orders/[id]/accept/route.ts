import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { submitCarrierResponse } from "@/lib/order-assignment";
import { canManageCarrierTransport } from "@/lib/user-management";
import { DomainError } from "@/lib/domain-error";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession(["carrier_owner"]);
    if (!canManageCarrierTransport(session)) {
      throw new DomainError(
        "Взять заявку может перевозчик или сотрудник с правом управления перевозками",
        403,
        "NO_TRANSPORT_RIGHT"
      );
    }
    const { id } = await params;
    const result = await submitCarrierResponse({
      orderId: id,
      session,
    });

    return apiSuccess(
      {
        responseId: result.id,
        status: "pending_dispatcher_confirmation",
        message: "Отклик отправлен. Назначение подтвердит диспетчер РУСИНВЕСТ.",
      },
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
