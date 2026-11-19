import "dotenv/config";
import prisma from "../src/lib/prisma";
import { loadSubtitleKey } from "../src/lib/zju/subtitle-worker";
import { recordingHeaders } from "../src/lib/zju/asr/recording";
import { recoverMissingReplay } from "../src/lib/zju/replay-maintenance";

async function main() {
  const value = (name: string) => process.argv.find(arg=>arg.startsWith(`--${name}=`))?.slice(name.length+3);
  const transcriptId = value("transcript-id");
  if (!transcriptId) throw new Error("用法：npm run asr:recover -- --transcript-id=ID [--request-id=原ID --retry-missing --acknowledge-possible-charge]");
  const row = await prisma.zjuReplayTranscript.findUniqueOrThrow({ where: { id: transcriptId } });
  const chunk = await prisma.zjuReplayTranscriptChunk.findUniqueOrThrow({ where: { transcriptId_startMs: { transcriptId, startMs: row.processedMs } } });
  const response = await fetch("https://openspeech.bytedance.com/api/v3/auc/bigmodel/query", { method: "POST", headers: recordingHeaders(await loadSubtitleKey(),chunk.requestId,chunk.resourceId), body: "{}", signal: AbortSignal.timeout(30000) });
  const code = response.headers.get("X-Api-Status-Code");
  await response.body?.cancel();
  console.log(JSON.stringify({ transcriptId, status: row.status, chunkStatus: chunk.status, requestId: chunk.requestId, httpStatus: response.status, providerCode: code && /^\d{8}$/.test(code) ? code : null }));
  if (!process.argv.includes("--retry-missing")) return;
  if (response.status !== 200 || code !== "45000092" || value("request-id") !== chunk.requestId) throw new Error("原云端任务未确认不存在，或原 ID 不匹配，未重新提交。");
  console.log(JSON.stringify(await recoverMissingReplay({ transcriptId, expectedRequestId: chunk.requestId, providerCode: code, acknowledgePossibleCharge: process.argv.includes("--acknowledge-possible-charge") })));
}
void main().catch(()=>{ console.error("恢复检查失败；确认原 ID、任务状态、学校访问权限，以及 --acknowledge-possible-charge 标志。未输出凭据或原始响应。"); process.exitCode=1; }).finally(()=>prisma.$disconnect());
