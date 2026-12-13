import { useCallback, useEffect, useState } from "react";
import { KButton } from "./ui";
type Props = { api: (path: string, method?: string, body?: unknown) => Promise<unknown> };
type Status = {
  githubConfigured: boolean;
  connections: { provider: string; account_label: string; scopes: string }[];
};
export function CloudConnectors({ api }: Props) {
  const [status, setStatus] = useState<Status | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => setStatus((await api("connectors")) as Status), [api]);
  useEffect(() => {
    void refresh().catch((e) => setMessage((e as Error).message));
  }, [refresh]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setMessage("");
    try {
      await work();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const connection = status?.connections.find((c) => c.provider === "github");
  return (
    <section
      className="space-y-3 rounded-xl border border-border p-3"
      aria-label="Connected applications"
    >
      <h4>Connected applications</h4>
      <p className="text-sm">GitHub · {connection ? connection.account_label : "Not connected"}</p>
      <p className="text-xs text-muted-foreground">
        Connect through GitHub to let permitted agents list your public repositories. This connector
        requests read:user; it does not request private repository or write access. Grant the
        repository tool separately in agent permissions.
      </p>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      {status && !status.githubConfigured && (
        <p className="text-xs text-muted-foreground">
          GitHub OAuth needs server configuration before you can connect.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <KButton
          disabled={busy || !status?.githubConfigured}
          onClick={() =>
            void run(async () => {
              const result = (await api("connectors/github/start", "POST", {})) as {
                authorizeURL: string;
              };
              const url = new URL(result.authorizeURL);
              if (url.origin !== "https://github.com" || url.pathname !== "/login/oauth/authorize")
                throw new Error("Invalid authorization destination");
              window.location.assign(url.href);
            })
          }
        >
          {connection ? "Reconnect GitHub" : "Connect GitHub"}
        </KButton>
        {connection && (
          <KButton
            disabled={busy}
            onClick={() => {
              if (window.confirm("Disconnect GitHub and revoke this app’s GitHub authorization?"))
                void run(async () => {
                  const result = (await api("connectors/github", "DELETE")) as { warning?: string };
                  await refresh();
                  setMessage(result.warning ?? "GitHub disconnected and authorization revoked.");
                });
            }}
          >
            Disconnect
          </KButton>
        )}
        <KButton disabled={busy} onClick={() => void run(refresh)}>
          Refresh connections
        </KButton>
      </div>
    </section>
  );
}
