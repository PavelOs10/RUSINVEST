export const SUPPORT_CATEGORIES = [
  { value: "account", label: "Доступ и аккаунт" },
  { value: "trip", label: "Рейс" },
  { value: "invoice", label: "Счёт / УПД" },
  { value: "integration", label: "Интеграция" },
  { value: "other", label: "Другое" },
] as const;

export const SUPPORT_PRIORITIES = [
  { value: "low", label: "Низкий" },
  { value: "normal", label: "Обычный" },
  { value: "high", label: "Высокий" },
  { value: "urgent", label: "Срочный" },
] as const;

/** Шаблоны ответов без выдуманных SLA. */
export const SUPPORT_REPLY_TEMPLATES = [
  {
    id: "received",
    title: "Принято в работу",
    body: "Здравствуйте! Обращение принято. Вернёмся с ответом по существу, как только проверим данные.",
  },
  {
    id: "need_data",
    title: "Нужны данные",
    body: "Чтобы продолжить, пришлите, пожалуйста, недостающие сведения или файл по этому обращению.",
  },
  {
    id: "resolved",
    title: "Решено",
    body: "Проверили обращение и внесли изменения. Если вопрос остался, ответьте в этой переписке.",
  },
] as const;

export function supportRelatedHref(type?: string | null, id?: string | null) {
  if (!type || !id) return null;
  if (type === "trip") return `/dispatcher/trips/${id}`;
  if (type === "order") return `/dispatcher/orders/${id}`;
  if (type === "invoice") return `/dispatcher/invoices`;
  if (type === "integration") return `/admin/integrations`;
  if (type === "company") return `/admin/companies`;
  return null;
}
