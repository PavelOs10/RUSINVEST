import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const payload = await request.json();
  const backend = process.env.BACKEND_API_URL;

  if (backend) {
    try {
      const res = await fetch(`${backend.replace(/\/$/, "")}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) return NextResponse.json(await res.json());
      return NextResponse.json({ error: "Backend lead failed" }, { status: 502 });
    } catch {
      return NextResponse.json({ error: "Backend unavailable" }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "Сервис обращений не настроен" }, { status: 503 });
}
