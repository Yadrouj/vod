import { NextResponse } from "next/server";
import { LOCALE_COOKIE, isLocale } from "@/lib/i18n";

const ONE_YEAR = 60 * 60 * 24 * 365;

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const locale: unknown = body?.locale;
  if (!isLocale(locale)) return Response.json({ error: "INVALID_LOCALE" }, { status: 400 });
  const response = NextResponse.json({ locale }, { headers: { "Cache-Control": "private, no-store" } });

  response.cookies.set(LOCALE_COOKIE, locale, {
    maxAge: ONE_YEAR,
    path: "/",
    sameSite: "lax",
  });

  return response;
}
