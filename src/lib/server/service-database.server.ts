import type { Environment } from "./model-gateway.server.ts";

export type ServiceDatabase = <T = unknown>(path: string, body?: unknown) => Promise<T>;
export function serviceDatabase(env: Environment, fetcher: typeof fetch = fetch): ServiceDatabase {
  const key = env["SUPABASE_SERVICE_ROLE_KEY"],
    base = env["SUPABASE_URL"];
  if (!key || !base) throw new Error("Service database is not configured");
  const url = new URL(base);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash)
    throw new Error("Invalid service database URL");
  return async <T>(path: string, body?: unknown): Promise<T> => {
    const response = await fetcher(`${base.replace(/\/$/, "")}/rest/v1/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(7000),
      redirect: "error",
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Service storage operation failed");
    }
    return response.json() as Promise<T>;
  };
}
