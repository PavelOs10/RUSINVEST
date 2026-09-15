import { NextRequest } from "next/server";
import type { UserRole } from "@prisma/client";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { INSPECTION_ADMIN_ROLES, INSPECTION_READ_ROLES, INSPECTION_WRITE_ROLES } from "@/lib/inspection-options";
import {
  amendInspectionItem,
  cancelInspection,
  compareWithPrevious,
  completeInspection,
  createServiceTaskFromInspection,
  getInspection,
  matchingWarehouseTires,
  remindInspection,
  saveInspectionItems,
} from "@/lib/inspection-service";
import { buildInspectionPdf } from "@/lib/inspection-pdf";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const { searchParams } = new URL(request.url);
    if (searchParams.get("compare") === "1") {
      const data = await compareWithPrevious(session, id);
      return apiSuccess(data);
    }
    if (searchParams.get("pdf") === "1") {
      const inspection = await getInspection(session, id);
      const bytes = await buildInspectionPdf(inspection);
      return new Response(Buffer.from(bytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${inspection.number || "inspection"}.pdf"`,
        },
      });
    }
    const inspection = await getInspection(session, id);
    return apiSuccess({ inspection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_WRITE_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "save");
    if (action === "complete") {
      const inspection = await completeInspection(session, id, body);
      return apiSuccess({ inspection });
    }
    if (action === "cancel") {
      const inspection = await cancelInspection(session, id, String(body.reason || ""));
      return apiSuccess({ inspection });
    }
    if (action === "amend") {
      const inspection = await amendInspectionItem(session, id, String(body.itemId), body);
      return apiSuccess({ inspection });
    }
    if (action === "service_task") {
      const created = await createServiceTaskFromInspection(session, id, body);
      return apiSuccess({ created });
    }
    if (action === "warehouse_tires") {
      const tires = await matchingWarehouseTires(session, id, String(body.itemId));
      return apiSuccess({ tires });
    }
    if (action === "remind") {
      const result = await remindInspection(session, id);
      return apiSuccess(result);
    }
    const inspection = await saveInspectionItems(session, id, body);
    return apiSuccess({ inspection });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...INSPECTION_ADMIN_ROLES] as UserRole[]);
    const { id } = await params;
    const body = await request.json().catch(() => ({ reason: "" }));
    const inspection = await cancelInspection(session, id, String(body.reason || "Аннулирование"));
    return apiSuccess({ inspection });
  } catch (error) {
    return handleApiError(error);
  }
}
