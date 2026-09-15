import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readFile } from "fs/promises";
import path from "path";
import prisma from "@/lib/prisma";
import { formatDateTime } from "@/lib/utils";
import { formatDurationSec, formatKm, inspectionResultLabel, inspectionTypeLabel, itemResultLabel } from "@/lib/inspection-options";
import type { SerializedInspection } from "@/lib/inspection-service";

const UPLOAD_DIR = process.env.UPLOAD_DIR || "./uploads";

export async function buildInspectionPdf(inspection: SerializedInspection): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const font = await doc.embedFont(await readFile(path.join(process.cwd(), "public/fonts/NotoSans-Regular.ttf")), {
    subset: true,
  });
  const pageSize: [number, number] = [595, 842];
  let page = doc.addPage(pageSize);
  const margin = 36;
  let y = 806;
  const black = rgb(0.1, 0.14, 0.22);
  const muted = rgb(0.4, 0.45, 0.52);
  const brand = rgb(0.05, 0.35, 0.62);

  const ensure = (need: number) => {
    if (y - need < 48) {
      page = doc.addPage(pageSize);
      y = 806;
    }
  };

  const draw = (text: string, opts?: { size?: number; color?: ReturnType<typeof rgb> }) => {
    const size = opts?.size ?? 10;
    ensure(size + 8);
    page.drawText(String(text || "").slice(0, 180), {
      x: margin,
      y,
      size,
      font,
      color: opts?.color ?? black,
    });
    y -= size + 6;
  };

  draw("РУСИНВЕСТ — Осмотр водителя", { size: 16, color: brand });
  draw(`${inspection.title}${inspection.number ? `  ${inspection.number}` : ""}`, { size: 13 });
  y -= 4;
  for (const line of [
    `Тип: ${inspection.typeLabel}`,
    `Результат: ${inspection.resultLabel}`,
    `Дата: ${formatDateTime(inspection.performedAt)}`,
    `Начало: ${inspection.startedAt ? formatDateTime(inspection.startedAt) : "—"}`,
    `Завершение: ${inspection.completedAt ? formatDateTime(inspection.completedAt) : "—"}`,
    `Длительность: ${formatDurationSec(inspection.durationSec)}`,
    `ТС: ${inspection.vehicle?.title || "—"}`,
    `Прицеп: ${inspection.trailer?.title || "—"}`,
    `Водитель: ${inspection.performedByName || inspection.driver?.fullName || "—"}`,
    `Пробег: ${formatKm(inspection.odometerKm)}${inspection.odometerManual ? " (внесено вручную)" : ""}`,
    `Рейс: ${inspection.trip?.number || inspection.trip?.route || "—"}`,
    inspection.geoLat != null && inspection.geoLng != null
      ? `Координаты: ${inspection.geoLat.toFixed(5)}, ${inspection.geoLng.toFixed(5)}`
      : null,
    `Пункты: ${inspection.checkedCount}/${inspection.totalCount} · в норме ${inspection.okCount} · замечаний ${inspection.remarksCount} · критических ${inspection.criticalCount}`,
  ].filter(Boolean) as string[]) {
    draw(line, { size: 9, color: muted });
  }
  if (inspection.confirmationText) {
    y -= 4;
    draw(inspection.confirmationText, { size: 9 });
  }

  const photos = await prisma.driverInspectionPhoto.findMany({
    where: { inspectionId: inspection.id },
    select: { id: true, itemId: true, filePath: true, mimeType: true, fileName: true },
  });
  const photoByItem = new Map<string, typeof photos>();
  for (const p of photos) {
    const key = p.itemId || "_";
    const list = photoByItem.get(key) || [];
    list.push(p);
    photoByItem.set(key, list);
  }

  y -= 8;
  draw("Чек-лист", { size: 12, color: brand });
  let lastGroup = "";
  for (const item of inspection.items || []) {
    if (item.groupLabel !== lastGroup) {
      y -= 4;
      draw(item.groupLabel, { size: 11 });
      lastGroup = item.groupLabel;
    }
    draw(`  ${item.label} — ${itemResultLabel(item.result)}`, { size: 9 });
    if (item.note) draw(`    ${item.note}`, { size: 8, color: muted });
    if (item.problem) draw(`    Проблема ${item.problem.number}`, { size: 8, color: brand });
    for (const photo of photoByItem.get(item.id) || []) {
      try {
        const bytes = await readFile(path.join(path.resolve(UPLOAD_DIR), photo.filePath));
        const img = photo.mimeType?.includes("png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
        const w = 180;
        const h = Math.min(140, (img.height / img.width) * w);
        ensure(h + 16);
        y -= h + 6;
        page.drawImage(img, { x: margin + 18, y, width: w, height: h });
        y -= 6;
      } catch {
        draw(`    Фото: ${photo.fileName}`, { size: 8, color: muted });
      }
    }
  }

  y -= 10;
  draw("Документ сформирован автоматически. Исправления осмотра фиксируются в журнале аудита.", { size: 8, color: muted });
  return doc.save();
}
