import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "gymflow_session";

// Paths that require gym authentication
const PROTECTED_PREFIXES = [
  "/clients",
  "/settings",
  "/preview",
  "/leads",
  "/plans",
  "/trials",
  "/chatbot-setup",
  "/simulator",
  "/onboarding",
];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const sessionCookie = request.cookies.get(SESSION_COOKIE_NAME)?.value;

  // 1. Webhook & Cron API routes must bypass browser login cookie redirects
  //    (each route enforces its own signature / Bearer secret verification).
  if (pathname.startsWith("/api/webhook") || pathname.startsWith("/api/cron")) {
    return NextResponse.next();
  }

  // 2. Super Admin routes: /admin/login is public; all other /admin routes require session
  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login") {
      return NextResponse.next();
    }
    if (!sessionCookie) {
      const adminLoginUrl = new URL("/admin/login", request.url);
      const callbackUrl = `${pathname}${search}`;
      if (callbackUrl !== "/admin") {
        adminLoginUrl.searchParams.set("callbackUrl", callbackUrl);
      }
      return NextResponse.redirect(adminLoginUrl);
    }
    return NextResponse.next();
  }

  // 3. Protect root dashboard page and subpaths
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
