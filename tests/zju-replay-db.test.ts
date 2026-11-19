import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import prisma from "../src/lib/prisma";
import { reserveAsrBudget } from "../src/lib/zju/asr-budget";
import { createReplayTranscriptJob, cancelReplayJob } from "../src/lib/zju/replay-transcripts";
import { claimReplay, prepareReplayChunk, beginReplaySubmission, commitReplayChunk, runClaimedReplay, runReplayWorker, readReplayMedia, type ReplayDependencies } from "../src/lib/zju/replay-worker";
import { recoverMissingReplay } from "../src/lib/zju/replay-maintenance";
import { cleanupZjuArtifacts } from "../src/lib/zju/cleanup";
import { artifactCreatedAt, artifactsExpired, ARTIFACT_TTL_MS } from "../src/lib/zju/artifacts";
import { ReplayOperationError, REPLAY_RECOVERY_LIMIT } from "../src/lib/zju/replay-recovery";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { exportReplayTranscriptJobs } from "../src/lib/zju/replay-exports";
import { replayOutput } from "../src/lib/zju/replay-transcripts";
import { claimSubtitle } from "../src/lib/zju/subtitle-worker";
const enabled = process.env.ZJU_SUBTITLE_DB_TESTS === "1";
if (enabled && !new URL(process.env.DATABASE_URL!).pathname.startsWith("/hakurei_subtitles_regression_")) throw new Error("Use an isolated regression database.");
test("shared replay lifecycle, common budget, exemption, crash recovery and timely cancellation",{skip:!enabled},async t=>{
  const users = [randomUUID(),randomUUID()], now=new Date(),oldBudget=process.env.ZJU_SUBTITLE_DAILY_MINUTES,oldMax=process.env.ZJU_SUBTITLE_MAX_CONCURRENT;
  for(const [i,id] of users.entries())await prisma.user.create({data:{id,name:`Replay fixture ${i}`,email:`${id}@example.invalid`,emailVerified:true,createdAt:now,updatedAt:now,asrQuotaExempt:i===1}});
  const authorize = async(_userId:string,courseId:string,subId:string)=>({courseId,subId,title:"测试课程",status:"6",type:"course_live",playbackUrl:"https://fixture.cmc.zju.edu.cn/replay.mp4",startAt:0,room:""});
  const finishExports: ReplayDependencies["export"] = async row => { await prisma.zjuToolJob.updateMany({where:{replayTranscriptId:row.id,status:{in:["queued","running"]}},data:{status:"succeeded",output:replayOutput(row)}}); };
  const ids:string[]=[];let counter=0;
  const join=async(userIndex=0)=>{const job=await createReplayTranscriptJob({userId:users[userIndex],courseId:"999",subId:String(++counter)},authorize);ids.push(job.replayTranscriptId!);return job;};
  try {
    await t.test("two users join one lesson; cancelling one preserves the other, cancelling last fences the worker",async()=>{
      const a=await join(),input={userId:users[1],courseId:"999",subId:String(counter)};
      const others=await Promise.all(Array.from({length:8},()=>createReplayTranscriptJob(input,authorize)));
      assert.ok(others.every(j=>j.replayTranscriptId===a.replayTranscriptId));assert.equal(new Set(others.map(j=>j.id)).size,1);
      const claims=await Promise.all(Array.from({length:8},()=>claimReplay(randomUUID())));assert.equal(claims.filter(Boolean).length,1);const row=claims.find(Boolean)!;
      await cancelReplayJob(users[0],a.id);assert.equal((await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}})).status,"running");
      await cancelReplayJob(users[1],others[0].id);assert.equal((await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}})).status,"idle");
      await assert.rejects(prepareReplayChunk(row,1000),{name:"AbortError"});
      await assert.rejects(createReplayTranscriptJob({...input,subId:"unauthorized"},async()=>{throw Error("denied")}),/denied/);
    });
    await t.test("live and replay share atomic concurrency slots in both directions",async()=>{
      process.env.ZJU_SUBTITLE_MAX_CONCURRENT="1";const job=await join();
      const live=await prisma.zjuLiveSubtitle.create({data:{lessonKey:randomUUID(),courseId:"9",subId:"8",type:"course_live",title:"直播",expiresAt:new Date(Date.now()+60000),viewers:{create:{userId:users[0],clientId:randomUUID()}}}});
      try{const claim=await claimSubtitle(randomUUID());assert.equal(claim?.id,live.id);assert.equal(await claimReplay(randomUUID()),null);await prisma.zjuLiveSubtitle.update({where:{id:live.id},data:{status:"idle"}});const replay=await claimReplay(randomUUID());assert.equal(replay?.id,job.replayTranscriptId);await prisma.zjuLiveSubtitle.update({where:{id:live.id},data:{status:"queued"}});assert.equal(await claimSubtitle(randomUUID()),null);await cancelReplayJob(users[0],job.id);}finally{await prisma.zjuLiveSubtitle.delete({where:{id:live.id}});delete process.env.ZJU_SUBTITLE_MAX_CONCURRENT;}
    });
    await t.test("ordinary pool cannot overspend; exempt user is tracked separately and bypasses exhausted pool",async()=>{
      process.env.ZJU_SUBTITLE_DAILY_MINUTES="1";const day=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Shanghai"}).format(new Date());await prisma.zjuLiveSubtitleDailyUsage.deleteMany({where:{day}});
      const attempts=await Promise.allSettled(Array.from({length:3},()=>prisma.$transaction(tx=>reserveAsrBudget(tx,30000,false))));assert.equal(attempts.filter(a=>a.status==="fulfilled").length,2);
      const admin=await join(1),row=await claimReplay(randomUUID());assert.equal(row?.id,admin.replayTranscriptId);await prepareReplayChunk(row!,60000);
      const used=await prisma.zjuLiveSubtitleDailyUsage.findUniqueOrThrow({where:{day}});assert.equal(used.audioMs,60000);assert.equal(used.exemptAudioMs,60000);
      await cancelReplayJob(users[1],admin.id);await prisma.zjuLiveSubtitleDailyUsage.deleteMany({where:{day}});process.env.ZJU_SUBTITLE_DAILY_MINUTES="120";
    });
    await t.test("lease takeover queries saved task instead of paying again; successful results persist and are reused",async()=>{
      const job=await join(),old=await claimReplay(randomUUID());await prisma.zjuReplayTranscript.update({where:{id:old!.id},data:{durationMs:1000}});
      const prepared=await prepareReplayChunk(old!,1000);assert.equal(prepared.shouldSubmit,true);
      await beginReplaySubmission(old!,prepared.chunk.id);
      await prisma.zjuReplayTranscript.update({where:{id:old!.id},data:{leaseUntil:new Date(Date.now()-1000)}});const replacement=(await claimReplay(randomUUID()))!;
      await assert.rejects(commitReplayChunk(old!,prepared.chunk.id,[]),{name:"AbortError"});let submissions=0,queries=0;
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,pcm:async()=>{throw Error("must not decode again")},submit:async()=>{submissions++},poll:async options=>{queries++;assert.equal(options.requestId,prepared.chunk.requestId);return{text:"持久字幕",cues:[{startMs:0,endMs:1000,text:"持久字幕"}]}},resolve:async()=>"unused"};
      await runClaimedReplay(replacement,"fixture",new AbortController().signal,deps);assert.equal(submissions,0);assert.equal(queries,1);
      const saved=await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:old!.id}});assert.equal(saved.status,"succeeded");assert.ok(saved.srt.includes("持久字幕"));
      const second=await createReplayTranscriptJob({userId:users[1],courseId:"999",subId:String(counter)},authorize);assert.equal(second.replayTranscriptId,job.replayTranscriptId);assert.equal(second.status,"queued");const cached=(await claimReplay(randomUUID()))!;assert.equal(cached.id,saved.id);await runClaimedReplay(cached,"fixture",new AbortController().signal,deps);assert.equal(submissions,0);assert.equal(queries,1);assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:second.id}})).status,"succeeded");assert.equal(await claimReplay(randomUUID()),null);
    });
    await t.test("explicit resource rejection persists and a new user retry replaces only that rejected ID",async()=>{
      const job=await join(),row=(await claimReplay(randomUUID()))!;let submitted=0,polled=0;
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,pcm:async()=>Buffer.alloc(32000),resolve:async()=>"unused",submit:async()=>{submitted++;throw new ReplayOperationError("火山引擎拒绝访问",false,{stage:"submit",httpStatus:403,providerCode:"45000030"});},poll:async()=>{polled++;return{text:"恢复",cues:[{startMs:0,endMs:1000,text:"恢复"}]};}};
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps);
      const rejected=await prisma.zjuReplayTranscriptChunk.findFirstOrThrow({where:{transcriptId:row.id}});
      assert.equal(rejected.status,"rejected");assert.equal(polled,0);
      assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"failed");
      await createReplayTranscriptJob({userId:users[0],courseId:"999",subId:String(counter)},authorize);
      const resumed=(await claimReplay(randomUUID()))!;
      await runClaimedReplay(resumed,"fixture",new AbortController().signal,{...deps,submit:async options=>{submitted++;assert.notEqual(options.requestId,rejected.requestId);}});
      assert.equal(submitted,2);assert.equal(polled,1);
      const recovered=await prisma.zjuReplayTranscriptChunk.findFirstOrThrow({where:{transcriptId:row.id}});
      assert.ok(JSON.stringify(recovered.submissionHistory).includes(rejected.requestId));
      assert.equal((await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}})).status,"succeeded");
    });
    await t.test("last cancellation aborts decoding within two seconds and prevents any paid submission",async()=>{
      const job=await join(),row=(await claimReplay(randomUUID()))!;let decoded=false,submissions=0;
      const deps:ReplayDependencies={export:finishExports,duration:async()=>60000,pcm:async(_url,_start,_duration,signal)=>{decoded=true;await new Promise<void>((_resolve,reject)=>{signal.addEventListener("abort",()=>reject(new DOMException("Stopped","AbortError")),{once:true});});return Buffer.alloc(1)},submit:async()=>{submissions++},poll:async()=>({text:"",cues:[]}),resolve:async()=>"unused"};
      const run=runClaimedReplay(row,"fixture",new AbortController().signal,deps);while(!decoded)await new Promise(r=>setTimeout(r,20));const stopped=Date.now();await cancelReplayJob(users[0],job.id);await run;assert.ok(Date.now()-stopped<2200);assert.equal(submissions,0);assert.equal(await prisma.zjuReplayTranscriptChunk.count({where:{transcriptId:row.id}}),0);
    });
    await t.test("packaging restart reuses saved ASR, preserves PPT and does not turn package failures into paid retries",async()=>{
      const root=await fs.mkdtemp(path.join(os.tmpdir(),"replay-packaging-"));
      try {
        const job=await join(),row=(await claimReplay(randomUUID()))!;
        const chunk=await prepareReplayChunk(row,1000);const done=await commitReplayChunk(row,chunk.chunk.id,[{startMs:0,endMs:1000,text:"火山替换字幕"}]);
        await prisma.zjuReplayTranscript.update({where:{id:row.id},data:{durationMs:1000,processedMs:950,leaseUntil:new Date(Date.now()-1)}});
        const replacement=(await claimReplay(randomUUID()))!;
        const bad=async()=>{throw Error("ASR must not run during cached export")};
        const fail:ReplayDependencies={duration:bad,pcm:bad,submit:bad,poll:bad,resolve:bad,export:async(r,s)=>exportReplayTranscriptJobs(r,s,{root,client:async()=>{throw Error("PPT unavailable")}})};
        await runClaimedReplay(replacement,"fixture",new AbortController().signal,fail);
        assert.equal((await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}})).status,"succeeded");assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"failed");
        const next=await createReplayTranscriptJob({userId:users[1],courseId:"999",subId:String(counter)},authorize);assert.equal(next.status,"queued");
        const cached=(await claimReplay(randomUUID()))!;let schoolCaptions=0;
        await runClaimedReplay(cached,"fixture",new AbortController().signal,{...fail,export:async(r,s)=>exportReplayTranscriptJobs(r,s,{root,client:async()=>({fetch:async url=>{if(url.includes("search-ppt"))return Response.json({list:[{created_sec:0,content:{pptimgurl:"https://fixture.invalid/slide"}}]});if(url.includes("search-trans-result"))schoolCaptions++;return new Response(new Uint8Array([137,80,78,71]));}})})});
        const saved=await prisma.zjuToolJob.findUniqueOrThrow({where:{id:next.id}});assert.equal(saved.status,"succeeded");assert.equal(schoolCaptions,0);
        assert.ok((await fs.readFile(path.join(saved.workDir!,"测试课程.md"),"utf8")).includes("火山替换字幕"));assert.ok(done.srt.includes("火山替换字幕"));assert.equal(await prisma.zjuReplayTranscriptChunk.count({where:{transcriptId:row.id}}),1);
      }finally{await fs.rm(root,{recursive:true,force:true});}
    });
    await t.test("cancelling one user's PPT export stops its download and still finishes another user's package",async()=>{
      const root=await fs.mkdtemp(path.join(os.tmpdir(),"replay-package-cancel-"));
      try {
        const first=await join(),second=await createReplayTranscriptJob({userId:users[1],courseId:"999",subId:String(counter)},authorize),row=(await claimReplay(randomUUID()))!;
        await prisma.zjuReplayTranscript.update({where:{id:row.id},data:{durationMs:1000,processedMs:1000,srt:"字幕",txt:"字幕"}});let downloading=false;
        const exporting=exportReplayTranscriptJobs({...row,durationMs:1000,processedMs:1000},new AbortController().signal,{root,client:async userId=>({fetch:async(_url,options)=>{
          if(userId===users[0]){downloading=true;await new Promise<void>((_r,reject)=>options!.signal!.addEventListener("abort",()=>reject(new DOMException("Stopped","AbortError")),{once:true}));}
          return Response.json({list:[]});
        }})});
        while(!downloading)await new Promise(r=>setTimeout(r,10));const cancelledAt=Date.now();await cancelReplayJob(users[0],first.id);await exporting;
        assert.ok(Date.now()-cancelledAt<2200);assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:first.id}})).status,"cancelled");assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:second.id}})).status,"succeeded");
        await prisma.zjuReplayTranscript.update({where:{id:row.id},data:{status:"succeeded",leaseOwner:null,leaseUntil:null}});
      }finally{await fs.rm(root,{recursive:true,force:true});}
    });
    await t.test("media retry refreshes authorization and cancellation stops the backoff",async()=>{
      const job=await join(),row=(await claimReplay(randomUUID()))!,refreshes:boolean[]=[];let reads=0;
      const resolve:ReplayDependencies["resolve"]=async(_r,_s,refresh)=>{refreshes.push(!!refresh);return `authorized-${refreshes.length}`;};
      const result=await readReplayMedia(row,new AbortController().signal,resolve,async url=>{reads++;assert.equal(url,`authorized-${reads}`);if(reads<3)throw new ReplayOperationError("音频读取超时。",true,{stage:"media",mediaReason:"timeout"});return "decoded";},1);
      assert.equal(result,"decoded");assert.deepEqual(refreshes,[false,true,true]);
      const abort=new AbortController();let attempts=0;
      const pending=readReplayMedia(row,abort.signal,resolve,async()=>{attempts++;setTimeout(()=>abort.abort(),10);throw new ReplayOperationError("音频读取超时。",true,{stage:"media"});},10000);
      await assert.rejects(pending,{name:"AbortError"});assert.equal(attempts,1);await cancelReplayJob(users[0],job.id);
    });
    await t.test("lost submit acknowledgement queries the accepted ID without resubmitting or charging twice",async()=>{
      const job=await join(1),row=(await claimReplay(randomUUID()))!;let submissions=0,queries=0,requestId="";
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,pcm:async()=>Buffer.alloc(32000),resolve:async()=>"unused",
        submit:async options=>{submissions++;requestId=options.requestId;throw new ReplayOperationError("火山引擎连接暂时中断。",true,{stage:"submit"});},
        poll:async options=>{queries++;assert.equal(options.requestId,requestId);return{text:"恢复",cues:[{startMs:0,endMs:1000,text:"恢复"}]};}};
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps);
      assert.equal(submissions,1);assert.equal(queries,1);assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"succeeded");assert.equal(await prisma.zjuReplayTranscriptChunk.count({where:{transcriptId:row.id}}),1);
    });
    await t.test("transient query failure persists delayed recovery, survives takeover and reuses the reserved request",async()=>{
      const job=await join(1),row=(await claimReplay(randomUUID()))!;let submissions=0,requestId="";
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,pcm:async()=>Buffer.alloc(32000),resolve:async()=>"unused",submit:async options=>{submissions++;requestId=options.requestId;},poll:async()=>{throw new ReplayOperationError("火山引擎请求未获确认。",true,{stage:"query",httpStatus:503});}};
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps);
      const waiting=await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}});assert.equal(waiting.status,"queued");assert.equal(waiting.retryCount,1);assert.ok(waiting.retryAt!.getTime()>Date.now());assert.equal(await claimReplay(randomUUID()),null);
      const waitingJob=await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(waitingJob.status,"queued");assert.equal(waitingJob.finishedAt,null);assert.ok(waitingJob.logs.includes("自动重试"));
      await prisma.zjuReplayTranscript.update({where:{id:row.id},data:{retryAt:new Date(Date.now()-1)}});const resumed=(await claimReplay(randomUUID()))!;assert.equal(resumed.generation,row.generation+1);assert.equal(resumed.retryCount,1);
      await runClaimedReplay(resumed,"fixture",new AbortController().signal,{...deps,pcm:async()=>{throw Error("must not decode a submitted chunk")},poll:async options=>{assert.equal(options.requestId,requestId);return{text:"恢复",cues:[{startMs:0,endMs:1000,text:"恢复"}]};}});
      const done=await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}});assert.equal(done.status,"succeeded");assert.equal(done.retryCount,0);assert.equal(done.retryAt,null);assert.equal(submissions,1);assert.equal(await prisma.zjuReplayTranscriptChunk.count({where:{transcriptId:row.id}}),1);
    });
    await t.test("recovery limit stops persistent failures and cancellation revokes a queued retry",async()=>{
      const job=await join(),claimed=(await claimReplay(randomUUID()))!;
      const row=await prisma.zjuReplayTranscript.update({where:{id:claimed.id},data:{durationMs:1000,retryCount:REPLAY_RECOVERY_LIMIT}});const prepared=await prepareReplayChunk(row,1000);await beginReplaySubmission(row,prepared.chunk.id);
      const bad=async()=>{throw Error("must only query existing task")};
      await runClaimedReplay(row,"fixture",new AbortController().signal,{export:finishExports,duration:bad,pcm:bad,resolve:bad,submit:bad,poll:async()=>{throw new ReplayOperationError("火山引擎请求未获确认。",true,{stage:"query"});}});
      assert.equal((await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}})).status,"failed");assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"failed");assert.equal(await claimReplay(randomUUID()),null);
      const next=await join();await prisma.zjuReplayTranscript.update({where:{id:next.replayTranscriptId!},data:{retryAt:new Date(Date.now()+60000),retryCount:1}});await cancelReplayJob(users[0],next.id);await prisma.zjuReplayTranscript.update({where:{id:next.replayTranscriptId!},data:{retryAt:new Date(0)}});assert.equal(await claimReplay(randomUUID()),null);
    });
    await t.test("crash before the network boundary resumes the same prepared ID without another reservation",async()=>{
      const job=await join(1),old=(await claimReplay(randomUUID()))!;
      await prisma.zjuReplayTranscript.update({where:{id:old.id},data:{durationMs:1000}});
      const prepared=await prepareReplayChunk(old,1000);assert.equal(prepared.chunk.status,"prepared");
      const before=await prisma.zjuLiveSubtitleDailyUsage.findMany();
      await prisma.zjuReplayTranscript.update({where:{id:old.id},data:{leaseUntil:new Date(0)}});
      const resumed=(await claimReplay(randomUUID()))!;let submissions=0;
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,resolve:async()=>"unused",pcm:async()=>Buffer.alloc(32000),submit:async options=>{submissions++;assert.equal(options.requestId,prepared.chunk.requestId);},poll:async()=>({text:"恢复",cues:[{startMs:0,endMs:1000,text:"恢复"}]})};
      await assert.rejects(beginReplaySubmission(old,prepared.chunk.id),{name:"AbortError"});
      await runClaimedReplay(resumed,"fixture",new AbortController().signal,deps);
      assert.equal(submissions,1);assert.deepEqual(await prisma.zjuLiveSubtitleDailyUsage.findMany(),before);
      assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"succeeded");
    });
    await t.test("missing uncertain submission requires operator acknowledgement and preserves cancelled requests and history",async()=>{
      const job=await join(1),other=await createReplayTranscriptJob({userId:users[0],courseId:"999",subId:String(counter)},authorize),row=(await claimReplay(randomUUID()))!;
      await cancelReplayJob(users[0],other.id);
      const deps:ReplayDependencies={export:finishExports,duration:async()=>1000,resolve:async()=>"unused",pcm:async()=>Buffer.alloc(32000),submit:async()=>{},poll:async()=>{throw new ReplayOperationError("当前分段需要维护核对",false,{stage:"query",providerCode:"45000092"});}};
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps);
      const original=await prisma.zjuReplayTranscriptChunk.findFirstOrThrow({where:{transcriptId:row.id}});
      const input={transcriptId:row.id,expectedRequestId:original.requestId,providerCode:"45000092",acknowledgePossibleCharge:true};
      await assert.rejects(recoverMissingReplay({...input,acknowledgePossibleCharge:false},authorize),/确认/);
      await assert.rejects(recoverMissingReplay({...input,expectedRequestId:"wrong"},authorize));
      await recoverMissingReplay(input,authorize);
      const replacement=await prisma.zjuReplayTranscriptChunk.findUniqueOrThrow({where:{id:original.id}});
      assert.notEqual(replacement.requestId,original.requestId);assert.equal(replacement.status,"prepared");assert.ok(JSON.stringify(replacement.submissionHistory).includes(original.requestId));
      const resumed=(await claimReplay(randomUUID()))!;
      await runClaimedReplay(resumed,"fixture",new AbortController().signal,{...deps,poll:async()=>({text:"恢复",cues:[{startMs:0,endMs:1000,text:"恢复"}]})});
      assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"succeeded");assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:other.id}})).status,"cancelled");
    });
    await t.test("chunk quantum yields to another lesson while retaining committed progress",async()=>{
      const first=await join(1),second=await join(1),row=(await claimReplay(randomUUID()))!;
      assert.equal(row.id,first.replayTranscriptId);
      const deps:ReplayDependencies={export:finishExports,duration:async()=>120000,pcm:async()=>Buffer.alloc(60000*32,0x11),resolve:async()=>"unused",submit:async()=>{},poll:async()=>({text:"字幕",cues:[{startMs:0,endMs:60000,text:"字幕"}]})};
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps,{maxChunks:1});
      const waiting=await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}});assert.equal(waiting.status,"queued");assert.equal(waiting.processedMs,60000);
      const next=(await claimReplay(randomUUID()))!;assert.equal(next.id,second.replayTranscriptId);
      await cancelReplayJob(users[1],second.id);await cancelReplayJob(users[1],first.id);
    });
    await t.test("scheduler starts two different lessons concurrently and shutdown drains both",async()=>{
      const first=await join(1),second=await join(1),abort=new AbortController();let active=0,maximum=0;
      const running=runReplayWorker(abort.signal,{apiKey:"fixture",intervalMs:1,run:async(_row,_key,signal,_deps,options)=>{
        assert.equal(options?.maxChunks,5);active++;maximum=Math.max(maximum,active);
        await new Promise<void>(resolve=>{signal.addEventListener("abort",()=>resolve(),{once:true});if(signal.aborted)resolve();});active--;
      }});
      try{const started=Date.now();while(active<2&&Date.now()-started<3000)await new Promise(r=>setTimeout(r,10));assert.equal(active,2);assert.equal(maximum,2);}
      finally{abort.abort();await running;await cancelReplayJob(users[1],first.id);await cancelReplayJob(users[1],second.id);}
      assert.equal(active,0);
    });
    await t.test("restored old replay package survives cleanup until its generation is old; active exports are protected",async()=>{
      const root=await fs.mkdtemp(path.join(os.tmpdir(),"replay-expiry-"));
      try{
        const job=await join(1),row=(await claimReplay(randomUUID()))!,old=new Date(Date.now()-30*86400000);
        await prisma.zjuToolJob.update({where:{id:job.id},data:{createdAt:old}});
        await exportReplayTranscriptJobs({...row,processedMs:1000,durationMs:1000,srt:"字幕",txt:"字幕"},new AbortController().signal,{root,client:async()=>({fetch:async()=>Response.json({list:[]})})});
        await prisma.zjuReplayTranscript.update({where:{id:row.id},data:{status:"succeeded",leaseOwner:null,leaseUntil:null}});
        const saved=await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}});assert.ok(saved.workDir);assert.equal(artifactsExpired(artifactCreatedAt(saved)),false);
        await fs.utimes(path.dirname(saved.workDir!),old,old);
        await cleanupZjuArtifacts(root);assert.ok((await fs.stat(saved.workDir!)).isDirectory());
        const expired=new Date(Date.now()-ARTIFACT_TTL_MS-1000);
        await prisma.zjuToolJob.update({where:{id:job.id},data:{finishedAt:expired,status:"running"}});
        await cleanupZjuArtifacts(root);assert.ok((await fs.stat(saved.workDir!)).isDirectory());
        await prisma.zjuToolJob.update({where:{id:job.id},data:{status:"succeeded"}});
        await cleanupZjuArtifacts(root);await assert.rejects(fs.stat(saved.workDir!));
        const cleaned=await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}});assert.equal(cleaned.workDir,null);assert.ok(JSON.stringify(cleaned.output).includes("课堂字幕.srt"));
      }finally{await fs.rm(root,{recursive:true,force:true});}
    });
    await t.test("two-hour simulated replay preserves overlap, context, bounded buffers and continuous progress",async()=>{
      const job=await join(1),row=(await claimReplay(randomUUID()))!;
      const durationMs=7200000;let submissions=0,decodedEnd=0,chargedMs=0;
      const deps:ReplayDependencies={export:finishExports,
        duration:async()=>durationMs,
        pcm:async(_url,start,duration)=>{
          assert.equal(start,Math.max(0,decodedEnd-1500));assert.ok(duration<=60000);
          decodedEnd=start+duration;return Buffer.alloc(duration*32,0x11);
        },
        submit:async options=>{submissions++;chargedMs+=options.pcm.length/32;assert.ok(options.pcm.length<=1920000);if(submissions>1)assert.ok(options.context?.includes("上下文"));},
        poll:async options=>({text:"上下文",cues:[{startMs:0,endMs:options.durationMs,text:"上下文"}]}),
        resolve:async()=>"unused"
      };
      await runClaimedReplay(row,"fixture",new AbortController().signal,deps);
      const saved=await prisma.zjuReplayTranscript.findUniqueOrThrow({where:{id:row.id}});
      assert.equal(saved.status,"succeeded");assert.equal(saved.processedMs,durationMs);
      assert.ok(submissions>120 && submissions<125);assert.equal(chargedMs,durationMs+(submissions-1)*1500);
      assert.ok(saved.srt.includes("02:00:00,000"));assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"succeeded");
    });
    await t.test("cancelling a submitted segment leaves a recoverable ID and sends no next segment",async()=>{
      const job=await join(),row=(await claimReplay(randomUUID()))!;let polling=false,submissions=0;
      const deps:ReplayDependencies={export:finishExports,duration:async()=>120000,pcm:async()=>Buffer.alloc(60000*32,0x11),submit:async()=>{submissions++},poll:async options=>{polling=true;await new Promise<void>((_r,reject)=>options.signal.addEventListener("abort",()=>reject(new DOMException("Stopped","AbortError")),{once:true}));return{text:"",cues:[]}},resolve:async()=>"unused"};
      const run=runClaimedReplay(row,"fixture",new AbortController().signal,deps);while(!polling)await new Promise(r=>setTimeout(r,20));await cancelReplayJob(users[0],job.id);await run;assert.equal(submissions,1);const chunk=await prisma.zjuReplayTranscriptChunk.findFirstOrThrow({where:{transcriptId:row.id}});assert.equal(chunk.durationMs,60000);assert.equal(chunk.status,"submitted");assert.equal((await prisma.zjuToolJob.findUniqueOrThrow({where:{id:job.id}})).status,"cancelled");
    });
  }finally{await prisma.zjuReplayTranscript.deleteMany({where:{id:{in:ids}}});await prisma.user.deleteMany({where:{id:{in:users}}});if(oldBudget===undefined)delete process.env.ZJU_SUBTITLE_DAILY_MINUTES;else process.env.ZJU_SUBTITLE_DAILY_MINUTES=oldBudget;if(oldMax===undefined)delete process.env.ZJU_SUBTITLE_MAX_CONCURRENT;else process.env.ZJU_SUBTITLE_MAX_CONCURRENT=oldMax;await prisma.$disconnect();}
});
