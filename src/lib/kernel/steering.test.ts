import { afterEach, expect, it, vi } from "vitest";
import type { AgentActionRecord, AgentEvent } from "./types";
import { runAgent } from "./agent";
import { streamChat } from "./modelClient";

const records = vi.hoisted(() => new Map<string, AgentActionRecord>());
vi.mock("./bridge", () => ({ isDesktop: () => true }));
vi.mock("./modelClient", () => ({ streamChat: vi.fn(), resolveBase: (url:string) => url }));
vi.mock("./db", () => ({
  uid: () => crypto.randomUUID(),
  getInterruptedAgentRuns: async () => [],
  claimAgentAction: async (record: AgentActionRecord) => {
    records.set(record.id,record);
    return true;
  },
  db: {
    memory: { where: () => ({ startsWith: () => ({ toArray: async () => [] }) }) },
    agentTrace: { put: async () => {} },
    agentActions: {
      get: async (id: string) => records.get(id),
      put: async (row: AgentActionRecord) => records.set(row.id,row),
      where: () => ({ equals: () => ({ toArray: async () => [...records.values()] }) }),
    },
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
  records.clear();
});

it("reconsiders a new instruction received during inference before executing any stale calls", async () => {
  const notes: string[] = [];
  const events: AgentEvent[] = [];
  const execute = vi.fn(async () => ({snapshotId:"fresh",target:{title:"Fixture is visible"}}));
  vi.stubGlobal("kernel", {workspace:{}, computer:{status:async()=>({enabled:true}),execute}});
  const call = (name:string,args:unknown) => ({
    id:crypto.randomUUID(),type:"function" as const,function:{name,arguments:JSON.stringify(args)},
  });
  const reply = (...toolCalls:ReturnType<typeof call>[]) => ({text:"",toolCalls});
  const inspect=()=>call("computer_inspect",{windowId:"1"});
  const chat=vi.mocked(streamChat);
  chat.mockResolvedValueOnce(reply(call("plan",{tasks:[{id:"one",title:"Review the fixture"}]})))
    .mockResolvedValueOnce(reply(inspect()))
    .mockImplementationOnce(async () => {
      notes.push("Do not click. Only check whether it is visible.");
      return reply(call("computer_click",{snapshotId:"fresh",x:100,y:100,button:"left",count:1}),inspect());
    })
    .mockImplementationOnce(async request => {
      expect(request.messages.at(-1)?.content).toContain("Do not click");
      expect(request.tools?.some(t=>t.function.name==="computer_click")).toBe(false);
      return reply(inspect());
    })
    .mockResolvedValueOnce(reply(call("complete_task",{summary:"Visible",verification:'Observed "Fixture is visible".'})))
    .mockResolvedValueOnce({text:"Visible",toolCalls:[]});
  await runAgent({
    prompt:"Find the fixture", history:[], taskId:"fixture",
    settings:{id:"settings",provider:"ollama",baseUrl:"",model:"test",onboarded:true},
    signal:new AbortController().signal, takeSteer:()=>notes.splice(0),
    requestApproval:async req=>{expect(req.title).toBe("Inspect Windows apps");return true},
    emit:event=>events.push(event),
  });
  expect(execute).toHaveBeenCalledTimes(2);
  expect(records.size).toBe(0);
  expect(events.at(-1)).toMatchObject({type:"status",orb:"done"});
});
