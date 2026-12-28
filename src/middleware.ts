import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const APP_LOCALE_KEY = "fruitimap.locale";
const HEADER_LOCALES = new Set(["de", "en", "es", "pt", "fr", "it", "ja"]);
const APP_LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function headerLocaleOrDefault(value: string | null | undefined): string {
  const parsed = (value ?? "").trim().toLowerCase();
  return HEADER_LOCALES.has(parsed) ? parsed : "de";
}

function cookieHeaderWithLocale(request: NextRequest, locale: string): string {
  const parts = request.cookies
    .getAll()
    .filter((cookie) => cookie.name !== APP_LOCALE_KEY)
    .map((cookie) => `${cookie.name}=${cookie.value}`);
  parts.push(`${APP_LOCALE_KEY}=${encodeURIComponent(locale)}`);
  return parts.join("; ");
}

export function middleware(request: NextRequest) {
  const queryLang =
    request.nextUrl.searchParams.get("lang") ??
    request.nextUrl.searchParams.get("locale");
  if (!queryLang) return NextResponse.next();

  const locale = headerLocaleOrDefault(queryLang);
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("cookie", cookieHeaderWithLocale(request, locale));

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.cookies.set(APP_LOCALE_KEY, locale, {
    path: "/",
    maxAge: APP_LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
  });
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
