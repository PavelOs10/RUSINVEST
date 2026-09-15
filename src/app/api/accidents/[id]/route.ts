import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import {
  ACCIDENT_READ_ROLES,
  ACCIDENT_WRITE_ROLES,
  addAccidentComment,
  addAccidentExpense,
  cancelAccident,
  completeAccidentRepair,
  createLinkedProblems,
  getAccident,
  isManager,
  reserveAccidentPart,
  returnAccidentToLine,
  setAccidentStatus,
  setDriverDebt,
  updateAccident,
  writeOffAccidentParts,
} from "@/lib/accident-service";
import { closeProblem, completeRepair } from "@/lib/fleet-problem-service";
import prisma from "@/lib/prisma";

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ACCIDENT_READ_ROLES);
    const { id } = await params;
    const accident = await getAccident(session.companyId, id, session);
    if (!accident) return apiError("Случай не найден", 404);
    return apiSuccess({ accident });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(ACCIDENT_WRITE_ROLES);
    const { id } = await params;
    const body = await request.json();
    const action = String(body.action || "update");

    if (action === "status") {
      const accident = await setAccidentStatus(session, id, String(body.status || ""), body.note);
      return apiSuccess({ accident });
    }
    if (action === "cancel") {
      const accident = await cancelAccident(session, id, String(body.reason || ""));
      return apiSuccess({ accident });
    }
    if (action === "comment") {
      const accident = await addAccidentComment(session, id, String(body.body || body.text || ""));
      return apiSuccess({ accident });
    }
    if (action === "expense") {
      const accident = await addAccidentExpense(session, id, {
        category: String(body.category || "other"),
        title: body.title,
        amount: body.amount,
        note: body.note,
      });
      return apiSuccess({ accident });
    }
    if (action === "driver_debt") {
      const accident = await setDriverDebt(session, id, { amount: body.amount, reason: String(body.reason || "") });
      return apiSuccess({ accident });
    }
    if (action === "reserve_part") {
      const accident = await reserveAccidentPart(session, id, String(body.sparePartId), Number(body.quantity), body.warehouseId);
      return apiSuccess({ accident });
    }
    if (action === "write_off_parts") {
      const accident = await writeOffAccidentParts(session, id);
      return apiSuccess({ accident });
    }
    if (action === "complete_repair") {
      const accident = await completeAccidentRepair(session, id);
      return apiSuccess({ accident });
    }
    if (action === "return_to_line") {
      const accident = await returnAccidentToLine(session, id);
      return apiSuccess({ accident });
    }
    if (action === "create_problems") {
      const accident = await createLinkedProblems(session, id, Array.isArray(body.titles) ? body.titles : undefined);
      return apiSuccess({ accident });
    }
    if (action === "resolve_problems") {
      if (!isManager(session.role)) return apiError("Недостаточно прав", 403);
      const acc = await prisma.accident.findFirst({
        where: { id, companyId: session.companyId },
        include: { fleetProblems: true },
      });
      if (!acc) return apiError("Случай не найден", 404);
      for (const p of acc.fleetProblems) {
        if (p.status === "closed" || p.status === "cancelled") continue;
        try {
          if (p.status !== "resolved") {
            await completeRepair(session, p.id, {
              repairDescription: acc.repairWorks || `Устранено в рамках происшествия ${acc.caseNumber}`,
              repairedAt: acc.repairActualEndAt || new Date(),
              executorType: "external",
              executorName: acc.stoName || "СТО",
              laborCost: acc.repairCost != null ? Number(acc.repairCost) : undefined,
              useReservedParts: true,
            });
          }
          await closeProblem(session, p.id);
        } catch {
          /* manager can finish in Проблемы */
        }
      }
      const accident = await getAccident(session.companyId, id, session);
      return apiSuccess({ accident });
    }

    const accident = await updateAccident(session, id, body);
    return apiSuccess({ accident });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireSession(ACCIDENT_WRITE_ROLES);
    void params;
    return apiError("Завершённые и ошибочные случаи не удаляются. Аннулируйте случай с указанием причины.", 400);
  } catch (error) {
    return handleApiError(error);
  }
}
