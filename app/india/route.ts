import { NextResponse } from "next/server";
import { LOCALE_COOKIE } from "@/lib/i18n";

// A shareable entry point to the Hindi shelves. Never derive a redirect target
// from user input or send a visitor's locale cookie in a cached response.
export function GET(request: Request) {
  const source = new URL(request.url).searchParams;
  const tags = new URLSearchParams();
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content"]) {
    const value = source.get(key);
    if (value && /^[a-z0-9_-]{1,64}$/i.test(value)) tags.set(key,value);
  }
  const response = new NextResponse(null, {
    status: 307, headers: {
      "Cache-Control":"private, no-store",
      "Location":"/" + (tags.size ? "?" + tags : "") + "#india",
    },
  });
  response.cookies.set(LOCALE_COOKIE, "hi", {path:"/",maxAge:365*86400,sameSite:"lax"});
  return response;
}
