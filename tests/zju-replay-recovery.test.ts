import test from "node:test";
import assert from "node:assert/strict";
import { pollRecording, submitRecording, recordingSubmitRejected } from "../src/lib/zju/asr/recording";
import { ReplayOperationError, replayDiagnostic } from "../src/lib/zju/replay-recovery";
import { runMedia } from "../src/lib/zju/replay-media";

const options = { apiKey: "private-fixture-secret", requestId: "original-request", resourceId: "volc.seedasr.auc", durationMs: 1000, signal: new AbortController().signal, intervalMs: 1, retryDelayMs: 1 };
const success = () => Response.json({result:{text:"已恢复",utterances:[{start_time:0,end_time:1000,text:"已恢复"}]}},{headers:{"X-Api-Status-Code":"20000000"}});

test("explicit submit resource refusal is recoverable without treating missing or uncertain tasks as rejected", async () => {
  await assert.rejects(submitRecording({...options,pcm:Buffer.alloc(32000)},async()=>new Response(null,{status:403,headers:{"X-Api-Status-Code":"45000030"}})),error=>recordingSubmitRejected(error) && error instanceof ReplayOperationError && !error.retryable && error.message.includes("授权"));
  assert.equal(recordingSubmitRejected(new ReplayOperationError("missing",false,{stage:"query",httpStatus:200,providerCode:"45000092"})),false);
  assert.equal(recordingSubmitRejected(new ReplayOperationError("unknown",true,{stage:"submit",httpStatus:503})),false);
  assert.equal(recordingSubmitRejected(new ReplayOperationError("query denied",false,{stage:"query",httpStatus:403,providerCode:"45000030"})),false);
});

test("query survives a network reset, 503, 429 and truncated JSON using only the original task ID", async () => {
  let calls = 0;
  const result = await pollRecording(options,async (url,init) => {
    assert.ok(String(url).endsWith("/query"));
    assert.equal((init!.headers as Record<string,string>)["X-Api-Request-Id"],options.requestId);
    assert.equal(init!.body,"{}");
    calls++;
    if (calls===1) throw new TypeError("fetch failed: private-fixture-secret https://signed.invalid");
    if (calls===2) return new Response("sensitive upstream message",{status:503});
    if (calls===3) return new Response(null,{status:429});
    if (calls===4) return new Response('{"result":',{headers:{"X-Api-Status-Code":"20000000"}});
    return success();
  });
  assert.equal(result.text,"已恢复");assert.equal(calls,5);
});

test("query retries are bounded and permanent provider or credential failures stop immediately", async () => {
  let calls=0;
  await assert.rejects(pollRecording(options,async()=>{calls++;return new Response(null,{status:503});}),e=>e instanceof ReplayOperationError && e.retryable);
  assert.equal(calls,5);
  for (const response of [()=>new Response(null,{status:401}),()=>new Response(null,{headers:{"X-Api-Status-Code":"45000030"}})]) {
    calls=0;await assert.rejects(pollRecording(options,async()=>{calls++;return response();}),e=>e instanceof ReplayOperationError && !e.retryable);assert.equal(calls,1);
  }
});

test("uncertain submit is never retried by the HTTP adapter", async () => {
  let calls=0;
  await assert.rejects(submitRecording({...options,pcm:Buffer.alloc(32000)},async()=>{calls++;throw Error("response lost");}),e=>e instanceof ReplayOperationError && e.retryable && e.details.stage==="submit");
  assert.equal(calls,1);
});

test("upload timeouts retain safe classification and caller cancellation interrupts an in-flight submit",async()=>{
  await assert.rejects(submitRecording({...options,pcm:Buffer.alloc(32000)},async()=>{throw Object.assign(new Error("private upstream detail"),{name:"TimeoutError"});}),e=>e instanceof ReplayOperationError&&e.details.networkReason==="timeout"&&!e.message.includes("private"));
  const abort=new AbortController();let requests=0;
  const pending=submitRecording({...options,signal:abort.signal,pcm:Buffer.alloc(32000)},async(_url,init)=>{requests++;await new Promise<void>((_resolve,reject)=>init!.signal!.addEventListener("abort",()=>reject(init!.signal!.reason),{once:true}));return new Response();});
  abort.abort();await assert.rejects(pending,{name:"AbortError"});assert.equal(requests,1);
});

test("malformed successful results retry the original query and cannot silently become completed empty subtitles", async () => {
  for (const result of [{}, [], {text:"",utterances:[]}, {text:"字幕",utterances:[{text:"字幕",start_time:1,end_time:0}]}]) {
    let queries=0;
    const recovered=await pollRecording(options,async(url,init)=>{
      assert.ok(String(url).endsWith("/query"));assert.equal((init!.headers as Record<string,string>)["X-Api-Request-Id"],options.requestId);
      queries++;return queries===1?Response.json({result},{headers:{"X-Api-Status-Code":"20000000"}}):success();
    });
    assert.equal(queries,2);assert.equal(recovered.text,"已恢复");
  }
  let calls=0;
  await assert.rejects(pollRecording(options,async()=>{calls++;return Response.json({result:{}},{headers:{"X-Api-Status-Code":"20000000"}});}),e=>e instanceof ReplayOperationError&&e.retryable);
  assert.equal(calls,5);
});

test("transient provider business errors retry queries while missing tasks require operator review",async()=>{
  for(const code of ["55000000","55000001","55000031"]){
    let calls=0;
    const result=await pollRecording(options,async()=>++calls===1?new Response(null,{headers:{"X-Api-Status-Code":code}}):success());
    assert.equal(result.text,"已恢复");assert.equal(calls,2);
  }
  await assert.rejects(pollRecording(options,async()=>new Response(null,{headers:{"X-Api-Status-Code":"45000092"}})),e=>e instanceof ReplayOperationError&&!e.retryable&&e.message.includes("维护人员"));
});

test("cancelling during query backoff prevents further requests", async () => {
  const abort=new AbortController();let calls=0;
  const pending=pollRecording({...options,signal:abort.signal,retryDelayMs:10000},async()=>{calls++;setTimeout(()=>abort.abort(),20);return new Response(null,{status:503});});
  await assert.rejects(pending,{name:"AbortError"});assert.equal(calls,1);
});

test("media errors retain only safe classification and diagnostics never log raw errors or stderr", async () => {
  const warnings:string[]=[];const original=console.warn;console.warn=(...values:unknown[])=>warnings.push(values.join(" "));
  try {
    await assert.rejects(runMedia(process.execPath,["-e","process.stderr.write('HTTP error 503 https://signed.invalid/private-fixture-secret');process.exit(1)"],options.signal,32000),e=>{
      assert.ok(e instanceof ReplayOperationError);assert.equal(e.details.httpStatus,503);assert.equal(e.details.mediaReason,"http");assert.equal(e.retryable,true);replayDiagnostic("test",e);return true;
    });
    replayDiagnostic("unknown",Error("private-fixture-secret https://signed.invalid"));
    await assert.rejects(runMedia("/nonexistent-fixture-program",[],options.signal,32000),e=>e instanceof ReplayOperationError && !e.retryable && e.details.mediaReason==="spawn");
    await assert.rejects(runMedia(process.execPath,["-e","setInterval(()=>{},1000)"],options.signal,32000,30),e=>e instanceof ReplayOperationError && e.retryable && e.details.mediaReason==="timeout");
  } finally { console.warn=original; }
  assert.ok(warnings.join("\n").includes('"httpStatus":503'));assert.ok(!warnings.join("\n").includes("private-fixture-secret"));assert.ok(!warnings.join("\n").includes("signed.invalid"));
});
