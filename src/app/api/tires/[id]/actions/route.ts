import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  TIRE_WRITE_ROLES,
  correctMileage,
  installTire,
  measureTread,
  recordPressure,
  removeTire,
  restoreTire,
  sendToRepair,
  writeOffTire,
  cancelWriteOffTire,
} from "@/lib/tire-service";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...TIRE_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "");
    let tire;
    switch (action) {
      case "install":
        tire = await installTire(session, id, body);
        break;
      case "remove":
        tire = await removeTire(session, id, body);
        break;
      case "measure":
        tire = await measureTread(session, id, body);
        break;
      case "pressure":
        tire = await recordPressure(session, id, body);
        break;
      case "repair":
        tire = await sendToRepair(session, id, body);
        break;
      case "restore":
        tire = await restoreTire(session, id, body);
        break;
      case "write_off":
        tire = await writeOffTire(session, id, body);
        break;
      case "cancel_write_off":
        tire = await cancelWriteOffTire(session, id, body);
        break;
      case "correct_mileage":
        tire = await correctMileage(session, id, body);
        break;
      default:
        return apiError("Неизвестная операция");
    }
    return apiSuccess({ tire });
  } catch (error) {
    return handleApiError(error);
  }
}
