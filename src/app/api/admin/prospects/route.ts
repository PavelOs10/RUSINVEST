import { NextRequest } from "next/server";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  createManualProspect,
  prospectAssessment,
  syncProspectsFromSignals,
} from "@/lib/prospect-customers";

export async function GET() {
  try {
    await requireSession(["admin"]);
    await syncProspectsFromSignals();
    const rows = await prisma.prospectCustomer.findMany({
      orderBy: [{ lastSignalAt: "desc" }, { updatedAt: "desc" }],
      include: {
        owner: { select: { id: true, fullName: true } },
        linkedCompany: { select: { id: true, companyName: true, status: true } },
      },
    });
    return apiSuccess({
      prospects: rows.map((row) => ({
        ...row,
        assessment: prospectAssessment(row),
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["admin"]);
    const body = await request.json();
    if (!body.inn || !body.companyName) return apiError("Укажите ИНН и название", 400);
    const created = await createManualProspect({
      inn: String(body.inn),
      companyName: String(body.companyName),
      city: body.city ? String(body.city) : null,
      notes: body.notes ? String(body.notes) : null,
      ownerUserId: session.id,
    });
    return apiSuccess({ prospect: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
