"use client";

import { BrandLogo } from "@/components/brand-logo";

export default function GlobalError({ reset }: { reset: () => void }) {
  return (
    <html lang="ru">
      <body style={{ margin: 0, background: "#f7f5ef", color: "#171918", fontFamily: "system-ui, sans-serif" }}>
        <main style={{ minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          <div>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <BrandLogo />
            </div>
            <h1 style={{ marginTop: 32, fontSize: 28 }}>Сервис временно недоступен</h1>
            <p style={{ marginTop: 12, color: "#59605b" }}>
              Повторите попытку. Если ошибка сохраняется, свяжитесь с поддержкой.
            </p>
            <button
              type="button"
              onClick={reset}
              style={{
                marginTop: 24,
                minHeight: 44,
                padding: "0 20px",
                border: 0,
                background: "#9b201c",
                color: "#fff",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Повторить
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
