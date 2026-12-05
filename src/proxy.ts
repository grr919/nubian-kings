import { NextResponse, type NextRequest } from "next/server";

const accountRoutes = new Set([
  "/oauth/authorize",
  "/account",
  "/account/recover",
  "/account/games",
  "/api/account/games",
  "/highland-logo.png",
]);

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (request.nextUrl.hostname === "kings.nilesouth.app" && pathname === "/account") {
    const destination = new URL("https://auth.nilesouth.app/account");
    destination.search = request.nextUrl.search;
    destination.searchParams.set("from", "kings");
    return NextResponse.redirect(destination);
  }
  if (accountRoutes.has(pathname) || pathname.startsWith("/_next/static/")) return NextResponse.next();
  return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}

export const config = {
  matcher: [
    { source: "/account", has: [{ type: "host", value: "kings\\.nilesouth\\.app" }] },
    { source: "/:path*", has: [{ type: "host", value: "auth\\.nilesouth\\.app" }] },
  ],
};


