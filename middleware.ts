import { NextResponse, type NextRequest } from "next/server";
import { parseComparisonSlug } from "@/lib/utils";

/**
 * Redireciona com status HTTP 301 sempre que uma URL de comparação
 * vier com os slugs fora da ordem alfabética canônica.
 */
export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/comparar/")) {
    const rawSlug = pathname.slice("/comparar/".length).replace(/\/+$/, "");
    if (rawSlug && !rawSlug.includes("/")) {
      const parsed = parseComparisonSlug(rawSlug);
      if (parsed && !parsed.isCanonical) {
        const destination = request.nextUrl.clone();
        destination.pathname = `/comparar/${parsed.canonicalSlug}`;
        return NextResponse.redirect(destination, 301);
      }
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/comparar/:path*"],
};
