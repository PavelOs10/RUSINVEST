import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const alt = "РУСИНВЕСТ — цифровой экспедитор контейнерной логистики";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const POSITIONING =
  "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.";

export default async function OpenGraphImage() {
  let logoDataUrl: string | null = null;
  try {
    const bytes = await readFile(join(process.cwd(), "public/logo-mark.png"));
    logoDataUrl = `data:image/png;base64,${bytes.toString("base64")}`;
  } catch {
    logoDataUrl = null;
  }

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#f7f5ef",
          color: "#171a18",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {logoDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoDataUrl} width={54} height={80} alt="" />
          ) : null}
          <div style={{ color: "#9b201c", fontSize: 34, fontWeight: 700 }}>РУСИНВЕСТ</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24, maxWidth: 980 }}>
          <div style={{ fontSize: 58, fontWeight: 700, lineHeight: 1.05 }}>
            Контейнерная логистика. В новом ритме.
          </div>
          <div style={{ fontSize: 28, color: "#59605b", lineHeight: 1.35 }}>{POSITIONING}</div>
        </div>
      </div>
    ),
    size,
  );
}
