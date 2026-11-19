import test from "node:test";
import assert from "node:assert/strict";
import { installZjuLogFilter, quietZjuClient, withQuietZjuLogs } from "../src/lib/zju/quiet-logs";

test("third-party logs are suppressed across async calls without hiding concurrent application diagnostics",async()=>{
  const lines:unknown[][]=[];
  const write=(...args:unknown[])=>{lines.push(args);};
  const target={log:write,info:write,warn:write,error:write,debug:write,dir:write,trace:write};
  installZjuLogFilter(target);installZjuLogFilter(target);
  class Client {
    #secret="fixture-ticket";
    async fetch() { target.log(this.#secret);await new Promise(r=>setTimeout(r,10));target.error({url:"https://fixture.invalid/?ticket=private"});return "response"; }
  }
  const client=quietZjuClient(new Client());
  await Promise.all([client.fetch().then(result=>{assert.equal(result,"response");target.info("operation finished");}),withQuietZjuLogs(async()=>{await Promise.resolve();target.warn("fixture-cookie");}),Promise.resolve().then(()=>target.log("unrelated request"))]);
  assert.deepEqual(lines.map(line=>line[0]).sort(),["operation finished","unrelated request"]);
});
