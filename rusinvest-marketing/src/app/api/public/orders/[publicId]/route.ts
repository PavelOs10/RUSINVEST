import { randomUUID } from "crypto";
import { NextResponse } from "next/server";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ publicId: string }> }
) {
  const { publicId } = await params;
  const correlationId = request.headers.get("x-correlation-id") || randomUUID();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(publicId)) {
    return NextResponse.json({ error: "Заявка не найдена", correlationId }, { status: 404 });
  }
  const backend = process.env.BACKEND_API_URL;
  if (!backend) {
    return NextResponse.json({ error: "Источник заявок не настроен", correlationId }, { status: 503 });
  }
  try {
    const response = await fetch(
      `${backend.replace(/\/$/, "")}/api/public/orders/${encodeURIComponent(publicId)}`,
      {
        cache: "no-store",
        headers: { "X-Correlation-Id": correlationId },
        signal: AbortSignal.timeout(8_000),
      }
    );
    const data = await response.json().catch(() => ({}));
    return NextResponse.json(data, {
      status: response.status,
      headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" },
    });
  } catch (error) {
    console.error("[public-order]", correlationId, error);
    return NextResponse.json(
      { error: "Не удалось загрузить заявку", correlationId },
      { status: 502 }
    );
  }
}
