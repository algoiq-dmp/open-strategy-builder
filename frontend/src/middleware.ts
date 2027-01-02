import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { sanitizeRedirectPath } from "./lib/auth-redirect";

const publicRoutes = ["/", "/login", "/api", "/about", "/guidelines", "/strategy-factory"];
const staticPatterns = [
  "/_next",
  "/favicon.ico",
  "/favicon-32x32.png",
  "/images",
  "/fonts",
  "/brand",
  "/data",
  "/manifest.webmanifest",
  "/icon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-icon.png",
  "/og-image.png",
  "/help",
  "/robots.txt",
  "/sitemap.xml",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const isPublic = publicRoutes.some((r) => pathname === r || pathname.startsWith(r + "/"));
  const isStatic = staticPatterns.some((p) => pathname.startsWith(p));

  if (isPublic || isStatic) {
    return NextResponse.next();
  }

  const token = request.cookies.get("osf_token")?.value;

  if (token) {
    return NextResponse.next();
  }

  const loginUrl = new URL("/login", request.url);
  const redirectTarget = sanitizeRedirectPath(`${pathname}${request.nextUrl.search || ""}`);
  loginUrl.searchParams.set("redirect", redirectTarget);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|favicon.ico).*)",
  ],
};
