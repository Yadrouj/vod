import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST } from "../../app/api/locale/route";
import { dictionaries, formatNumber, getDictionary, interpolate, isRtl, LOCALE_COOKIE,
  normalizeLocale, numberFormatLocale, SUPPORTED_LOCALES, typeLabel } from "../../lib/i18n";

test("Hindi uses left-to-right text and Indian number grouping", () => {
  assert.equal(normalizeLocale("hi"), "hi");
  assert.equal(isRtl("hi"), false);
  assert.equal(isRtl("fa"), true);
  assert.equal(numberFormatLocale("hi"), "hi-IN");
  assert.equal(formatNumber(1234567, "hi"), "12,34,567");
  assert.equal(typeLabel("film", "hi"), "फ़िल्म");
  assert.equal(typeLabel("series", "hi"), "सीरीज़");
  assert.equal(typeLabel("track", "hi"), "गाना");
  assert.equal(interpolate(getDictionary("hi").browse.pageOf, { page: 3, total: 8 }), "कुल 8 पेज में से पेज 3");
});

test("Hindi has every core label and preserves interpolation keys and local search prompts", () => {
  function compare(en: unknown, hi: unknown, key: string) {
    if (typeof en === "string") {
      assert.ok(typeof hi === "string" && hi.trim(), key);
      assert.deepEqual((en.match(/\{\w+\}/g) ?? []).sort(), (hi.match(/\{\w+\}/g) ?? []).sort(), key);
      if (key.endsWith(".query") || key.endsWith(".imdb")) assert.equal(hi, en, key);
      else assert.match(hi, /\p{Script=Devanagari}/u, key);
      return;
    }
    assert.ok(hi && typeof hi === "object", key);
    assert.deepEqual(Object.keys(hi).sort(), Object.keys(en as object).sort(), key);
    for (const [name, value] of Object.entries(en as object)) {
      compare(value, (hi as Record<string, unknown>)[name], key + "." + name);
    }
  }
  compare(dictionaries.en, dictionaries.hi, "dictionary");
});

test("a selected language survives a fresh request and invalid input cannot overwrite it", async () => {
  const url = "https://example.org/api/locale";
  const save = (body: string) => POST(new Request(url, { method: "POST", body }));
  for (const locale of SUPPORTED_LOCALES) {
    const response = await save(JSON.stringify({ locale }));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { locale });
    const cookie = response.headers.get("set-cookie")!;
    assert.match(cookie, /Path=\//);
    assert.match(cookie, /Max-Age=31536000/);
    assert.match(cookie, /SameSite=lax/i);
    const next = new NextRequest(url, { headers: { cookie: cookie.split(";")[0] } });
    assert.equal(normalizeLocale(next.cookies.get(LOCALE_COOKIE)?.value), locale);
  }
  for (const invalid of ["undefined", "null", "{}", '{"locale":"invalid"}', '{"locale":["hi"]}']) {
    const response = await save(invalid);
    assert.equal(response.status, 400);
    assert.equal(response.headers.get("set-cookie"), null);
  }
});
