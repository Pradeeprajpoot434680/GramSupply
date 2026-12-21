import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { authSecret } from "@/lib/env";

export async function proxy(request: NextRequest) {
  const token = await getToken({ req: request, secret: authSecret() });
  if (!token?.sub || !token.mfa || !token.sessionId)
    return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  matcher: [
    "/shopkeeper/:path*",
    "/wholesaler/:path*",
    "/delivery/:path*",
    "/admin/:path*",
  ],
};
