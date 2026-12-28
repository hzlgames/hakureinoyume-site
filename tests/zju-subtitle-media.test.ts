import test from "node:test";
import assert from "node:assert/strict";
import { verifySubtitleMediaAccess, ZjuMediaAccessError } from "../src/lib/zju/subtitle-media";

const url = "https://resource.cmc.zju.edu.cn/replay.mp4?auth_key=private-test-signature";

test("media probe accepts partial media and cancels the body without downloading the file", async t => {
  let cancelled = false;
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("range"), "bytes=0-0");
    return new Response(new ReadableStream({ cancel() { cancelled = true; } }), { status: 206, headers: { "Content-Type": "video/mp4" } });
  });
  await verifySubtitleMediaAccess(url);
  assert.equal(cancelled, true);
});

test("upstream HTTP failures describe the media service, preserve status and do not expose signed URLs", async t => {
  for (const status of [401, 403, 404, 429, 500, 503]) {
    t.mock.method(globalThis, "fetch", async () => new Response("private upstream body", { status }));
    await assert.rejects(verifySubtitleMediaAccess(url), error => {
      assert.ok(error instanceof ZjuMediaAccessError);
      assert.equal(error.upstreamStatus, status);
      assert.equal(error.status, 502);
      assert.equal(error.retryable, status === 429 || status >= 500);
      assert.match(error.message, new RegExp(`HTTP ${status}`));
      assert.doesNotMatch(error.message, /当前账号|private|auth_key|https?:/);
      return true;
    });
    t.mock.restoreAll();
  }
});

test("HTML success responses and transport failures have distinct, safe messages", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("private login page", { headers: { "Content-Type": "Text/Html; charset=utf-8" } }));
  await assert.rejects(verifySubtitleMediaAccess(url), { reason: "invalid-response", status: 502, retryable: false });
  for (const [name, reason, status] of [["TimeoutError", "timeout", 504], ["TypeError", "network", 502]] as const) {
    t.mock.method(globalThis, "fetch", async () => { const error = new Error(url); error.name = name; throw error; });
    await assert.rejects(verifySubtitleMediaAccess(url), error => {
      assert.ok(error instanceof ZjuMediaAccessError);
      assert.equal(error.reason, reason);
      assert.equal(error.status, status);
      assert.equal(error.retryable, true);
      assert.doesNotMatch(error.message, /auth_key|https?:/);
      return true;
    });
    t.mock.restoreAll();
  }
});

test("invalid media origins fail before any request", async t => {
  t.mock.method(globalThis, "fetch", async () => { throw new Error("must not fetch"); });
  for (const invalid of ["http://127.0.0.1/private", "https://resource.cmc.zju.edu.cn.evil.invalid/replay.mp4", "ftp://resource.cmc.zju.edu.cn/replay.mp4", "https://user:password@resource.cmc.zju.edu.cn/replay.mp4"]) {
    await assert.rejects(verifySubtitleMediaAccess(invalid), /来源无效/);
  }
});
