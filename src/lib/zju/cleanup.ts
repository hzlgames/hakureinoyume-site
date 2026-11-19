import fs from "node:fs/promises";
import path from "node:path";
import prisma from "../prisma";
import { ARTIFACT_TTL_MS, artifactCreatedAt, artifactsExpired } from "./artifacts";
import { REPLAY_FILES } from "./replay-transcripts";
import { getZjuDataRoot, asRecord, toJsonValue } from "./shared";

export async function cleanupZjuArtifacts(dataRoot = getZjuDataRoot()) {
  const root = path.resolve(dataRoot);
  const cutoff = new Date(Date.now() - ARTIFACT_TTL_MS);
  const jobs = await prisma.zjuToolJob.findMany({ where: { status: { notIn: ["queued", "running"] }, workDir: { not: null }, OR: [
    { replayTranscriptId: null, createdAt: { lte: cutoff } },
    { replayTranscriptId: { not: null }, finishedAt: { lte: cutoff } },
    { replayTranscriptId: { not: null }, finishedAt: null, createdAt: { lte: cutoff } }
  ] } });
  for (const job of jobs) {
    const dir = path.resolve(job.workDir!);
    const relative = path.relative(root, dir);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) continue;
    const output = asRecord(job.output);
    const files = job.replayTranscriptId && Array.isArray(output.files)
      ? output.files.filter(file => Object.values(REPLAY_FILES).some(name => asRecord(file).name === name)) : [];
    // Claim the exact generation before deleting its directory. A restored job
    // or freshly completed package must not be cleared by a stale cleanup read.
    const claimed = await prisma.zjuToolJob.updateMany({ where: { id: job.id, workDir: job.workDir, finishedAt: job.finishedAt, status: job.status }, data: { workDir: null, output: toJsonValue({ ...output, files, filesExpired: true }) } });
    if (claimed.count) await fs.rm(dir, { recursive: true, force: true });
  }
  // Also collect orphaned directories left by deleted accounts or interrupted jobs.
  for (const user of await fs.readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!user.isDirectory()) continue;
    const userDir = path.join(root, user.name);
    for (const entry of await fs.readdir(userDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const dir = path.join(userDir, entry.name);
      const job = await prisma.zjuToolJob.findUnique({ where: { id: entry.name } });
      if (job && (["queued", "running"].includes(job.status) || job.workDir && !artifactsExpired(artifactCreatedAt(job)))) continue;
      if ((await fs.stat(dir)).mtimeMs <= cutoff.getTime()) await fs.rm(dir, { recursive: true, force: true });
    }
  }
  return jobs.length;
}
