import assert from "node:assert/strict";
import { test } from "node:test";
import { parseVoiceResult } from "./voice.ts";
test("native voice result is narrowly parsed and bounded",()=>{
 assert.deepEqual(parseVoiceResult('{"status":"recognized","text":" stop task ","confidence":0.9}'),{status:"recognized",text:"stop task",confidence:0.9});
 for(const raw of ["no JSON",'{"status":"recognized","text":"x","confidence":2}','{"status":"recognized","text":" ","confidence":0.9}',JSON.stringify({status:"recognized",text:"x".repeat(4097),confidence:.5})])assert.equal(parseVoiceResult(raw).status,"error");
 assert.equal(parseVoiceResult('{"status":"unavailable","text":"secret"}').text,"");
});
