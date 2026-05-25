import { getSession } from "@/lib/auth";
import { apiSuccess, handleApiError } from "@/lib/api-helpers";

export async function GET() {
  try {
    const session = await getSession();
    return apiSuccess({ user: session });
  } catch (error) {
    return handleApiError(error);
  }
}
