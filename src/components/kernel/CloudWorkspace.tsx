import { CloudConnectors } from "./CloudConnectors";
import { CloudSchedules } from "./CloudSchedules";
import { useEffect, useState } from "react";
import { KButton } from "./ui";
import { isDesktop } from "@/lib/kernel/bridge";
import { ToolPermissions, EditAgentPermissions } from "./CloudAgentControls";

type Agent = { id: string; name: string; instructions: string; allowed_tools: string[] };
type Approval = { id: string; job_id: string; name: string; arguments: Record<string, unknown> };
type Activity = { id: number; kind: string; detail: Record<string, unknown>; created_at: string };
type Job = {
  id: string;
  prompt: string;
  status: string;
  result?: string;
  error?: string;
  run_at: string;
};
type Memory = { id: string; content: string; category: string };
const field = "w-full rounded-xl border border-input bg-background/70 p-3 text-sm";
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`/api/cloud/${path}`, {
    method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Cloud request failed.");
  return result;
}

/** Actual cloud records only. A missing backend is displayed as a configuration error. */
export function CloudWorkspace() {
  if (isDesktop()) {
    return (
      <p className="text-sm text-muted-foreground">
        Cloud accounts are available in the web app. Set the desktop model under Settings.
      </p>
    );
  }
  return <CloudAccountWorkspace />;
}

function CloudAccountWorkspace() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signedIn, setSignedIn] = useState(false);
  const [oauthProviders, setOAuthProviders] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [agents, setAgents] = useState<Agent[]>([]);
  const [permissions, setPermissions] = useState<string[]>(["memory_search"]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [activity, setActivity] = useState<Record<string, Activity[]>>({});
  const [jobs, setJobs] = useState<Job[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [notifications, setNotifications] = useState<
    { id: string; title: string; read_at: string | null }[]
  >([]);
  const [name, setName] = useState("");
  const [instructions, setInstructions] = useState("");
  const [agentId, setAgentId] = useState("");
  const [prompt, setPrompt] = useState("");
  const [due, setDue] = useState("");
  const [memory, setMemory] = useState("");
  const [memoryAgent, setMemoryAgent] = useState("");
  const [memoryQuery, setMemoryQuery] = useState("");
  const [memoryMatches, setMemoryMatches] = useState<{ mode: string; records: Memory[] } | null>(
    null,
  );
  const refresh = async () => {
    const values = await Promise.all([
      api("agents"),
      api("jobs"),
      api("memories"),
      api("notifications"),
      api("approvals"),
    ]);
    setAgents(values[0]);
    setJobs(values[1]);
    setMemories(values[2]);
    setNotifications(values[3]);
    setApprovals(values[4]);
  };
  const action = async (run: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await run();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    let live = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get("cloud_signin") === "failed") setError("OAuth sign-in did not complete. Try again or use your existing account.");
    if (url.searchParams.has("cloud_signin")) { url.searchParams.delete("cloud_signin"); window.history.replaceState(window.history.state, "", url); }
    api("session/oauth/providers").then(r => { if (live) setOAuthProviders((r.providers ?? []).filter((p: string) => p === "google" || p === "github")); }).catch(() => {});
    api("session")
      .then((session) => {
        if (live) {
          setSignedIn(true);
          setEmail(session.email ?? "");
          void refresh().catch((e) => {
            if (live) setError(e.message);
          });
        }
      })
      .catch((e) => {
        if (live) setStatus(e.message);
      });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg">Cloud workspace</h3>
        <p className="text-sm text-muted-foreground">
          Persistent agents, saved memory and permission-controlled tools. Background tasks require
          the server worker to be configured.
        </p>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {status && (
        <p role="status" className="text-sm text-muted-foreground">
          {status}
        </p>
      )}
      {!signedIn ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void action(async () => {
              await api("session", "POST", { email, password });
              setPassword("");
              setSignedIn(true);
              await refresh();
            });
          }}
        >
          <label className="block text-sm">
            Email
            <input
              className={field}
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block text-sm">
            Password
            <input
              className={field}
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <KButton type="submit" disabled={busy}>
            Sign in
          </KButton>
          {oauthProviders.map(p => <KButton key={p} type="button" disabled={busy} onClick={() => void action(async () => {
            const {url} = await api("session/oauth/start", "POST", {provider:p});
            const target = new URL(url);
            if (target.protocol !== "https:") throw new Error("Invalid OAuth destination.");
            window.location.assign(target.href);
          })}>Continue with {p === "google" ? "Google" : "GitHub"}</KButton>)}
          <p className="text-xs text-muted-foreground">
            Use an existing account in this deployment’s Supabase project. Cloud provider keys are
            configured on the server.
          </p>
        </form>
      ) : (
        <>
          <CloudConnectors api={api} />
          <CloudSchedules agents={agents} api={api} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">{email}</span>
            <KButton disabled={busy} onClick={() => void action(refresh)}>
              Refresh
            </KButton>
            <KButton
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  const h = await api("health");
                  setStatus(
                    h.providers.length
                      ? h.providers
                          .map(
                            (p: { provider: string; reachable: boolean }) =>
                              `${p.provider}: ${p.reachable ? "reachable" : "unavailable"}`,
                          )
                          .join(" · ")
                      : "No cloud providers configured.",
                  );
                })
              }
            >
              Check providers
            </KButton>
            <KButton
              disabled={busy}
              onClick={() =>
                void action(async () => {
                  await api("session", "DELETE");
                  setSignedIn(false);
                  setAgents([]);
                  setJobs([]);
                  setMemories([]);
                  setNotifications([]);
                  setApprovals([]);
                  setActivity({});
                  setMemoryMatches(null);
                })
              }
            >
              Sign out
            </KButton>
          </div>
          <form
            className="space-y-3 border-t border-border pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                await api("agents", "POST", { name, instructions, allowed_tools: permissions });
                setName("");
                setInstructions("");
                await refresh();
              });
            }}
          >
            <h4>Personal agents</h4>
            <input
              aria-label="Agent name"
              placeholder="Agent name"
              className={field}
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <textarea
              aria-label="Agent instructions"
              placeholder="Identity, personality and persistent instructions"
              className={field}
              required
              maxLength={12000}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
            <ToolPermissions value={permissions} onChange={setPermissions} disabled={busy} />
            <KButton type="submit" disabled={busy}>
              Create agent
            </KButton>
          </form>
          {agents.map((a) => (
            <div key={a.id} className="rounded-xl border border-border p-3">
              <strong>{a.name}</strong>
              <p className="whitespace-pre-wrap text-sm text-muted-foreground">{a.instructions}</p>
              <EditAgentPermissions
                key={`${a.id}:${a.allowed_tools?.join(",")}`}
                initial={a.allowed_tools ?? []}
                disabled={busy}
                save={(tools) =>
                  action(async () => {
                    await api(`agents/${a.id}`, "PATCH", {
                      name: a.name,
                      instructions: a.instructions,
                      allowed_tools: tools,
                    });
                    await refresh();
                  })
                }
              />
              <KButton
                disabled={busy}
                onClick={() => {
                  if (window.confirm(`Delete ${a.name} and its tasks?`))
                    void action(async () => {
                      await api(`agents/${a.id}`, "DELETE");
                      await refresh();
                    });
                }}
              >
                Delete agent
              </KButton>
            </div>
          ))}
          <form
            className="space-y-3 border-t border-border pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                await api("jobs", "POST", {
                  agent_id: agentId,
                  prompt,
                  ...(due ? { run_at: new Date(due).toISOString() } : {}),
                  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                  idempotency_key: crypto.randomUUID(),
                });
                setPrompt("");
                await refresh();
              });
            }}
          >
            <h4>Background agent task</h4>
            <select
              aria-label="Task agent"
              className={field}
              value={agentId}
              required
              onChange={(e) => setAgentId(e.target.value)}
            >
              <option value="">Choose an agent</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <textarea
              aria-label="Task instructions"
              className={field}
              required
              maxLength={16000}
              placeholder="Research, analyze or delegate using this agent's permitted tools"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            <label className="block text-sm">
              Run at (your local timezone; blank means now)
              <input
                type="datetime-local"
                className={field}
                value={due}
                onChange={(e) => setDue(e.target.value)}
              />
            </label>
            <KButton type="submit" disabled={busy || !agents.length}>
              Schedule task
            </KButton>
          </form>
          {approvals.length > 0 && (
            <section className="space-y-3" aria-label="Pending approvals">
              <h4>Actions waiting for you</h4>
              {approvals.map((a) => (
                <article key={a.id} className="space-y-3 rounded-xl border border-border p-3">
                  <p className="text-sm font-medium">{a.name.replaceAll("_", " ")}</p>
                  <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words text-xs">
                    {JSON.stringify(a.arguments, null, 2)}
                  </pre>
                  <p className="text-xs text-muted-foreground">
                    Approval applies only to these exact parameters.
                  </p>
                  <div className="flex gap-2">
                    {["approve", "deny"].map((decision) => (
                      <KButton
                        key={decision}
                        disabled={busy}
                        onClick={() =>
                          void action(async () => {
                            await api(`approvals/${a.id}`, "POST", { decision });
                            await refresh();
                          })
                        }
                      >
                        {decision === "approve" ? "Approve action" : "Deny action"}
                      </KButton>
                    ))}
                  </div>
                </article>
              ))}
            </section>
          )}
          {jobs.map((j) => (
            <article key={j.id} className="space-y-2 rounded-xl border border-border p-3">
              <div className="flex justify-between gap-3">
                <p className="text-sm">{j.prompt}</p>
                <span className="text-xs">{j.status}</span>
              </div>
              <time className="text-xs text-muted-foreground">
                {new Date(j.run_at).toLocaleString()}
              </time>
              {j.result && <p className="whitespace-pre-wrap text-sm">{j.result}</p>}
              {j.error && <p className="text-sm text-destructive">{j.error}</p>}
              <div className="flex gap-2">
                {["queued", "running", "paused", "awaiting_approval"].includes(j.status) && (
                  <>
                    {(j.status === "paused" ? ["resume", "terminate"] : ["pause", "terminate"]).map(
                      (control) => (
                        <KButton
                          key={control}
                          disabled={busy}
                          onClick={() =>
                            void action(async () => {
                              await api(`jobs/${j.id}`, "PATCH", { action: control });
                              await refresh();
                            })
                          }
                        >
                          {control}
                        </KButton>
                      ),
                    )}
                  </>
                )}
              </div>
              <KButton
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const events = await api(`jobs/${j.id}/activity`);
                    setActivity((current) => ({ ...current, [j.id]: events }));
                  })
                }
              >
                View activity
              </KButton>
              {activity[j.id] && (
                <ol className="space-y-2 border-l border-border pl-3">
                  {activity[j.id]!.map((event) => (
                    <li key={event.id} className="text-xs">
                      <time>{new Date(event.created_at).toLocaleString()}</time>
                      <p>{event.kind.replaceAll("_", " ")}</p>
                      <pre className="whitespace-pre-wrap break-words text-muted-foreground">
                        {JSON.stringify(event.detail)}
                      </pre>
                    </li>
                  ))}
                </ol>
              )}
            </article>
          ))}
          <form
            className="space-y-3 border-t border-border pt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void action(async () => {
                const saved = await api("memories", "POST", {
                  content: memory,
                  category: "personal",
                  agent_id: memoryAgent || null,
                });
                setStatus(
                  `Memory saved. Embedding status: ${saved[0]?.indexing ?? "unavailable"}.`,
                );
                setMemory("");
                await refresh();
              });
            }}
          >
            <h4>Cloud memory</h4>
            <p className="text-xs text-muted-foreground">
              When configured, the hosted embedding provider processes saved notes for semantic
              recall. Deleting a note removes its stored vector.
            </p>
            <select
              aria-label="Memory scope"
              className={field}
              value={memoryAgent}
              onChange={(e) => setMemoryAgent(e.target.value)}
            >
              <option value="">Shared across my agents</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} only
                </option>
              ))}
            </select>
            <textarea
              aria-label="New memory"
              className={field}
              required
              maxLength={16000}
              value={memory}
              onChange={(e) => setMemory(e.target.value)}
            />
            <KButton type="submit" disabled={busy}>
              Save memory
            </KButton>
          </form>
          <div className="space-y-2">
            <input
              aria-label="Search cloud memory"
              className={field}
              value={memoryQuery}
              onChange={(e) => setMemoryQuery(e.target.value)}
              placeholder="Recall a preference or project detail"
              maxLength={500}
            />
            <div className="flex flex-wrap gap-2">
              <KButton
                disabled={busy || !memoryQuery.trim()}
                onClick={() =>
                  void action(async () => {
                    setMemoryMatches(
                      await api("memory/search", "POST", {
                        query: memoryQuery,
                        agent_id: memoryAgent || null,
                      }),
                    );
                  })
                }
              >
                Search memory
              </KButton>
              <KButton
                disabled={busy}
                onClick={() =>
                  void action(async () => {
                    const result = await api("memory/reindex", "POST", {});
                    setStatus(
                      `Processed ${result.processed} notes: ${result.results.map((r: { status: string }) => r.status).join(", ") || "none pending"}. Repeat to process more notes.`,
                    );
                  })
                }
              >
                Index pending notes
              </KButton>
            </div>
            {memoryMatches && (
              <div role="status" className="space-y-2 rounded-xl border border-border p-3 text-sm">
                <p>
                  {memoryMatches.mode === "semantic"
                    ? "Semantic matches"
                    : "Keyword matches (embeddings not configured)"}
                </p>
                {memoryMatches.records.length ? (
                  memoryMatches.records.map((m) => <p key={m.id}>{m.content}</p>)
                ) : (
                  <p>No matching indexed notes.</p>
                )}
              </div>
            )}
          </div>
          {memories.map((m) => (
            <div key={m.id} className="rounded-xl border border-border p-3">
              <p className="whitespace-pre-wrap text-sm">{m.content}</p>
              <div className="flex gap-2">
                <KButton
                  disabled={busy}
                  onClick={() => {
                    const content = window.prompt("Edit memory", m.content);
                    if (content)
                      void action(async () => {
                        await api(`memories/${m.id}`, "PATCH", { content, category: m.category });
                        await refresh();
                      });
                  }}
                >
                  Edit
                </KButton>
                <KButton
                  disabled={busy}
                  onClick={() =>
                    void action(async () => {
                      await api(`memories/${m.id}`, "DELETE");
                      await refresh();
                    })
                  }
                >
                  Delete
                </KButton>
              </div>
            </div>
          ))}
          <div className="space-y-2 border-t border-border pt-4">
            <h4>Notifications</h4>
            {notifications
              .filter((n) => !n.read_at)
              .map((n) => (
                <div key={n.id} className="flex justify-between gap-2 text-sm">
                  <span>{n.title}</span>
                  <KButton
                    disabled={busy}
                    onClick={() =>
                      void action(async () => {
                        await api(`notifications/${n.id}`, "PATCH", {});
                        await refresh();
                      })
                    }
                  >
                    Mark read
                  </KButton>
                </div>
              ))}
          </div>
          <KButton
            disabled={busy}
            onClick={() =>
              void action(async () => {
                const data = await api("export");
                const url = URL.createObjectURL(
                  new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
                );
                const a = document.createElement("a");
                a.href = url;
                a.download = "kernel-cloud-export.json";
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              })
            }
          >
            Export cloud data
          </KButton>
        </>
      )}
    </div>
  );
}
