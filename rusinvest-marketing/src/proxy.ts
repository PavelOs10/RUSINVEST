import { NextRequest, NextResponse } from "next/server";

export function proxy(request: NextRequest) {
  const correlationId = request.headers.get("x-correlation-id") || crypto.randomUUID();
  console.info(
    "[api-request]",
    JSON.stringify({ correlationId, method: request.method, path: request.nextUrl.pathname })
  );
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-correlation-id", correlationId);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("x-correlation-id", correlationId);
  return response;
}

export const config = {
  matcher: ["/api/:path*"],
};
