import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "gymflow_session";

// Paths that require gym authentication
const PROTECTED_PREFIXES = [
  "/leads",
  "/plans",
  "/trials",
  "/chatbot-setup",
  "/simulator",
];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  // 1. Meta WhatsApp Webhook MUST remain completely open and separate
  if (pathname.startsWith("/api/webhook")) {
    return NextResponse.next();
  }

  // 2. Protect root dashboard page and subpaths
  const isRootDashboard = pathname === "/";
  const isProtectedSubpath = PROTECTED_PREFIXES.some((prefix) =>
    pathname.startsWith(prefix)
  );

  if (isRootDashboard || isProtectedSubpath) {
    if (!sessionCookie) {
      const loginUrl = new URL("/login", request.url);
      const callbackUrl = `${pathname}${search}`;
      if (callbackUrl !== "/") {
        loginUrl.searchParams.set("callbackUrl", callbackUrl);
      }
      return NextResponse.redirect(loginUrl);
    }
    return NextResponse.next();
  }

  // 3. If authenticated user visits /login, redirect to dashboard
  if (pathname === "/login" && sessionCookie) {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
