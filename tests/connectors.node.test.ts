import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  sealCredential,
  openCredential,
  beginGithub,
  finishGithub,
  githubRepositories,
  disconnectGithub,
} from "../src/lib/server/connectors.server.ts";
import type { ServiceDatabase } from "../src/lib/server/service-database.server.ts";
const env = {
  CONNECTOR_ENCRYPTION_KEY: "12".repeat(32),
  GITHUB_OAUTH_CLIENT_ID: "fixture",
  GITHUB_OAUTH_CLIENT_SECRET: "fixture-secret",
  KERNEL_PUBLIC_URL: "https://app.example.com",
};
test("credential encryption authenticates owner, purpose and ciphertext", () => {
  const sealed = sealCredential({ accessToken: "fixture-token" }, "owner", "github-token", env);
  assert.equal(sealed.includes("fixture-token"), false);
  assert.deepEqual(openCredential(sealed, "owner", "github-token", env), {
    accessToken: "fixture-token",
  });
  assert.throws(() => openCredential(sealed, "other", "github-token", env));
  assert.throws(() => openCredential(sealed, "owner", "github-pkce", env));
  const parts = sealed.split(".");
  parts[2] = (parts[2]?.startsWith("A") ? "B" : "A") + parts[2]?.slice(1);
  assert.throws(() => openCredential(parts.join("."), "owner", "github-token", env));
});
test("GitHub PKCE binds one-time state to account and keeps tokens out of results", async () => {
  let pending: Record<string, string> = {},
    saved: Record<string, string> = {},
    consumed = false;
  const db = (async (path: string, body: unknown) => {
    const args = body as Record<string, string>;
    if (path === "rpc/kernel_oauth_begin") {
      pending = args;
      return null;
    }
    if (path === "rpc/kernel_oauth_consume") {
      if (
        consumed ||
        args["owner"] !== pending["owner"] ||
        args["state_hash"] !== pending["state_hash"]
      )
        return null;
      consumed = true;
      return pending["verifier"];
    }
    if (path === "rpc/kernel_connect_github") {
      saved = args;
      return null;
    }
    if (path === "rpc/kernel_connector_token") return saved["ciphertext"];
    throw new Error("Unexpected database call");
  }) as ServiceDatabase;
  const start = await beginGithub("owner", env, db),
    url = new URL(start.authorizeURL);
  assert.equal(url.searchParams.get("scope"), "read:user");
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
  const verifier = openCredential<string>(pending["verifier"]!, "owner", "github-pkce", env);
  assert.equal(
    url.searchParams.get("code_challenge"),
    createHash("sha256").update(verifier).digest("base64url"),
  );
  const params = new URLSearchParams({ state: url.searchParams.get("state")!, code: "valid-code" });
  await assert.rejects(() => finishGithub("other", params, env, db), /expired/);
  let calls = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    if (String(input).includes("access_token")) {
      const body = JSON.parse(String(init?.body));
      assert.equal(body.code_verifier, verifier);
      assert.equal(
        body.redirect_uri,
        "https://app.example.com/api/cloud/connectors/github/callback",
      );
      return Response.json({ access_token: "fixture-token", scope: "read:user", expires_in: 3600 });
    }
    if (String(input).endsWith("/user")) return Response.json({ login: "octocat" });
    assert.match(String(input), /visibility=public/);
    assert.equal(
      (init?.headers as Record<string, string>)["Authorization"],
      "Bearer fixture-token",
    );
    return Response.json([
      {
        full_name: "octocat/example",
        html_url: "https://github.com/octocat/example",
        description: "Example",
      },
    ]);
  }) as typeof fetch;
  assert.equal(await finishGithub("owner", params, env, db, fetcher), env.KERNEL_PUBLIC_URL);
  assert.equal(saved["state_hash"], pending["state_hash"]);
  await assert.rejects(() => finishGithub("owner", params, env, db, fetcher), /already used/);
  const repos = await githubRepositories("owner", env, db, new AbortController().signal, fetcher);
  assert.equal(repos.repositories[0]?.name, "octocat/example");
  assert.equal(JSON.stringify(repos).includes("fixture-token"), false);
  assert.equal(calls, 3);
});
test("disconnect removes local credentials when remote revocation fails", async () => {
  let deleted = false;
  const db = (async (path: string) => {
    if (path === "rpc/kernel_disconnect_github") {
      deleted = true;
      return null;
    }
    return sealCredential(
      { accessToken: "fixture", expiresAt: null },
      "owner",
      "github-token",
      env,
    );
  }) as ServiceDatabase;
  const result = await disconnectGithub(
    "owner",
    env,
    db,
    (async () => new Response(null, { status: 503 })) as typeof fetch,
  );
  assert.equal(deleted, true);
  assert.equal(result.revoked, false);
  assert.ok(result.warning);
});
