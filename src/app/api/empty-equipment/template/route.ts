import { NextResponse } from "next/server";

export async function GET() {
  const template = [
    "Морская линия;Порт;Терминал;Тип контейнера;Адрес сдачи;Контакт;Часы работы;Особые условия",
    "Адмирал;НУТЭП;НЛЭ;20DC;ул. Пример, 1;+7 900 000-00-00;08:00-20:00;Требуется бронирование",
  ].join("\n");

  return new NextResponse(template, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="empty-equipment-template.csv"',
    },
  });
}
