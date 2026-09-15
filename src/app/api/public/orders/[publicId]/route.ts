import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-helpers";
import { findPublicOrderByPublicId } from "@/lib/public-orders";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ publicId: string }> }
) {
  try {
    const { publicId } = await params;
    const result = await findPublicOrderByPublicId(publicId);
    if (!result) {
      return NextResponse.json(
        { error: "Заявка закрыта или больше не публикуется", code: "PUBLIC_ORDER_UNAVAILABLE" },
        { status: 410 }
      );
    }
    return NextResponse.json(
      { ...result.order, source: "production", generatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "public, s-maxage=20, stale-while-revalidate=40" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
