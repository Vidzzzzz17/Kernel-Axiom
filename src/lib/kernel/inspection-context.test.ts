import { describe, expect, it } from "vitest";
import { compactInspectionContext } from "./inspection-context";
import type { WireMessage } from "./modelClient";
const call = (id: string, name = "computer_inspect"): WireMessage => ({
  role: "assistant", content: null, tool_calls: [{id,type:"function",function:{name,arguments:"{}"}}],
});
const controls=Array.from({length:100},(_,i)=>({name:"Fixture control " + i, x:i*3,y:i*4,enabled:true,automationId:"control-"+i,className:"Edit"}));
const snapshot=(id: string, targetId = "100", processId = 42, items: unknown[] = controls): string => JSON.stringify({
  snapshotId:id,target:{windowId:targetId,processId,title:"Fixture"},windows:[{windowId:targetId,processId,title:"Fixture"}],
  controls:items,note:"Native fixture",
});
const response=(id: string, content: string): WireMessage => ({role:"tool",tool_call_id:id,content});
describe("native inspection prompt compaction",()=>{
  it("sends the newest full observation, preserves changed entries, and shrinks old payloads",()=>{
    const original = [call("first"), response("first",snapshot("old")), call("second"), response("second",snapshot("new","100",42,[{...controls[0],name:"Changed"}, ...controls.slice(1)]))];
    const prepared = compactInspectionContext(original);
    const previous=JSON.parse((prepared[1] as Extract<WireMessage,{role:"tool"}>).content);
    expect(previous.historicalInspection).toBe(true);
    expect(previous.unchangedControlsOmitted).toBe(99);
    expect(previous.controls).toEqual([controls[0]]);
    expect(previous.snapshotId).toBeUndefined();
    expect(prepared[3]).toEqual(original[3]);
    expect((original[1] as Extract<WireMessage,{role:"tool"}>).content).toContain('"snapshotId":"old"');
    expect(JSON.stringify(prepared).length).toBeLessThan(JSON.stringify(original).length*0.6);
  });
  it("does not compact different windows, reused process handles, or arbitrary tool JSON",()=>{
    for(const original of [
      [call("first"),response("first",snapshot("old","100",42)),call("second"),response("second",snapshot("new","101",42))],
      [call("first"),response("first",snapshot("old","100",42)),call("second"),response("second",snapshot("new","100",43))],
      [call("first","read_file"),response("first",snapshot("old")),call("second"),response("second",snapshot("new"))],
      [call("first"),response("first","Native failure"), call("second"),response("second",snapshot("new"))],
    ]) expect(compactInspectionContext(original)).toEqual(original);
  });
  it("preserves all distinct historical controls and the latest visual frame",()=>{
    const distinct=controls.map(c=>({...c,name:c.name+" old"}));
    const original=[call("first"),response("first",snapshot("old","100",42,distinct)),call("second","computer_visual_inspect"),response("second",JSON.stringify({...JSON.parse(snapshot("latest")),visualFrame:{width:100,height:100},visualHash:"test"}))];
    expect(compactInspectionContext(original)).toEqual(original);
  });
  it("keeps duplicate counts and associates reused call IDs with their correct tool",()=>{
    const input=[call("reused"),response("reused",snapshot("old","100",42,[...controls,controls[0]])),call("reused","read_file"),response("reused",snapshot("file")),call("reused"),response("reused",snapshot("new"))];
    const output=compactInspectionContext(input);
    const older=JSON.parse((output[1] as Extract<WireMessage,{role:"tool"}>).content);
    expect(older.controls).toEqual([controls[0]]);
    expect(output[3]).toEqual(input[3]);expect(output[5]).toEqual(input[5]);
  });
  it("keeps newest per window even when another window is inspected later",()=>{
    const input=[call("one"),response("one",snapshot("old")),call("two"),response("two",snapshot("new")),call("three"),response("three",snapshot("other","200"))];
    const result=compactInspectionContext(input);
    expect(result[3]).toEqual(input[3]);expect(result[5]).toEqual(input[5]);
    expect(JSON.parse((result[1] as Extract<WireMessage,{role:"tool"}>).content).historicalInspection).toBe(true);
  });
});
