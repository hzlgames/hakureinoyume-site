// Only expose bounded diagnostics: upstream errors can contain signed media URLs.
export class ZjuMediaAccessError extends Error {
  constructor(message: string, readonly reason: "http" | "invalid-response" | "timeout" | "network", readonly upstreamStatus?: number) {
    super(message);
    this.name = "ZjuMediaAccessError";
  }

  get status() { return this.reason === "timeout" ? 504 : 502; }
  get retryable() {
    return this.reason === "timeout" || this.reason === "network" ||
      this.reason === "http" && (this.upstreamStatus === 408 || this.upstreamStatus === 429 || (this.upstreamStatus ?? 0) >= 500);
  }
}

export async function verifySubtitleMediaAccess(url: string) {
  const parsed = new URL(url);
  if (!/^https?:$/.test(parsed.protocol) || parsed.username || parsed.password || !/\.cmc\.zju\.edu\.cn$/.test(parsed.hostname)) {
    throw new Error("课节媒体来源无效。");
  }
  let response: Response;
  try {
    response = await fetch(url, { headers: { Range: "bytes=0-0" }, signal: AbortSignal.timeout(15000) });
  } catch (error) {
    if (error instanceof Error && ["TimeoutError", "AbortError"].includes(error.name)) {
      throw new ZjuMediaAccessError("本站连接智云媒体服务器超时，请稍后重试。", "timeout");
    }
    throw new ZjuMediaAccessError("本站暂时无法连接智云媒体服务器，请稍后重试。", "network");
  }
  await response.body?.cancel().catch(() => {});
  if (!response.ok) {
    const message = [401, 403].includes(response.status)
      ? `智云媒体服务器拒绝本站读取此课节（HTTP ${response.status}）。请稍后重试，或前往智云课堂播放。`
      : `智云媒体服务暂不可用（HTTP ${response.status}），请稍后重试。`;
    throw new ZjuMediaAccessError(message, "http", response.status);
  }
  if (response.headers.get("content-type")?.toLowerCase().includes("text/html")) {
    throw new ZjuMediaAccessError("智云返回了网页而非课节媒体，请刷新课节后重试。", "invalid-response");
  }
}
