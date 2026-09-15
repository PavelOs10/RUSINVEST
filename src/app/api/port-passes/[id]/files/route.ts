import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import type { UserRole } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { apiError, apiSuccess, handleApiError } from "@/lib/api-helpers";
import { PORT_PASS_READ_ROLES } from "@/lib/port-pass-options";
import { PASS_INCLUDE, assertPassAccess, authorRoleLabel, notifyPassStakeholders, serializePass } from "@/lib/port-pass-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";
const MAX_SIZE = 15 * 1024 * 1024;
const ALLOWED = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx"]);

async function loadPass(session: { role: string; companyId: string }, id: string) {
  const pass = await prisma.portPass.findFirst({
    where: session.role === "admin" ? { id } : { id, companyId: session.companyId },
    include: PASS_INCLUDE,
  });
  if (!pass) return null;
  await assertPassAccess(session as never, pass);
  return pass;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession([...PORT_PASS_READ_ROLES] as UserRole[]);
    const { id } = await params;
    const pass = await loadPass(session, id);
    if (!pass) return apiError("Пропуск не найден", 404);
    const kind = new URL(request.url).searchParams.get("kind") || "pass";
    const extraId = new URL(request.url).searchParams.get("file");
    let stored: { filePath: string; fileName: string; mimeType?: string } | null = null;
    if (kind === "pass") {
      stored = (pass.passFileJson as { filePath: string; fileName: string; mimeType?: string } | null) || null;
    } else if (kind === "comment" && extraId) {
      const comment = pass.comments.find((c) => {
        const file = c.fileJson as { filePath?: string; id?: string } | null;
        return c.id === extraId || file?.filePath === extraId || file?.id === extraId;
      });
      stored = (comment?.fileJson as { filePath: string; fileName: string; mimeType?: string } | null) || null;
    } else if (kind === "extra" && extraId) {
      const files = Array.isArray(pass.filesJson) ? (pass.filesJson as Array<{ filePath: string; fileName: string; mimeType?: string; id?: string }>) : [];
      stored = files.find((f) => f.filePath === extraId || f.id === extraId) || null;
    }
    if (!stored?.filePath) return apiError("Файл не найден", 404);
    const root = path.resolve(UPLOAD_DIR);
    const abs = path.normalize(path.join(root, stored.filePath));
    if (!abs.startsWith(root + path.sep)) return apiError("Недопустимый путь", 400);
    const buf = await readFile(abs);
    return new NextResponse(buf, {
      headers: {
        "Content-Type": stored.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${encodeURIComponent(stored.fileName)}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireSession(["carrier_owner", "admin", "driver_light"] as UserRole[]);
    const { id } = await params;
    const pass = await loadPass(session, id);
    if (!pass) return apiError("Пропуск не найден", 404);

    const form = await request.formData();
    const file = form.get("file") as File | null;
    if (!file) return apiError("Выберите файл");
    if (file.size > MAX_SIZE) return apiError("Файл слишком большой (макс. 15 МБ)");
    const ext = path.extname(file.name).toLowerCase();
    if (!ALLOWED.has(ext)) return apiError("Допустимы PDF, JPG, PNG, DOC");

    const kind = String(form.get("kind") || "extra");
    const docKey = String(form.get("docKey") || "extra");
    const saveToProfile = form.get("saveToProfile") === "1";
    const stored = `port-passes/${id}/${randomUUID()}${ext}`;
    const root = path.resolve(UPLOAD_DIR);
    await mkdir(path.join(root, "port-passes", id), { recursive: true });
    await writeFile(path.join(root, stored), Buffer.from(await file.arrayBuffer()));

    const meta = {
      id: randomUUID(),
      kind: docKey,
      fileName: file.name,
      filePath: stored,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
      uploadedAt: new Date().toISOString(),
    };

    if (kind === "pass") {
      if (session.role !== "admin") return apiError("Готовый пропуск загружает менеджер РУСИНВЕСТ", 403);
      const nextStatus = pass.status === "in_progress" || pass.status === "needs_docs" || pass.status === "draft" ? "done" : pass.status;
      const updated = await prisma.portPass.update({
        where: { id },
        data: {
          passFileJson: meta,
          status: nextStatus,
          issuedAt: pass.issuedAt || new Date(),
          statusLog: {
            create: {
              status: nextStatus,
              event: "Загружен файл готового пропуска",
              createdBy: session.fullName || session.email,
            },
          },
        },
        include: PASS_INCLUDE,
      });
      await notifyPassStakeholders({
        companyId: updated.companyId,
        passId: updated.id,
        passNumber: updated.passNumber,
        driverId: updated.driverId,
        type: "port_pass_ready",
        title: `Пропуск ${updated.passNumber} готов`,
        body: "Можно скачать готовый пропуск в разделе «Пропуска».",
      });
      return apiSuccess({ pass: serializePass(updated) });
    }

    if (kind === "comment") {
      const text = String(form.get("text") || "Файл").trim();
      await prisma.portPassComment.create({
        data: {
          passId: id,
          authorName: session.fullName || session.email,
          authorRole: authorRoleLabel(session.role),
          text,
          fileJson: meta,
        },
      });
      const updated = await prisma.portPass.findFirst({ where: { id }, include: PASS_INCLUDE });
      return apiSuccess({ pass: updated ? serializePass(updated) : null });
    }

    const files = Array.isArray(pass.filesJson) ? [...(pass.filesJson as object[])] : [];
    files.push(meta);
    const updated = await prisma.portPass.update({
      where: { id },
      data: { filesJson: files },
      include: PASS_INCLUDE,
    });

    if (saveToProfile) {
      const entityType = docKey === "trailer_sts" ? "vehicle" : docKey === "sts" ? "vehicle" : "company";
      const entityId =
        docKey === "trailer_sts" ? pass.trailerId : docKey === "sts" ? pass.vehicleId : pass.driverId;
      const documentType =
        docKey === "sts" || docKey === "trailer_sts" ? "vehicle_sts" : docKey === "poa" ? "power_of_attorney" : "identity_scan";
      if (entityId) {
        await prisma.document.create({
          data: {
            entityType: entityType as "company" | "vehicle",
            entityId,
            documentType: documentType as never,
            fileName: file.name,
            filePath: stored,
            fileSize: file.size,
            mimeType: file.type || "application/octet-stream",
            uploadedByUserId: session.id,
            verificationStatus: "uploaded",
            copyKind: docKey,
            title: docKey,
          },
        });
      }
    }

    return apiSuccess({ pass: serializePass(updated), file: meta });
  } catch (error) {
    return handleApiError(error);
  }
}
