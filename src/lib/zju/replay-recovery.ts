// Only structured, allowlisted diagnostics may reach the journal. Never log an
// upstream message, stderr, URL, transcript, credential or raw Error object.
type FailureDetails = {
  stage: "submit" | "query" | "media" | "resolve";
  httpStatus?: number;
  providerCode?: string;
  providerLogId?: string;
  networkCode?: string;
  networkReason?: "timeout" | "transport";
  mediaReason?: "timeout" | "http" | "network" | "decode" | "empty" | "spawn";
  exitCode?: number;
};
export class ReplayOperationError extends Error {
  constructor(message: string, readonly retryable: boolean, readonly details: FailureDetails) {
    super(message);
    this.name = "ReplayOperationError";
  }
}
export function networkCode(error: unknown) {
  const code = (error as { cause?: { code?: unknown }; code?: unknown })?.cause?.code ?? (error as { code?: unknown })?.code;
  return typeof code === "string" && ["ECONNRESET", "ECONNREFUSED", "ETIMEDOUT", "EAI_AGAIN", "ENOTFOUND", "ENETUNREACH", "EPIPE", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_HEADERS_TIMEOUT", "UND_ERR_BODY_TIMEOUT", "UND_ERR_SOCKET"].includes(code) ? code : undefined;
}
export function replayDiagnostic(event: string, error: unknown, context: { transcriptId?: string; requestId?: string; startMs?: number; attempt?: number } = {}) {
  console.warn("[ZJU replay]", JSON.stringify({ event, ...context, ...(error instanceof ReplayOperationError ? error.details : { category: "internal" }) }));
}
export const REPLAY_RECOVERY_LIMIT = 5;
export const replayRetryDelay = (attempt: number) => Math.min(8 * 60000, 30000 * 2 ** Math.max(0, attempt - 1));
