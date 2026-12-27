import test from "node:test";
import assert from "node:assert/strict";
import {auditUrl,checkMetadata} from "../audit-catalog-endpoints.mjs";

test("endpoint inspection sends only HEAD requests, with no redirects or media reads", async () => {
  for (const raw of ["file:///etc/hosts","https://example.test:9080/", "http://127.0.0.1/", "https://x:y@example.test/a"]) {
    assert.equal(auditUrl(raw), undefined);
  }
  const url = auditUrl("https://media.example.test/file");
  const resolve = async () => [{ address: "1.1.1.1", family: 4 }];
  let calls = 0;
  const transport = (statusCode, type) => ({
    request: (target, options, callback) => {
      calls++;
      assert.equal(target, url);
      assert.equal(options.method, "HEAD");
      return {on(){},end(){callback({statusCode,headers:{"content-type":type},destroy(){}})}};
    },
  });
  assert.equal(await checkMetadata(url, resolve, transport(200, "video/mp4")), "media-headers");
  assert.equal(await checkMetadata(url, resolve, transport(200, "text/html")), "non-media");
  assert.equal(await checkMetadata(url, resolve, transport(302, "")), "redirect");
  assert.equal(await checkMetadata(url, resolve, transport(405, "")), "HTTP-405");
  assert.equal(await checkMetadata(url, async()=>[{address:"127.0.0.1"}], transport(200, "audio/mpeg")), "unroutable");
  assert.equal(calls,4);
});
