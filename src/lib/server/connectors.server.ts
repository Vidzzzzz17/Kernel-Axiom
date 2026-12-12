import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { Environment } from "./model-gateway.server.ts";
import { GatewayError } from "./model-gateway.server.ts";
import type { ServiceDatabase } from "./service-database.server.ts";

function vaultKey(env: Environment) {
  const value = env["CONNECTOR_ENCRYPTION_KEY"] ?? "";
  if (!/^[0-9a-f]{64}$/i.test(value))
    throw new GatewayError("Connector encryption is not configured.", 503);
  return Buffer.from(value, "hex");
}
export function sealCredential(value: unknown, owner: string, purpose: string, env: Environment) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", vaultKey(env), iv);
  cipher.setAAD(Buffer.from(owner + ":" + purpose));
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((b) => b.toString("base64url")).join(".");
}
export function openCredential<T>(
  value: string,
  owner: string,
  purpose: string,
  env: Environment,
): T {
  const parts = value.split(".");
  if (parts.length !== 3 || value.length > 32768) throw new Error("Invalid encrypted credential");
  const [iv, tag, encrypted] = parts.map((p) => Buffer.from(p, "base64url"));
  if (!iv || iv.length !== 12 || !tag || tag.length !== 16 || !encrypted)
    throw new Error("Invalid encrypted credential");
  const decipher = createDecipheriv("aes-256-gcm", vaultKey(env), iv);
  decipher.setAAD(Buffer.from(owner + ":" + purpose));
  decipher.setAuthTag(tag);
  return JSON.parse(
    Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8"),
  ) as T;
}
function settings(env: Environment) {
  vaultKey(env);
  const id = env["GITHUB_OAUTH_CLIENT_ID"],
    secret = env["GITHUB_OAUTH_CLIENT_SECRET"];
  const url = new URL(env["KERNEL_PUBLIC_URL"] || "https://invalid.invalid");
  if (
    !id ||
    !secret ||
    url.hostname === "invalid.invalid" ||
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new GatewayError("GitHub OAuth is not configured.", 503);
  return {
    id,
    secret,
    origin: url.origin,
    callback: url.origin + "/api/cloud/connectors/github/callback",
  };
}
export function githubConfigured(env: Environment) {
  try {
    settings(env);
    return true;
  } catch {
    return false;
  }
}
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

async function boundedJSON(response: Response) {
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new GatewayError("GitHub request failed. Reconnect or try later.", 502);
  }
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 262144) throw new Error("GitHub response exceeded limit");
      chunks.push(part.value);
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
function githubHeaders(token: string) {
  return {
    Accept: "application/vnd.github+json",
    Authorization: "Bearer " + token,
    "X-GitHub-Api-Version": "2026-03-10",
  };
}
export async function beginGithub(owner: string, env: Environment, db: ServiceDatabase) {
  const config = settings(env),
    state = randomBytes(32).toString("base64url"),
    verifier = randomBytes(48).toString("base64url");
  await db("rpc/kernel_oauth_begin", {
    owner,
    state_hash: hash(state),
    verifier: sealCredential(verifier, owner, "github-pkce", env),
  });
  const url = new URL("https://github.com/login/oauth/authorize");
  url.search = new URLSearchParams({
    client_id: config.id,
    redirect_uri: config.callback,
    scope: "read:user",
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return { authorizeURL: url.href };
}
type Credential = { accessToken: string; expiresAt: number | null };
export async function finishGithub(
  owner: string,
  params: URLSearchParams,
  env: Environment,
  db: ServiceDatabase,
  fetcher: typeof fetch = fetch,
) {
  const config = settings(env),
    state = params.get("state") ?? "",
    code = params.get("code") ?? "";
  if (!/^[A-Za-z0-9_-]{43}$/.test(state))
    throw new GatewayError("Invalid OAuth state. Start connecting again.", 400);
  const ciphertext = await db<string | null>("rpc/kernel_oauth_consume", {
    owner,
    state_hash: hash(state),
  });
  if (!ciphertext) throw new GatewayError("OAuth request expired or was already used.", 400);
  if (params.has("error") || !code || code.length > 1024)
    throw new GatewayError("GitHub authorization was not completed.", 400);
  const verifier = openCredential<string>(ciphertext, owner, "github-pkce", env);
  const result = await boundedJSON(
    await fetcher("https://github.com/login/oauth/access_token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: config.id,
        client_secret: config.secret,
        code,
        redirect_uri: config.callback,
        code_verifier: verifier,
      }),
    }),
  );
  const token = result["access_token"];
  if (typeof token !== "string" || !token || token.length > 4096 || result["error"])
    throw new GatewayError("GitHub authorization failed.", 502);
  const profile = await boundedJSON(
    await fetcher("https://api.github.com/user", {
      headers: githubHeaders(token),
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    }),
  );
  if (typeof profile["login"] !== "string" || !/^[A-Za-z0-9-]{1,39}$/.test(profile["login"]))
    throw new GatewayError("GitHub account could not be verified.", 502);
  const seconds = Number(result["expires_in"]);
  const credential: Credential = {
    accessToken: token,
    expiresAt: Number.isFinite(seconds) && seconds > 0 ? Date.now() + seconds * 1000 : null,
  };
  await db("rpc/kernel_connect_github", {
    owner,
    label: profile["login"],
    scopes: typeof result["scope"] === "string" ? result["scope"].slice(0, 1000) : "read:user",
    state_hash: hash(state),
    ciphertext: sealCredential(credential, owner, "github-token", env),
  });
  return config.origin;
}
async function credential(owner: string, env: Environment, db: ServiceDatabase) {
  const encrypted = await db<string | null>("rpc/kernel_connector_token", {
    owner,
    provider: "github",
  });
  if (!encrypted) throw new GatewayError("Connect GitHub in Cloud settings first.", 409);
  const value = openCredential<Credential>(encrypted, owner, "github-token", env);
  if (!value.accessToken || (value.expiresAt !== null && value.expiresAt <= Date.now()))
    throw new GatewayError("GitHub authorization expired. Reconnect in Cloud settings.", 409);
  return value;
}
export async function githubRepositories(
  owner: string,
  env: Environment,
  db: ServiceDatabase,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  const token = await credential(owner, env, db);
  const response = await boundedJSON(
    await fetcher(
      "https://api.github.com/user/repos?visibility=public&affiliation=owner&sort=updated&per_page=20",
      {
        headers: githubHeaders(token.accessToken),
        redirect: "error",
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      },
    ),
  );
  if (!Array.isArray(response))
    throw new GatewayError("GitHub returned invalid repository data.", 502);
  return {
    repositories: response.slice(0, 20).map((r: Record<string, unknown>) => ({
      name: String(r["full_name"] ?? "").slice(0, 160),
      description: String(r["description"] ?? "").slice(0, 500),
      url:
        typeof r["html_url"] === "string" &&
        /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/.test(r["html_url"])
          ? r["html_url"]
          : "",
      updated_at: String(r["updated_at"] ?? "").slice(0, 40),
    })),
    limit: 20,
  };
}
export async function disconnectGithub(
  owner: string,
  env: Environment,
  db: ServiceDatabase,
  fetcher: typeof fetch = fetch,
) {
  let revoked = false;
  try {
    const config = settings(env),
      value = await credential(owner, env, db);
    const response = await fetcher(
      "https://api.github.com/applications/" + encodeURIComponent(config.id) + "/grant",
      {
        method: "DELETE",
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: "Basic " + Buffer.from(config.id + ":" + config.secret).toString("base64"),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ access_token: value.accessToken }),
      },
    );
    revoked = response.status === 204;
    await response.body?.cancel();
  } catch {
    /* Local disconnection must still remove credentials when GitHub is unavailable. */
  }
  await db("rpc/kernel_disconnect_github", { owner });
  return {
    disconnected: true,
    revoked,
    ...(revoked
      ? {}
      : {
          warning:
            "Local access removed. Revoke the OAuth app in GitHub Settings > Applications to confirm remote revocation.",
        }),
  };
}
