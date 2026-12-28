import { createHash } from "node:crypto";

type Client = { fetch(url: string, init?: RequestInit): Promise<Response> };
type PlaybackIdentity = { id: string; tenantId: string };
const PROFILE = "https://classroom.zju.edu.cn/userapi/v1/infosimple";
const asRecord = (value: unknown): Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const id = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
function isMediaUrl(url: URL) {
  return /^https?:$/.test(url.protocol) && !url.username && !url.password && /\.cmc\.zju\.edu\.cn$/.test(url.hostname);
}

// Match the official Player's OPEN_PLAY_AUTH transform. CDN auth_key alone is
// insufficient: replay requests also need a per-viewer, per-path `t` signature.
export function signReplayPlaybackUrl(value: string, identity: PlaybackIdentity, now = Date.now()) {
  const url = new URL(value);
  if (!isMediaUrl(url)) throw new Error("课节媒体来源无效。");
  if (!/^\d{1,30}$/.test(identity.id) || !/^\d{1,30}$/.test(identity.tenantId)) throw new Error("智云播放身份无效。");
  const timestamp = Math.floor(now / 1000);
  const digest = createHash("md5").update(url.pathname + identity.id + identity.tenantId + timestamp).digest("hex");
  url.searchParams.set("t", `${identity.id}-${timestamp}-${digest}`);
  return url.href;
}

export function createReplayPlaybackAuthorizer(client: Client, now = Date.now) {
  // This closure belongs to one authenticated client. Cache only its identity,
  // never a signed URL; failed identity reads can be retried on the next request.
  let profile: Promise<PlaybackIdentity> | undefined;
  async function loadIdentity(signal?: AbortSignal): Promise<PlaybackIdentity> {
    const timeout = AbortSignal.timeout(15000);
    const response = await client.fetch(PROFILE, { signal: signal ? AbortSignal.any([timeout, signal]) : timeout });
    if (!response.ok) throw new Error(`智云播放身份读取失败：HTTP ${response.status}`);
    const json = asRecord(await response.json().catch(() => { throw new Error("智云播放身份响应格式异常，请稍后重试。"); }));
    const params = asRecord(json.params);
    const identity = { id: id(params.id), tenantId: id(params.tenant_id) };
    if (Number(json.code) !== 200 || !/^\d{1,30}$/.test(identity.id) || !/^\d{1,30}$/.test(identity.tenantId)) {
      throw new Error("无法读取当前账号的智云播放身份，请刷新登录状态后重试。");
    }
    return identity;
  }
  return async (value: string, signal?: AbortSignal) => {
    signal?.throwIfAborted();
    // Preserve existing non-ZJU directory entries without disclosing a user's
    // playback identity to an unrelated host. Media authorization rejects them.
    if (!isMediaUrl(new URL(value))) return value;
    profile ??= loadIdentity(signal).catch(error => { profile = undefined; throw error; });
    const identity = await profile;
    signal?.throwIfAborted();
    return signReplayPlaybackUrl(value, identity, now());
  };
}
