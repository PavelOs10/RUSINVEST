import { NextRequest, NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { listPublicOrders } from "@/lib/public-orders";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const params = Object.fromEntries(new URL(request.url).searchParams.entries());
    const result = await listPublicOrders(params);
    return NextResponse.json(result, {
      headers: {
        "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
