/** Действенные статусы вместо пассивного «Отсутствует» (ТЗ 21.7.2). */

export type MissingDocContext = "driver" | "carrier" | "generic";

export function missingDocumentStatus(ctx: MissingDocContext = "generic") {
  if (ctx === "driver") return { status: "not_uploaded_driver", label: "Не загружено водителем" };
  if (ctx === "carrier") return { status: "required_from_carrier", label: "Требуется от перевозчика" };
  return { status: "awaiting_upload", label: "Ожидает загрузки" };
}

export function rejectedDocumentHint(comment?: string | null) {
  const text = comment?.trim();
  if (text) return text;
  return "Нечитаемое фото — загрузите заново";
}

export function completenessLabel(ready: number, total: number) {
  if (!total) return "Нет обязательных";
  if (ready >= total) return `${ready} из ${total} · Готово`;
  return `${ready} из ${total}`;
}
