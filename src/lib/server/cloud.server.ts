import {
  beginGithub,
  finishGithub,
  disconnectGithub,
  githubConfigured,
} from "./connectors.server.ts";
import { validateSchedule, nextOccurrence } from "./schedule.server.ts";
import {
  configuredProviders,
  gatewayStream,
  providerHealth,
  GatewayError,
  type Environment,
} from "./model-gateway.server.ts";
import { searchWeb } from "./research.server.ts";
import { AGENT_TOOLS } from "./tool-registry.server.ts";
import { recallMemory, indexMemory, embeddingConfig } from "./semantic-memory.server.ts";
import { serviceDatabase } from "./service-database.server.ts";

const COOKIE = "kernel_session";
const OAUTH_COOKIE = "__Host-kernel_oauth";
const oauthCookie = (value = "", age = 0) => `${OAUTH_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${age}`;
const oauthValue = (request: Request) => request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(OAUTH_COOKIE+"="))?.slice(OAUTH_COOKIE.length+1) ?? "";
function oauthOrigin(request: Request, env: Environment) {
  const configured = env["AXIOM_OAUTH_ORIGIN"];
  if (!configured) throw new GatewayError("OAuth is not configured for this deployment.", 503);
  const url = new URL(configured);
  if (url.protocol !== "https:" || url.origin !== configured || url.origin !== new URL(request.url).origin) throw new GatewayError("OAuth requires the configured HTTPS origin.", 403);
  return url.origin;
}
const oauthProviders = (env: Environment) => ["google", "github"].filter(p => (env["AXIOM_OAUTH_PROVIDERS"] ?? "").split(",").map(s => s.trim()).includes(p));
const urlSafe = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function cloudConfig(env: Environment) {
  const url = env["SUPABASE_URL"],
    key = env["SUPABASE_PUBLISHABLE_KEY"] || env["SUPABASE_ANON_KEY"];
  if (!url || !key)
    throw new GatewayError(
      "Cloud workspace is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY on the server.",
      503,
    );
  if (new URL(url).protocol !== "https:")
    throw new GatewayError("Cloud workspace requires HTTPS.", 503);
  return { url: url.replace(/\/$/, ""), key };
}
export async function readJSON(request: Request, limit = 1048576) {
  if (!request.headers.get("content-type")?.includes("application/json"))
    throw new GatewayError("JSON content type required.", 415);
  if (!request.body) throw new GatewayError("Request body required.", 400);
  const reader = request.body.getReader();
  let size = 0,
    text = "";
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > limit) throw new GatewayError("Request is too large.", 413);
      text += decoder.decode(part.value, { stream: true });
    }
    text += decoder.decode();
    try {
      const value = JSON.parse(text);
      if (!value || typeof value !== "object" || Array.isArray(value))
        throw new Error("Expected object");
      return value;
    } catch {
      throw new GatewayError("Invalid JSON.", 400);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
export function checkOrigin(request: Request) {
  if (request.headers.get("origin") !== new URL(request.url).origin)
    throw new GatewayError("Same-origin request required.", 403);
}
function cookie(request: Request, token = "", age = 0) {
  return `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/api/cloud; Max-Age=${Math.max(0, Math.min(age, 3600))}${new URL(request.url).protocol === "https:" ? "; Secure" : ""}`;
}
function textField(body: Record<string, unknown>, name: string, max: number) {
  const value = body[name];
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new GatewayError(`Invalid ${name}.`, 400);
  return value.trim();
}

export async function authenticate(
  request: Request,
  env: Environment,
  fetcher: typeof fetch = fetch,
) {
  const config = cloudConfig(env);
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .find((c) => c.trim().startsWith(`${COOKIE}=`))
    ?.trim()
    .slice(COOKIE.length + 1);
  let token = "";
  try {
    token = raw ? decodeURIComponent(raw) : "";
  } catch {
    /* invalid cookie */
  }
  if (!token || token.length > 8192)
    throw new GatewayError("Sign in to your cloud workspace.", 401);
  const response = await fetcher(`${config.url}/auth/v1/user`, {
    headers: { apikey: config.key, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8000),
    redirect: "error",
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new GatewayError("Your session expired. Sign in again.", 401);
  }
  const user = await response.json();
  if (!uuid.test(user.id ?? "")) throw new GatewayError("Invalid account session.", 401);
  return { ...config, token, id: user.id as string, email: user.email as string | undefined };
}

export async function cloudHandler(
  request: Request,
  env: Environment = process.env,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const requestId = crypto.randomUUID();
  const path = new URL(request.url).pathname.replace(/^\/api\/cloud\/?/, "");
  const reply = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "no-store", "X-Request-ID": requestId, ...headers },
    });
  try {
    if (request.method !== "GET") checkOrigin(request);
    if (path === "session" && request.method === "POST") {
      const config = cloudConfig(env),
        body = await readJSON(request, 8192);
      const email = textField(body, "email", 320),
        password = body.password;
      if (typeof password !== "string" || !password || password.length > 1024)
        throw new GatewayError("Invalid password.", 400);
      const result = await fetcher(`${config.url}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: { apikey: config.key, "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      if (!result.ok) {
        await result.body?.cancel();
        throw new GatewayError(
          "Sign-in failed. Check your email and password, or try again later.",
          401,
        );
      }
      const session = await result.json();
      if (typeof session.access_token !== "string" || !session.user?.id)
        throw new GatewayError("Invalid authentication response.");
      return reply({ email: session.user.email }, 200, {
        "Set-Cookie": cookie(request, session.access_token, Number(session.expires_in) || 3600),
      });
    }
    if (path === "session/oauth/providers" && request.method === "GET") {
      try { oauthOrigin(request, env); cloudConfig(env); return reply({providers:oauthProviders(env)}); }
      catch { return reply({providers:[]}); }
    }
    if (path === "session/oauth/start" && request.method === "POST") {
      const origin = oauthOrigin(request, env), config = cloudConfig(env);
      const {provider} = await readJSON(request, 1024);
      if (typeof provider !== "string" || !oauthProviders(env).includes(provider)) throw new GatewayError("OAuth provider is not enabled.", 400);
      const verifier = urlSafe(crypto.getRandomValues(new Uint8Array(32)));
      const challenge = urlSafe(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
      const endpoint = new URL(config.url + "/auth/v1/authorize");
      endpoint.search = new URLSearchParams({provider, redirect_to:origin + "/api/cloud/session/oauth/callback", code_challenge:challenge, code_challenge_method:"s256"}).toString();
      return reply({url:endpoint.href}, 200, {"Set-Cookie":oauthCookie(verifier,600)});
    }
    if (path === "session/oauth/callback" && request.method === "GET") {
      const origin = oauthOrigin(request, env);
      const headers = new Headers({"Cache-Control":"no-store", "Referrer-Policy":"no-referrer"});
      headers.append("Set-Cookie", oauthCookie());
      let success = false;
      try {
        const config = cloudConfig(env);
        const params = new URL(request.url).searchParams, code = params.get("code"), verifier = oauthValue(request);
        if (params.has("error") || !code || code.length > 2048 || !/^[A-Za-z0-9_-]{43}$/.test(verifier)) throw new Error("Invalid or expired OAuth attempt");
        const result = await fetcher(config.url + "/auth/v1/token?grant_type=pkce", {
          method:"POST", headers:{apikey:config.key,"Content-Type":"application/json"},
          body:JSON.stringify({auth_code:code,code_verifier:verifier}),signal:AbortSignal.timeout(10000),redirect:"error"
        });
        if (!result.ok) throw new Error("OAuth exchange failed");
        const session=await result.json();
        if(typeof session.access_token!=="string" || session.access_token.length>8192 || !uuid.test(session.user?.id ?? "")) throw new Error("Invalid account session");
        const checked=await fetcher(config.url+"/auth/v1/user",{headers:{apikey:config.key,Authorization:"Bearer "+session.access_token},signal:AbortSignal.timeout(8000),redirect:"error"});
        if(!checked.ok || (await checked.json()).id!==session.user.id) throw new Error("Account validation failed");
        headers.append("Set-Cookie",cookie(request,session.access_token,Number(session.expires_in)||3600));success=true;
      } catch { /* no provider codes, tokens or sensitive errors returned to browser */ }
      headers.set("Location",origin+"/?cloud_signin="+(success?"success":"failed"));
      return new Response(null,{status:303,headers});
    }
    const user = await authenticate(request, env, fetcher);
    const database = async (path: string, method = "GET", body?: unknown) => {
      const result = await fetcher(`${user.url}/rest/v1/${path}`, {
        method,
        headers: {
          apikey: user.key,
          Authorization: `Bearer ${user.token}`,
          "Content-Type": "application/json",
          Prefer: "return=representation",
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(10000),
        redirect: "error",
      });
      if (!result.ok) {
        await result.body?.cancel();
        throw new GatewayError(
          "Cloud storage operation failed. Check the database migration and permissions.",
          503,
        );
      }
      return result.status === 204 ? null : result.json();
    };
    if (path === "session" && request.method === "GET")
      return reply({ id: user.id, email: user.email });
    if (path === "session" && request.method === "DELETE") {
      const result = await fetcher(`${user.url}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: user.key, Authorization: `Bearer ${user.token}` },
        signal: AbortSignal.timeout(8000),
        redirect: "error",
      });
      if (!result.ok)
        throw new GatewayError("Session revocation failed. Try signing out again.", 503);
      return reply({ signedOut: true }, 200, { "Set-Cookie": cookie(request) });
    }
    // Atomic database quota: every authenticated API operation consumes budget.
    const allowed = await database("rpc/kernel_consume_quota", "POST", {});
    if (allowed !== true)
      throw new GatewayError("Cloud request limit reached. Try again in a minute.", 429);
    if (path === "schedules" && request.method === "GET")
      return reply(
        await database(
          "kernel_schedules?select=id,agent_id,name,prompt,config,enabled,next_run,last_error&order=created_at.desc&limit=25",
        ),
      );
    if (path === "schedules" && request.method === "POST") {
      const body = await readJSON(request, 32768);
      if (typeof body.agent_id !== "string" || !uuid.test(body.agent_id))
        throw new GatewayError("Invalid agent.", 400);
      let config;
      try {
        config = validateSchedule(body.config);
      } catch {
        throw new GatewayError("Invalid schedule configuration.", 400);
      }
      return reply(
        await database("rpc/kernel_create_schedule", "POST", {
          agent: body.agent_id,
          label: textField(body, "name", 80),
          task: textField(body, "prompt", 16000),
          configuration: config,
          due: nextOccurrence(config, new Date()).toISOString(),
        }),
        201,
      );
    }
    if (path.startsWith("schedules/") && request.method === "PATCH") {
      const id = path.slice("schedules/".length);
      const body = await readJSON(request, 1024);
      if (!uuid.test(id) || !["pause", "resume", "delete"].includes(body.action))
        throw new GatewayError("Invalid schedule action.", 400);
      return reply({
        updated: await database("rpc/kernel_control_schedule", "POST", {
          schedule: id,
          action: body.action,
        }),
      });
    }
    if (path === "connectors" && request.method === "GET")
      return reply({
        githubConfigured: githubConfigured(env),
        connections: await database(
          "kernel_connections?select=provider,account_label,scopes,connected_at",
        ),
      });
    if (path === "connectors/github/start" && request.method === "POST")
      return reply(await beginGithub(user.id, env, serviceDatabase(env, fetcher)));
    if (path === "connectors/github/callback" && request.method === "GET") {
      const origin = await finishGithub(
        user.id,
        new URL(request.url).searchParams,
        env,
        serviceDatabase(env, fetcher),
        fetcher,
      );
      return new Response(null, {
        status: 303,
        headers: {
          Location: origin + "/",
          "Cache-Control": "no-store",
          "Referrer-Policy": "no-referrer",
        },
      });
    }
    if (path === "connectors/github" && request.method === "DELETE")
      return reply(await disconnectGithub(user.id, env, serviceDatabase(env, fetcher), fetcher));
    if (path === "tools" && request.method === "GET") return reply({ tools: AGENT_TOOLS });
    if (path === "memory/search" && request.method === "POST") {
      const body = await readJSON(request, 4096);
      if (body.agent_id && !uuid.test(body.agent_id)) throw new GatewayError("Invalid agent.", 400);
      return reply(
        await recallMemory(
          user.id,
          body.agent_id || null,
          textField(body, "query", 500),
          env,
          serviceDatabase(env, fetcher),
          request.signal,
          fetcher,
        ),
      );
    }
    if (path === "memory/reindex" && request.method === "POST") {
      const config = embeddingConfig(env);
      if (!config) throw new GatewayError("Configure the hosted embedding provider first.", 503);
      const notes = await database(
        `kernel_memories?user_id=eq.${user.id}&or=(embedding_model.is.null,embedding_model.neq.${config.fingerprint})&select=id,user_id,content&limit=4`,
      );
      const db = serviceDatabase(env, fetcher);
      const results = await Promise.all(
        notes.map((note: { id: string; user_id: string; content: string }) =>
          indexMemory(note, env, db, request.signal, fetcher),
        ),
      );
      return reply({ processed: results.length, results });
    }
    if (path === "approvals" && request.method === "GET")
      return reply(
        await database(
          `kernel_tool_calls?user_id=eq.${user.id}&status=eq.pending&order=created_at.desc&limit=100`,
        ),
      );
    const approval = /^approvals\/([0-9a-f-]+)$/.exec(path);
    if (approval && request.method === "POST") {
      if (!uuid.test(approval[1] ?? "")) throw new GatewayError("Invalid approval.", 400);
      const body = await readJSON(request, 4096);
      if (!["approve", "deny"].includes(body.decision))
        throw new GatewayError("Invalid decision.", 400);
      const decided = await database("rpc/kernel_decide_tool", "POST", {
        call_id: approval[1],
        decision: body.decision,
      });
      if (!decided)
        throw new GatewayError("Approval is unavailable, expired or already decided.", 409);
      return reply({ decided: true });
    }
    const activity = /^jobs\/([0-9a-f-]+)\/activity$/.exec(path);
    if (activity && request.method === "GET") {
      if (!uuid.test(activity[1] ?? "")) throw new GatewayError("Invalid job.", 400);
      return reply(
        await database(
          `kernel_job_events?user_id=eq.${user.id}&job_id=eq.${activity[1]}&order=id.desc&limit=100`,
        ),
      );
    }
    if (path === "search" && request.method === "POST") {
      const body = await readJSON(request, 8192);
      return reply(await searchWeb(body.query, env, request.signal, fetcher));
    }
    if (path === "health" && request.method === "GET")
      return reply({
        providers: await providerHealth(configuredProviders(env), fetcher),
        database: true,
      });
    if (path === "chat/completions" && request.method === "POST")
      return await gatewayStream(
        await readJSON(request),
        configuredProviders(env),
        request.signal,
        fetcher,
      );
    if (path === "export" && request.method === "GET") {
      const tables = ["agents", "memories", "jobs", "notifications"];
      // Explicit cap: callers must paginate larger exports instead of silent truncation.
      const data = await Promise.all(
        tables.map((t) => database(`kernel_${t}?user_id=eq.${user.id}&limit=1001`)),
      );
      if (data.some((rows) => rows.length > 1000))
        throw new GatewayError(
          "Export exceeds 1000 rows per collection; use the paginated database export procedure.",
          409,
        );
      return reply(Object.fromEntries(tables.map((t, i) => [t, data[i]])));
    }
    const match = /^(agents|memories|jobs|notifications)(?:\/([0-9a-f-]+))?$/.exec(path);
    if (!match) throw new GatewayError("Endpoint not found.", 404);
    const collection = match[1]!,
      id = match[2];
    if (id && !uuid.test(id)) throw new GatewayError("Invalid identifier.", 400);
    const target = `kernel_${collection}?user_id=eq.${user.id}${id ? `&id=eq.${id}` : ""}`;
    if (request.method === "GET")
      return reply(await database(`${target}&order=created_at.desc&limit=100`));
    if (request.method === "DELETE" && id && ["agents", "memories"].includes(collection))
      return reply(await database(target, "DELETE"));
    const body = await readJSON(request, 65536);
    if (collection === "agents") {
      let permissions: string[] | undefined;
      if (body.allowed_tools !== undefined) {
        if (
          !Array.isArray(body.allowed_tools) ||
          body.allowed_tools.length > AGENT_TOOLS.length ||
          body.allowed_tools.some((t: unknown) => typeof t !== "string" || !AGENT_TOOLS.includes(t))
        )
          throw new GatewayError("Invalid agent permissions.", 400);
        permissions = [...new Set(body.allowed_tools as string[])];
      }
      if (request.method === "POST" && !id)
        return reply(
          await database("kernel_agents", "POST", {
            user_id: user.id,
            name: textField(body, "name", 80),
            instructions: textField(body, "instructions", 12000),
            ...(permissions ? { allowed_tools: permissions } : {}),
          }),
          201,
        );
      if (request.method === "PATCH" && id)
        return reply(
          await database(target, "PATCH", {
            name: textField(body, "name", 80),
            instructions: textField(body, "instructions", 12000),
            ...(permissions ? { allowed_tools: permissions } : {}),
          }),
        );
    }
    if (
      collection === "memories" &&
      ((request.method === "POST" && !id) || (request.method === "PATCH" && id))
    ) {
      const values = {
        content: textField(body, "content", 16000),
        category: textField(body, "category", 80),
      };
      if (body.agent_id !== undefined && body.agent_id !== null && !uuid.test(body.agent_id))
        throw new GatewayError("Invalid memory agent.", 400);
      const saved = await database(id ? target : "kernel_memories", id ? "PATCH" : "POST", {
        ...values,
        ...(body.agent_id !== undefined ? { agent_id: body.agent_id } : {}),
        ...(!id ? { user_id: user.id } : {}),
      });
      if (saved[0]) {
        try {
          saved[0].indexing = embeddingConfig(env)
            ? (
                await indexMemory(
                  saved[0],
                  env,
                  serviceDatabase(env, fetcher),
                  request.signal,
                  fetcher,
                )
              ).status
            : "not_configured";
        } catch {
          saved[0].indexing = "failed";
        }
      }
      return reply(saved);
    }
    if (collection === "jobs") {
      if (request.method === "POST" && !id) {
        if (!uuid.test(body.agent_id ?? "")) throw new GatewayError("Choose an agent.", 400);
        const due = body.run_at ? new Date(body.run_at) : new Date();
        if (!Number.isFinite(due.getTime())) throw new GatewayError("Invalid schedule.", 400);
        const timezone = typeof body.timezone === "string" ? body.timezone : "UTC";
        try {
          new Intl.DateTimeFormat("en", { timeZone: timezone });
        } catch {
          throw new GatewayError("Invalid timezone.", 400);
        }
        return reply(
          await database("rpc/kernel_enqueue", "POST", {
            agent: body.agent_id,
            prompt: textField(body, "prompt", 16000),
            due: due.toISOString(),
            zone: timezone,
            dedupe: textField(body, "idempotency_key", 100),
          }),
          201,
        );
      }
      if (
        request.method === "PATCH" &&
        id &&
        ["pause", "resume", "terminate"].includes(body.action)
      )
        return reply(
          await database("rpc/kernel_control_job", "POST", { job: id, action: body.action }),
        );
    }
    if (collection === "notifications" && id && request.method === "PATCH")
      return reply(await database(target, "PATCH", { read_at: new Date().toISOString() }));
    throw new GatewayError("Method not allowed.", 405);
  } catch (error) {
    if (request.signal.aborted) return reply({ error: "Request cancelled." }, 499);
    const status = error instanceof GatewayError ? error.status : 500;
    // No prompts, credentials, upstream bodies or raw provider exceptions in logs.
    console.error(JSON.stringify({ event: "cloud_request_failed", requestId, path, status }));
    return reply(
      {
        error: error instanceof GatewayError ? error.message : "Cloud request failed. Try again.",
        requestId,
      },
      status,
    );
  }
}
