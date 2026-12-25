import test from "node:test";
import assert from "node:assert/strict";
import { GET } from "../../app/india/route";
import { hindiDiscoveryQuery } from "../../lib/hindi-discovery";
import { discoveryPrompts } from "../../lib/discover-links";

test("India campaign switches to Hindi with a same-site destination and only bounded campaign tags",()=>{
  const response = GET(new Request("https://sarvnema.ir/india?utm_source=story&utm_medium=video&next=https://example.com/&utm_content=invalid%0A"));
  assert.equal(response.status,307);
  assert.equal(response.headers.get("location"),"/?utm_source=story&utm_medium=video#india");
  assert.match(response.headers.get("cache-control") || "",/no-store/);
  assert.match(response.headers.get("set-cookie") || "",/vod_locale=hi/);
});

test("Hindi example prompts keep their meaning and transliterated title searches keep their names",()=>{
  for (const prompt of discoveryPrompts) assert.equal(hindiDiscoveryQuery(prompt.hi),prompt.en);
  assert.equal(hindiDiscoveryQuery("हैरी पॉटर"), "Harry Potter");
  assert.equal(hindiDiscoveryQuery("भारतीय एक्शन फ़िल्में"),"Indian action films");
  assert.equal(hindiDiscoveryQuery("Dangal"),"Dangal");
});
