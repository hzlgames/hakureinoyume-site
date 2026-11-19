import { randomUUID } from "node:crypto";
import prisma from "../prisma";
import { ASR_QUEUE_LOCK, reserveAsrBudget } from "./asr-budget";
import { authorizeReplay } from "./replay-transcripts";
import type { Prisma } from "../../generated/prisma/client";

// Operator-only recovery. The CLI queries the original ID before calling this;
// missing after a send is deliberately never an automatic paid retry.
export async function recoverMissingReplay(input: { transcriptId: string; expectedRequestId: string; providerCode: string; acknowledgePossibleCharge: boolean }, authorize = authorizeReplay) {
  if (!input.acknowledgePossibleCharge || input.providerCode !== "45000092") throw new Error("必须先查询原 ID，并明确确认可能重复计费后才能人工恢复。");
  const row = await prisma.zjuReplayTranscript.findUniqueOrThrow({ where: { id: input.transcriptId }, include: { jobs: { orderBy: { createdAt: "desc" } } } });
  if (row.status !== "failed" || row.leaseOwner) throw new Error("只能恢复已停止的失败任务。");
  const jobs = [...new Map(row.jobs.filter(j=>j.status === "failed").map(j=>[j.userId,row.jobs.find(k=>k.userId===j.userId)!])).values()].filter(j=>j.status === "failed");
  if (!jobs.length) throw new Error("没有可恢复的失败请求；已取消的请求不会重新启动。");
  for (const job of jobs) await authorize(job.userId,row.courseId,row.subId,true);
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ASR_QUEUE_LOCK})`;
    await tx.$queryRaw`SELECT id FROM "ZjuReplayTranscript" WHERE id = ${row.id} FOR UPDATE`;
    const current = await tx.zjuReplayTranscript.findUniqueOrThrow({ where: { id: row.id } });
    if (current.status !== "failed" || current.generation !== row.generation || current.leaseOwner) throw new Error("任务状态已改变，请重新检查。");
    const chunk = await tx.zjuReplayTranscriptChunk.findFirstOrThrow({ where: { transcriptId: row.id, startMs: current.processedMs, requestId: input.expectedRequestId, status: { in: ["submitting", "submitted"] } } });
    const requestId = randomUUID();
    const exempt = await tx.user.count({ where: { id: { in: jobs.map(job=>job.userId) }, asrQuotaExempt: true } }) > 0;
    await reserveAsrBudget(tx,chunk.durationMs,exempt);
    await tx.zjuReplayTranscriptChunk.update({ where: { id: chunk.id }, data: {
      // Keep the old conservative reservation and audit the acknowledged charge.
      status: "prepared", requestId, submittedAt: new Date(),
      submissionHistory: [...(Array.isArray(chunk.submissionHistory) ? chunk.submissionHistory : []), { requestId: chunk.requestId, resourceId: chunk.resourceId, submittedAt: chunk.submittedAt.toISOString(), status: chunk.status, recovery: "operator-confirmed-missing", providerCode: input.providerCode, acknowledgedPossibleCharge: true, recoveredAt: new Date().toISOString() }] as Prisma.InputJsonValue
    } });
    await tx.zjuReplayTranscript.update({ where: { id: row.id }, data: { status: "queued", retryAt: null, retryCount: 0, error: null } });
    for (const job of jobs) await tx.zjuToolJob.updateMany({ where: { id: job.id, status: "failed" }, data: { status: "queued", finishedAt: null, exitCode: null, error: null, logs: "维护人员已核对原云端任务并确认重新提交；已完成字幕保留。" } });
    return { transcriptId: row.id, previousRequestId: chunk.requestId, requestId, resumedJobs: jobs.length };
  });
}
