import type { PublicOrdersResponse } from "@/lib/types";

export async function getPublicOrdersServer(
  params?: Record<string, string | undefined>
): Promise<PublicOrdersResponse | null> {
  const backend = process.env.BACKEND_API_URL;
  if (!backend) return null;

  try {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params || {})) {
      if (value) query.set(key, value);
    }
    const suffix = query.size ? `?${query.toString()}` : "";
    const res = await fetch(`${backend.replace(/\/$/, "")}/api/public/orders${suffix}`, {
      next: { revalidate: 20 },
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as PublicOrdersResponse;
    if (data.source !== "production" || !Array.isArray(data.items)) return null;
    return data;
  } catch {
    return null;
  }
}
