import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import prisma from "../prisma";
import type { Prisma, ZjuReplayTranscript } from "../../generated/prisma/client";
import { ASR_QUEUE_LOCK, asrConcurrency, reserveAsrBudget, AsrBudgetError } from "./asr-budget";
import { loadSubtitleKey } from "./subtitle-worker";
import { authorizeReplay, synchronizeReplayJobs } from "./replay-transcripts";
import { replayDuration, replayPcm } from "./replay-media";
import { ZjuMediaAccessError } from "./subtitle-media";
import { pollRecording, submitRecording, recordingExports, recordingSubmitRejected, RECORDING_RESOURCE, type RecordingCue } from "./asr/recording";
import { exportReplayTranscriptJobs } from "./replay-exports";
import { pauseAlignedPcm, REPLAY_OVERLAP_MS, mergeReplayCues } from "./replay-chunks";
import { ReplayOperationError, networkCode, replayDiagnostic, REPLAY_RECOVERY_LIMIT, replayRetryDelay } from "./replay-recovery";
const ACTIVE = ["queued","running"];
const LEASE_MS = 30000;
export async function claimReplay(owner: string) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASR_QUEUE_LOCK})`;
    const now = new Date();
    const [live, replay] = await Promise.all([tx.zjuLiveSubtitle.count({ where: { status: "running", leaseUntil: { gt: now } } }),tx.zjuReplayTranscript.count({ where: { status: "running", leaseUntil: { gt: now } } })]);
    if (live + replay >= asrConcurrency()) return null;
    const row = await tx.zjuReplayTranscript.findFirst({ where: { OR: [{ status: "queued", OR: [{ retryAt: null }, { retryAt: { lte: now } }] },{ status: "succeeded" },{ status: "running", leaseUntil: { lt: now } }], jobs: { some: { status: { in: ACTIVE } } } }, orderBy: [{ updatedAt: "asc" }, { id: "asc" }] });
    if (!row) return null;
    return tx.zjuReplayTranscript.update({ where: { id: row.id }, data: { status: "running", generation: { increment: 1 }, leaseOwner: owner, leaseUntil: new Date(Date.now()+LEASE_MS), error: null } });
  });
}
function fence(row: ZjuReplayTranscript) { return { id: row.id, status: "running", generation: row.generation, leaseOwner: row.leaseOwner, leaseUntil: { gt: new Date() } }; }
async function lockedReplay(tx: Prisma.TransactionClient, row: ZjuReplayTranscript) {
  await tx.$queryRaw`SELECT id FROM "ZjuReplayTranscript" WHERE id = ${row.id} FOR UPDATE`;
  const current = await tx.zjuReplayTranscript.findFirst({ where: fence(row) });
  if (!current) throw new DOMException("转录已停止或租约失效。", "AbortError");
  return current;
}
export async function prepareReplayChunk(row: ZjuReplayTranscript, durationMs: number, audioStartMs = row.processedMs) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASR_QUEUE_LOCK})`;
    const current = await lockedReplay(tx,row);
    if (audioStartMs < 0 || audioStartMs > current.processedMs || current.processedMs-audioStartMs > REPLAY_OVERLAP_MS || audioStartMs+durationMs <= current.processedMs) throw new Error("音频分段时间无效。 ");
    const jobs = await tx.zjuToolJob.findMany({ where: { replayTranscriptId: row.id, status: { in: ACTIVE } }, select: { user: { select: { asrQuotaExempt: true } } } });
    if (!jobs.length) throw new DOMException("转录已中止。", "AbortError");
    const existing = await tx.zjuReplayTranscriptChunk.findUnique({ where: { transcriptId_startMs: { transcriptId: row.id, startMs: current.processedMs } } });
    if (existing && existing.status !== "rejected") return { chunk: existing, shouldSubmit: existing.status === "prepared" };
    await reserveAsrBudget(tx,durationMs,jobs.some(j=>j.user.asrQuotaExempt));
    // A recorded explicit refusal can be replaced when the user requests recovery.
    // Keep uncertain submissions query-only, even when the provider cannot find them.
    const data = { audioStartMs, durationMs, requestId: randomUUID(), resourceId: process.env.DOUBAO_ASR_RESOURCE_ID || RECORDING_RESOURCE, status: "prepared", submittedAt: new Date() };
    const chunk = existing
      ? await tx.zjuReplayTranscriptChunk.update({ where: { id: existing.id }, data: { ...data, cues: undefined, submissionHistory: [...(Array.isArray(existing.submissionHistory) ? existing.submissionHistory : []), { requestId: existing.requestId, resourceId: existing.resourceId, status: existing.status, submittedAt: existing.submittedAt.toISOString() }] as Prisma.InputJsonValue } })
      : await tx.zjuReplayTranscriptChunk.create({ data: { transcriptId: row.id, startMs: current.processedMs, ...data } });
    return { chunk, shouldSubmit: true };
  });
}
export async function beginReplaySubmission(row: ZjuReplayTranscript, chunkId: string) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASR_QUEUE_LOCK})`;
    await lockedReplay(tx,row);
    if (!await tx.zjuToolJob.count({ where: { replayTranscriptId: row.id, status: { in: ACTIVE } } })) throw new DOMException("转录已中止。", "AbortError");
    const updated = await tx.zjuReplayTranscriptChunk.updateMany({ where: { id: chunkId, transcriptId: row.id, status: "prepared" }, data: { status: "submitting" } });
    if (!updated.count) throw new DOMException("分段提交状态已改变。", "AbortError");
  });
}
export async function commitReplayChunk(row: ZjuReplayTranscript, chunkId: string, cues: RecordingCue[]) {
  return prisma.$transaction(async tx => {
    await lockedReplay(tx,row);
    const chunk = await tx.zjuReplayTranscriptChunk.findFirstOrThrow({ where: { id: chunkId, transcriptId: row.id } });
    await tx.zjuReplayTranscriptChunk.update({ where: { id: chunkId }, data: { status: "succeeded", cues: cues as Prisma.InputJsonValue } });
    const all = await tx.zjuReplayTranscriptChunk.findMany({ where: { transcriptId: row.id, status: "succeeded" }, orderBy: { startMs: "asc" } });
    const exports = recordingExports(mergeReplayCues(all.map(c=>({ startMs: c.startMs, audioStartMs: c.audioStartMs, cues: c.cues as RecordingCue[] ?? [] }))));
    return tx.zjuReplayTranscript.update({ where: { id: row.id }, data: { processedMs: chunk.audioStartMs+chunk.durationMs, retryCount: 0, retryAt: null, error: null, ...exports } });
  });
}
export type ReplayDependencies = { duration: typeof replayDuration; pcm: typeof replayPcm; submit: typeof submitRecording; poll: typeof pollRecording; export: (row: ZjuReplayTranscript, signal: AbortSignal) => Promise<void>; resolve: (row: ZjuReplayTranscript, signal: AbortSignal, refresh?: boolean) => Promise<string> };
const defaults: ReplayDependencies = { duration: replayDuration, pcm: replayPcm, submit: submitRecording, poll: pollRecording, export: exportReplayTranscriptJobs, resolve: async (row, signal, refresh) => {
  const jobs = await prisma.zjuToolJob.findMany({ where: { replayTranscriptId: row.id, status: { in: ACTIVE } }, select: { userId: true }, orderBy: { createdAt: "asc" } });
  let temporary = false;
  let mediaError: ZjuMediaAccessError | undefined;
  for (const {userId} of jobs) {
    signal.throwIfAborted();
    try { const lesson = await authorizeReplay(userId,row.courseId,row.subId,refresh); signal.throwIfAborted(); return lesson.playbackUrl!; }
    catch (error) {
      signal.throwIfAborted();
      if (error instanceof ZjuMediaAccessError) {
        mediaError = error;
        temporary ||= error.retryable;
      }
      temporary ||= !!networkCode(error) || error instanceof Error && (error.name === "TimeoutError" || error instanceof TypeError || /HTTP (408|429|5\d\d)/.test(error.message));
    }
  }
  if (temporary) throw new ReplayOperationError("回放媒体或授权服务暂不可用，请稍后自动重试。", true, { stage: "resolve" });
  if (mediaError) throw mediaError;
  throw new Error("没有可访问此回放的有效请求者，请重新验证 ZJU 账号。");
} };
export async function readReplayMedia<T>(row: ZjuReplayTranscript, signal: AbortSignal, resolve: ReplayDependencies["resolve"], read: (url: string) => Promise<T>, retryDelayMs = 1000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    try {
      const url = await resolve(row,signal,attempt > 0);
      signal.throwIfAborted();
      return await read(url);
    } catch (error) {
      signal.throwIfAborted();
      if (!(error instanceof ReplayOperationError) || !error.retryable || attempt >= 2) throw error;
      replayDiagnostic("media-retry", error, { transcriptId: row.id, startMs: row.processedMs, attempt: attempt + 1 });
      await sleep(retryDelayMs * 2 ** attempt,undefined,{signal});
    }
  }
}
export async function runClaimedReplay(initial: ZjuReplayTranscript, apiKey: string, parent: AbortSignal, dependencies: ReplayDependencies = defaults, options: { maxChunks?: number } = {}) {
  let row = initial, busy = false, error: string | null = null, outcome = "queued";
  let completedChunks = 0;
  let activeRequestId: string | undefined;
  let recovery: { retryCount: number; retryAt: Date | null } | undefined;
  const abort = new AbortController(), signal = abort.signal;
  const stop = () => abort.abort(); parent.addEventListener("abort",stop,{once:true}); if (parent.aborted) stop();
  const renew = async () => {
    if (busy || signal.aborted) return; busy = true;
    try {
      const updated = await prisma.zjuReplayTranscript.updateMany({ where: { ...fence(row), jobs: { some: { status: { in: ACTIVE } } } }, data: { leaseUntil: new Date(Date.now()+LEASE_MS) } });
      if (!updated.count) abort.abort();
    } catch { abort.abort(); } finally { busy = false; }
  };
  const timer = setInterval(()=>void renew(),1000);
  try {
    if (!row.durationMs) {
      const durationMs = await readReplayMedia(row,signal,dependencies.resolve,url=>dependencies.duration(url,signal));
      const updated = await prisma.zjuReplayTranscript.updateMany({ where: fence(row), data: { durationMs } });
      if (!updated.count) throw new DOMException("转录已中止。","AbortError");
      row = { ...row, durationMs };
    }
    await synchronizeReplayJobs(row);
    while (row.processedMs < row.durationMs-100) {
      signal.throwIfAborted();
      const pending = await prisma.zjuReplayTranscriptChunk.findUnique({ where: { transcriptId_startMs: { transcriptId: row.id, startMs: row.processedMs } } });
      let chunk = pending;
      if (!chunk || chunk.status === "rejected" || chunk.status === "prepared") {
        // Resolve a fresh authorized URL for every chunk; never persist signed URLs.
        const preparedChunk = chunk?.status === "prepared" ? chunk : null;
        const audioStartMs = preparedChunk?.audioStartMs ?? Math.max(0,row.processedMs-REPLAY_OVERLAP_MS);
        let pcm: Buffer | null = await readReplayMedia(row,signal,dependencies.resolve,url=>dependencies.pcm(url,audioStartMs,preparedChunk?.durationMs ?? Math.min(60000,row.durationMs-audioStartMs),signal));
        const original = pcm;
        if (!preparedChunk) pcm = pauseAlignedPcm(pcm,audioStartMs+pcm.length/32 >= row.durationMs-100);
        if (preparedChunk && Math.abs(pcm.length/32-preparedChunk.durationMs) > 1) { original.fill(0); throw new ReplayOperationError("音频分段恢复读取不完整，未提交识别。", true, { stage: "media", mediaReason: "decode" }); }
        const durationMs = Math.round(pcm.length/32);
        if (durationMs <= 0 || durationMs > 60000) throw new Error("解码音频时长无效。");
        try {
          signal.throwIfAborted();
          const prepared = await prepareReplayChunk(row,durationMs,audioStartMs); chunk = prepared.chunk;
          activeRequestId = chunk.requestId;
          // Aborting after the reservation leaves a queryable id, never a blind paid retry.
          signal.throwIfAborted();
          if (prepared.shouldSubmit) {
            // A crash before this boundary leaves a safely resumable prepared
            // ID. At/after it, never guess whether the network accepted audio.
            await beginReplaySubmission(row,chunk.id);
            try {
              await dependencies.submit({ apiKey, requestId: chunk.requestId, resourceId: chunk.resourceId, pcm, signal, context: `${row.title.slice(0,64)}\n${row.txt.replace(/^\ufeff/,"").slice(-256)}` });
              await prisma.$transaction(async tx => { await lockedReplay(tx,row); await tx.zjuReplayTranscriptChunk.update({ where: { id: chunk!.id }, data: { status: "submitted" } }); });
            }
            catch (error) {
              if (recordingSubmitRejected(error)) {
                await prisma.$transaction(async tx => {
                  await lockedReplay(tx,row);
                  await tx.zjuReplayTranscriptChunk.update({ where: { id: chunk!.id }, data: { status: "rejected" } });
                });
              }
              signal.throwIfAborted();
              if (!(error instanceof ReplayOperationError) || !error.retryable) throw error;
              // Submission may have been accepted. Query this ID, never submit again.
              replayDiagnostic("submit-uncertain-query-original", error, { transcriptId: row.id, requestId: chunk.requestId, startMs: row.processedMs });
            }
          }
        } finally { original.fill(0); pcm = null; }
      }
      signal.throwIfAborted();
      activeRequestId = chunk!.requestId;
      const result = await dependencies.poll({ apiKey, requestId: chunk!.requestId, resourceId: chunk!.resourceId, durationMs: chunk!.durationMs, signal });
      row = await commitReplayChunk(row,chunk!.id,result.cues);
      await synchronizeReplayJobs(row);
      completedChunks++;
      // Small differences between container duration and decoded PCM are common.
      if (row.durationMs - row.processedMs < 100) break;
      if (completedChunks >= (options.maxChunks ?? Infinity)) break;
    }
    if (row.processedMs >= row.durationMs-100) {
      await dependencies.export(row,signal);
      outcome = "succeeded";
    }
    recovery = { retryCount: 0, retryAt: null };
  } catch (e) {
    if (!signal.aborted && !(e instanceof Error && e.name === "AbortError")) {
      replayDiagnostic("run-interrupted", e, { transcriptId: row.id, requestId: activeRequestId, startMs: row.processedMs, attempt: row.retryCount });
      outcome = e instanceof AsrBudgetError ? "limited" : "failed";
      error = e instanceof Error && /^(今日|火山引擎|当前分段|没有可访问|音频|回放|解码|识别结果|无法启动|无法确认)/.test(e.message) ? e.message : "转录暂时中断。已完成分段保留；重新导出会查询原任务，避免重复提交计费。";
      if (e instanceof ReplayOperationError && e.retryable && row.retryCount < REPLAY_RECOVERY_LIMIT) {
        const retryCount = row.retryCount + 1;
        recovery = { retryCount, retryAt: new Date(Date.now()+replayRetryDelay(retryCount)) };
        outcome = "queued";
        error = `转录暂时中断，已保存进度，约 ${replayRetryDelay(retryCount)/1000} 秒后自动重试（${retryCount}/${REPLAY_RECOVERY_LIMIT}）。已提交分段只查询原任务。`;
      }
    }
  } finally {
    clearInterval(timer); abort.abort(); parent.removeEventListener("abort",stop);
    const updated = await prisma.zjuReplayTranscript.updateMany({ where: { id: row.id, status: "running", leaseOwner: row.leaseOwner, generation: row.generation }, data: { status: outcome, error, leaseOwner: null, leaseUntil: null, ...recovery } });
    if (updated.count) await synchronizeReplayJobs(await prisma.zjuReplayTranscript.findUniqueOrThrow({ where: { id: row.id } }));
  }
}
export async function runReplayWorker(parent: AbortSignal, options: { apiKey?: string; claim?: typeof claimReplay; run?: typeof runClaimedReplay; intervalMs?: number } = {}) {
  const apiKey = options.apiKey ?? await loadSubtitleKey();
  const abort = new AbortController(), signal = abort.signal;
  const stop = () => abort.abort(); parent.addEventListener("abort",stop,{once:true}); if (parent.aborted) stop();
  const tasks = new Set<Promise<void>>();
  try {
    while (!signal.aborted) {
      const row = await (options.claim ?? claimReplay)(randomUUID());
      if (row) {
        const task = (options.run ?? runClaimedReplay)(row,apiKey,signal,defaults,{ maxChunks: 5 })
          .catch(() => console.error("Replay subtitle task stopped unexpectedly"))
          .finally(() => tasks.delete(task));
        tasks.add(task);
      }
      if (!signal.aborted) await sleep(options.intervalMs ?? 1000,undefined,{signal}).catch(()=>{});
    }
  } finally { abort.abort(); parent.removeEventListener("abort",stop); await Promise.allSettled(tasks); }
}
