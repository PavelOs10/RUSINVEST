import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { COOKIE_NAME, getSession, getSessionCookieOptions, verifyToken } from "@/lib/auth";
import { revokeSession } from "@/lib/user-sessions";

export async function POST() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) {
    const payload = verifyToken(token);
    if (payload?.sessionId) {
      const session = await getSession().catch(() => null);
      await revokeSession({
        sessionId: payload.sessionId,
        actorUserId: payload.id,
        companyId: session?.companyId || payload.companyId,
      }).catch(() => undefined);
    }
  }
  const response = NextResponse.json({ success: true });
  response.cookies.set(COOKIE_NAME, "", { ...getSessionCookieOptions(0), maxAge: 0 });
  return response;
}
