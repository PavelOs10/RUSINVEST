import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const backend = process.env.BACKEND_API_URL;
  const correlationId = request.headers.get("x-correlation-id") || randomUUID();

  if (!backend) {
    return NextResponse.json(
      { error: "Источник заявок временно не настроен", correlationId },
      { status: 503 }
    );
  }

  try {
    const query = new URL(request.url).search;
    const res = await fetch(`${backend.replace(/\/$/, "")}/api/public/orders${query}`, {
      cache: "no-store",
      headers: { Accept: "application/json", "X-Correlation-Id": correlationId },
      signal: AbortSignal.timeout(8_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.source !== "production") {
      throw new Error(`backend_${res.status}`);
    }
    return NextResponse.json(data, {
      headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" },
    });
  } catch (error) {
    console.error("[public-orders]", correlationId, error);
    return NextResponse.json(
      { error: "Не удалось обновить список заявок", correlationId },
      { status: 502 }
    );
  }
}
