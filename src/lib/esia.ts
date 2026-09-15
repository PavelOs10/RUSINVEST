/**
 * Госуслуги / ЕСИА — архитектурная заготовка (ТЗ 21.1.11).
 * Запуск платформы не зависит от ЕСИА: вход и регистрация работают без неё.
 * Когда появятся client_id / redirect URI оператора, достаточно заполнить env
 * и включить ESIA_ENABLED=true — кнопка на форме входа станет активной.
 */

export function isEsiaConfigured() {
  return Boolean(
    process.env.ESIA_ENABLED === "true" &&
      process.env.ESIA_CLIENT_ID &&
      process.env.ESIA_REDIRECT_URI
  );
}

export function esiaAuthUrl() {
  if (!isEsiaConfigured()) return null;
  const base = process.env.ESIA_AUTH_URL || "https://esia.gosuslugi.ru/aas/oauth2/v2/ac";
  const params = new URLSearchParams({
    client_id: process.env.ESIA_CLIENT_ID || "",
    redirect_uri: process.env.ESIA_REDIRECT_URI || "",
    response_type: "code",
    scope: process.env.ESIA_SCOPE || "openid fullname",
    state: "pending",
  });
  return `${base}?${params.toString()}`;
}
