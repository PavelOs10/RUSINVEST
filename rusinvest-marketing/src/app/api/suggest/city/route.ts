import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id") || crypto.randomUUID();
  const q = (request.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  if (!q || q.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }

  const dadataKey = process.env.DADATA_API_KEY;
  const backend = process.env.BACKEND_API_URL;

  if (backend) {
    try {
      // Платформа: /api/cities/suggest (не /api/suggest/city)
      const res = await fetch(
        `${backend.replace(/\/$/, "")}/api/cities/suggest?q=${encodeURIComponent(q)}`,
        {
          cache: "no-store",
          headers: { "X-Correlation-Id": correlationId },
          signal: AbortSignal.timeout(6_000),
        },
      );
      if (res.ok) {
        const data = await res.json();
        const suggestions = Array.isArray(data)
          ? data.map((value) => ({ value: String(value) }))
          : Array.isArray(data.suggestions)
            ? data.suggestions
            : [];
        return NextResponse.json({ suggestions, source: "production" });
      }
    } catch (error) {
      console.error("[city-suggest-backend]", correlationId, error);
      // Try the server-side DaData provider below.
    }
  }

  if (dadataKey) {
    try {
      const res = await fetch(
        "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/address",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Token ${dadataKey}`,
          },
          body: JSON.stringify({
            query: q,
            count: 7,
            from_bound: { value: "city" },
            to_bound: { value: "city" },
          }),
          cache: "no-store",
        },
      );
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json({ suggestions: data.suggestions || [] });
      }
    } catch {
      // Return an explicit error below.
    }
  }

  return NextResponse.json(
    { suggestions: [], error: "Сервис подсказок временно недоступен", correlationId },
    { status: 503 }
  );
}
