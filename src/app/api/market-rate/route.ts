import { NextRequest } from "next/server";
import { requireSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { estimateMarketRateAsync } from "@/lib/market-rate";

export async function GET(request: NextRequest) {
  try {
    await requireSession();
    const { searchParams } = new URL(request.url);
    const result = await estimateMarketRateAsync({
      pickupCity: searchParams.get("pickupCity") || undefined,
      dropoffCity: searchParams.get("dropoffCity") || undefined,
      portCode: searchParams.get("portCode"),
      orderDirection: searchParams.get("orderDirection"),
    });
    if (!result) return apiSuccess({ rate: null, km: null });
    return apiSuccess(result);
  } catch (error) {
    return handleApiError(error);
  }
}
