export interface AgentTaskGrantStore {
  issue(resource: string): string;
  consume(token: string, resource: string): boolean;
  revoke(token: string): boolean;
  revokeAll(): void;
  size(): number;
}

export interface AgentTaskGrant {
  taskId: string;
  resource: string;
  expiresAt: number;
}

export function createAgentTaskGrantStore(
  taskId: string,
  options: { ttlMs?: number; now?: () => number; createId?: () => string } = {},
) {
  if (typeof taskId !== "string" || !taskId.trim() || taskId.length > 256) {
    throw new Error("Invalid task grant scope.");
  }
  const ttlMs = options.ttlMs ?? 30_000;
  const now = options.now ?? Date.now;
  const createId = options.createId ?? (() => {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
    throw new Error("A secure grant ID generator is required.");
  });
  const grants = new Map<string, AgentTaskGrant>();

  const issue = (resource: string) => {
    if (!taskId || !resource || resource.length > 256) throw new Error("Invalid task grant scope.");
    const token = createId();
    grants.set(token, { taskId, resource, expiresAt: now() + ttlMs });
    return token;
  };
  const consume = (token: string, resource: string) => {
    const grant = grants.get(token);
    grants.delete(token);
    return !!grant && grant.taskId === taskId && grant.resource === resource && grant.expiresAt >= now();
  };
  const revoke = (token: string) => grants.delete(token);
  const revokeAll = () => grants.clear();
  return { issue, consume, revoke, revokeAll, size: () => grants.size } satisfies AgentTaskGrantStore;
}
