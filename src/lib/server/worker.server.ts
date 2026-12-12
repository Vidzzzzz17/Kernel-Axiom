import { githubRepositories } from "./connectors.server.ts";
import { advanceSchedule } from "./schedule.server.ts";
import { timingSafeEqual } from "node:crypto";
import { configuredProviders, gatewayStream, type Environment } from "./model-gateway.server.ts";
import {
  ChildrenPending,
  initialRuntime,
  runAgentBatch,
  type RuntimeState,
  type Receipt,
} from "./agent-runtime.server.ts";
import { serviceDatabase } from "./service-database.server.ts";
import { searchWeb } from "./research.server.ts";
import { readPublicPage } from "./public-web.server.ts";
import { recallMemory, indexMemory } from "./semantic-memory.server.ts";

type Job = {
  id: string;
  user_id: string;
  agent_id: string;
  prompt: string;
  lease_token: string;
  checkpoint: Partial<RuntimeState>;
};
type Agent = { instructions: string; allowed_tools: string[] };

/** Each invocation advances one leased agent, checkpoints, and exits within a fixed budget. */
export async function workerHandler(
  request: Request,
  env: Environment = process.env,
  fetcher: typeof fetch = fetch,
) {
  const expected = env["KERNEL_WORKER_SECRET"];
  const actual = request.headers.get("authorization") ?? "";
  const target = `Bearer ${expected}`;
  if (
    !expected ||
    expected.length < 32 ||
    Buffer.byteLength(actual) !== Buffer.byteLength(target) ||
    !timingSafeEqual(Buffer.from(actual), Buffer.from(target))
  )
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  let job: Job | undefined;
  try {
    if (new URL(request.url).searchParams.get("mode") === "schedules") {
      return Response.json(
        await advanceSchedule(
          serviceDatabase(env, fetcher),
          AbortSignal.any([request.signal, AbortSignal.timeout(25000)]),
        ),
      );
    }
    const providers = configuredProviders(env);
    if (!providers.length)
      return Response.json({ error: "Worker configuration incomplete" }, { status: 503 });
    const db = serviceDatabase(env, fetcher);
    const claimed = await db<Job[]>("rpc/kernel_claim_job", {});
    job = claimed[0];
    if (!job) return Response.json({ claimed: 0 });
    const current = job;
    const agents = await db<Agent[]>(
      `kernel_agents?id=eq.${current.agent_id}&user_id=eq.${current.user_id}&select=instructions,allowed_tools&limit=1`,
    );
    const agent = agents[0];
    if (!agent) throw new Error("Agent no longer exists");
    const state =
      current.checkpoint?.version === 1
        ? (current.checkpoint as RuntimeState)
        : initialRuntime(agent.instructions, current.prompt);
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45000)]);
    const lease = { job: current.id, lease: current.lease_token };
    const result = await runAgentBatch(state, {
      allowed: agent.allowed_tools,
      signal,
      deadline: Date.now() + 40000,
      guard: async () => {
        await db("rpc/kernel_guard_job", lease);
      },
      model: (messages, tools) => gatewayStream({ messages, tools }, providers, signal, fetcher),
      save: async (saved, disposition) => {
        await db("rpc/kernel_checkpoint_job", {
          ...lease,
          state: saved,
          turn_count: saved.turns,
          disposition,
        });
      },
      prepare: (slot, tool, args) =>
        db<Receipt>("rpc/kernel_prepare_tool", { ...lease, slot, tool, args }),
      record: async (receipt, observation, failed) => {
        await db("rpc/kernel_record_tool", {
          ...lease,
          call_id: receipt.id,
          result: observation,
          failed,
        });
      },
      execute: async (name, args, receipt) => {
        if (name === "github_repositories")
          return githubRepositories(current.user_id, env, db, signal, fetcher);
        if (name === "web_search") return searchWeb(args["query"], env, signal, fetcher);
        if (name === "read_web") return readPublicPage(String(args["url"]), signal);
        if (name === "memory_search") {
          return recallMemory(
            current.user_id,
            current.agent_id,
            String(args["query"]),
            env,
            db,
            signal,
            fetcher,
          );
        }
        if (name === "agents_list")
          return db(`kernel_agents?user_id=eq.${current.user_id}&select=id,name&limit=50`);
        if (name === "memory_save" || name === "delegate_task") {
          const committed = await db<{ memory_id?: string }>("rpc/kernel_execute_write", {
            ...lease,
            call_id: receipt.id,
          });
          if (committed.memory_id)
            await indexMemory(
              {
                id: committed.memory_id,
                user_id: current.user_id,
                content: String(args["content"]),
              },
              env,
              db,
              signal,
              fetcher,
            );
          return committed;
        }
        if (name === "task_results") {
          const children = await db<
            { id: string; status: string; result: string | null; error: string | null }[]
          >(
            `kernel_jobs?user_id=eq.${current.user_id}&parent_id=eq.${current.id}&select=id,status,result,error&limit=8`,
          );
          if (
            children.some((c) =>
              ["queued", "running", "paused", "awaiting_approval"].includes(c.status),
            )
          )
            throw new ChildrenPending();
          return children.map((c) => ({ ...c, result: c.result?.slice(0, 2000) ?? null }));
        }
        throw new Error("Tool is not executable");
      },
    });
    if (result.status !== "completed") return Response.json({ claimed: 1, status: result.status });
    const committed = await db("rpc/kernel_finish_job", {
      ...lease,
      output: result.output,
      failure: null,
    });
    return Response.json({ claimed: 1, committed });
  } catch {
    if (job) {
      try {
        await serviceDatabase(env, fetcher)("rpc/kernel_finish_job", {
          job: job.id,
          lease: job.lease_token,
          output: null,
          failure:
            "Agent execution failed; check model tools, permissions, configuration and execution limits.",
        });
      } catch {
        /* An expired lease remains recoverable by the next worker. */
      }
    }
    console.error(JSON.stringify({ event: "worker_failed", jobId: job?.id }));
    return Response.json(
      { error: "Worker failed; task will retry within its retry budget." },
      { status: 503 },
    );
  }
}
