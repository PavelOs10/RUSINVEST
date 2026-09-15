import { apiSuccess, handleApiError } from "@/lib/api-helpers";
import { isEsiaConfigured } from "@/lib/esia";
import { getPasswordPolicy } from "@/lib/password-policy";

export async function GET() {
  try {
    return apiSuccess({
      esia: { available: isEsiaConfigured() },
      password: getPasswordPolicy(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
