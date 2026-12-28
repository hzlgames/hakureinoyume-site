import test from "node:test";
import assert from "node:assert/strict";
import { createReplayPlaybackAuthorizer, signReplayPlaybackUrl } from "../src/lib/zju/replay-playback";
import { createLiveApi } from "../src/lib/zju/live-core";

const media = "https://resource.cmc.zju.edu.cn/play/2/course.mp4";
const identity = { id: "12345", tenantId: "112" };
const now = 1795845000000;
const profile = () => Response.json({ code: 200, params: { id: 12345, tenant_id: "112" } });

test("replay playback matches the official player signature and preserves CDN authorization", () => {
  const signed = new URL(signReplayPlaybackUrl(media + "?auth_key=cdn-signed&clientUUID=viewer&t=expired", identity, now));
  assert.equal(signed.searchParams.get("t"), "12345-1795845000-df264d678bac9b7dbd5946d240aded85");
  assert.equal(signed.searchParams.getAll("t").length, 1);
  assert.equal(signed.searchParams.get("auth_key"), "cdn-signed");
  assert.equal(signed.searchParams.get("clientUUID"), "viewer");
  assert.notEqual(signReplayPlaybackUrl(media, identity, now), signReplayPlaybackUrl(media, { ...identity, id: "67890" }, now));
  for (const invalid of ["https://other.invalid/course.mp4", "https://user:secret@resource.cmc.zju.edu.cn/course.mp4", "ftp://resource.cmc.zju.edu.cn/course.mp4"]) {
    assert.throws(() => signReplayPlaybackUrl(invalid, identity, now), /来源无效/);
  }
});

test("one authenticated client shares its profile read, refreshes signatures and isolates other accounts", async () => {
  let clock = now, calls = 0;
  const authorize = createReplayPlaybackAuthorizer({ fetch: async () => { calls++; return profile(); } }, () => clock);
  const [first, second] = await Promise.all([authorize(media), authorize(media)]);
  assert.equal(calls, 1); assert.equal(first, second);
  clock += 1000;
  assert.notEqual(await authorize(media), first); assert.equal(calls, 1);
  const other = createReplayPlaybackAuthorizer({ fetch: async () => Response.json({ code: 200, params: { id: "67890", tenant_id: "112" } }) }, () => now);
  assert.notEqual(await other(media), first);
  assert.equal(await authorize("https://other.invalid/course.mp4"), "https://other.invalid/course.mp4");
  assert.equal(calls, 1);
});

test("identity failures cannot sign media, leak upstream bodies or poison retries", async () => {
  const responses = [
    new Response("private upstream body", { status: 503 }),
    new Response("private invalid JSON"),
    Response.json({ code: 401, params: { ...identity, tenant_id: 112 } }),
    Response.json({ code: 200, params: { id: "", tenant_id: 112 } }),
    profile()
  ];
  const authorize = createReplayPlaybackAuthorizer({ fetch: async () => responses.shift()! }, () => now);
  for (let i = 0; i < 4; i++) await assert.rejects(authorize(media), error => {
    assert.ok(error instanceof Error); assert.doesNotMatch(error.message, /private/); return true;
  });
  assert.equal(new URL(await authorize(media)).searchParams.has("t"), true);
  const aborted = new AbortController(); aborted.abort();
  await assert.rejects(authorize(media, aborted.signal), { name: "AbortError" });
});

test("cached lesson directories receive fresh playback signatures without signing live streams", async () => {
  let clock = now, directoryCalls = 0, profileCalls = 0;
  const api = createLiveApi({ fetch: async url => {
    if (url.endsWith("/infosimple")) { profileCalls++; return profile(); }
    if (url.includes("get-sub-info")) return Response.json({ data: { live_url: { output: { m3u8: "https://livepgc.cmc.zju.edu.cn/live.m3u8" } } } });
    directoryCalls++;
    return Response.json({ list: [{ sub_id: 1, status: 6, content: { playback: { url: media } } }] });
  } }, () => clock);
  const first = (await api.lessons("2"))[0].playbackUrl;
  clock += 1000;
  const second = (await api.lessons("2"))[0].playbackUrl;
  assert.notEqual(first, second); assert.equal(directoryCalls, 1); assert.equal(profileCalls, 1);
  assert.equal((await api.streams("1", "2", "course_live"))[0].url, "https://livepgc.cmc.zju.edu.cn/live.m3u8");
});
