import { createHash } from "crypto";
import { NextRequest } from "next/server";
import { Prisma, type UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";

const include = {
  driver: { select: { id: true, fullName: true } },
};

type OtkResult = {
  status: string;
  resultJson: Prisma.InputJsonValue;
  source: string;
};

async function callOtkApi(payload: {
  subjectName: string;
  subjectInn?: string | null;
  subjectPassport?: string | null;
}): Promise<OtkResult | null> {
  const base = process.env.OTK_API_URL?.replace(/\/$/, "");
  const key = process.env.OTK_API_KEY;
  if (!base || !key) return null;

  const res = await fetch(`${base}/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`ОТК API: ${res.status}`);
  }
  const data = await res.json();
  return {
    status: data.status === "risk" || data.risk ? "risk" : "clear",
    resultJson: { ...(data as object), provider: "otk" },
    source: "otk",
  };
}

function deterministicOtkStub(
  subjectName: string,
  passport?: string | null,
  inn?: string | null
): OtkResult {
  const seed = createHash("sha256")
    .update(`${subjectName}|${passport || ""}|${inn || ""}`)
    .digest("hex");
  const score = parseInt(seed.slice(0, 2), 16);
  const risk = score < 40;
  return {
    status: risk ? "risk" : "clear",
    resultJson: {
      awaitingApiKey: true,
      label: "Предварительный результат (ожидает ключ ОТК API)",
      subject: subjectName,
      checkedAt: new Date().toISOString(),
      fingerprint: seed.slice(0, 12),
      flags: risk ? ["Требуется ручная проверка СБ (stub ОТК)"] : [],
      score: risk ? 28 + (score % 20) : 70 + (score % 25),
    },
    source: "otk_stub",
  };
}

export async function GET() {
  try {
    const session = await requireSession(["carrier_owner", "admin", "dispatcher"] as UserRole[]);
    const checks = await prisma.securityCheck.findMany({
      where: { companyId: session.companyId },
      include,
      orderBy: { createdAt: "desc" },
    });
    return apiSuccess({ checks });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession(["carrier_owner", "admin"] as UserRole[]);
    const body = await request.json();
    const subjectName = String(body.subjectName || "").trim();
    if (!subjectName) return apiError("Укажите ФИО проверяемого");
    let driverId: string | null = body.driverId || null;
    if (driverId) {
      const d = await prisma.driver.findFirst({
        where: { id: driverId, companyId: session.companyId },
      });
      if (!d) return apiError("Водитель не найден");
    }

    const payload = {
      subjectName,
      subjectInn: body.subjectInn?.trim() || null,
      subjectPassport: body.subjectPassport?.trim() || null,
    };

    let result: OtkResult;
    try {
      result =
        (await callOtkApi(payload)) ||
        deterministicOtkStub(subjectName, payload.subjectPassport, payload.subjectInn);
    } catch (err) {
      const stub = deterministicOtkStub(subjectName, payload.subjectPassport, payload.subjectInn);
      result = {
        ...stub,
        resultJson: {
          ...(stub.resultJson as object),
          apiError: err instanceof Error ? err.message : "OTK API error",
        },
      };
    }

    const check = await prisma.securityCheck.create({
      data: {
        companyId: session.companyId,
        driverId,
        subjectName,
        subjectInn: payload.subjectInn,
        subjectPassport: payload.subjectPassport,
        checkedByName: body.checkedByName?.trim() || null,
        status: result.status,
        resultJson: result.resultJson,
        source: result.source,
      },
      include,
    });
    return apiSuccess({ check }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
