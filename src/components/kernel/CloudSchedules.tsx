import { useCallback, useEffect, useState } from "react";
import { KButton } from "./ui";
type Config = {
  frequency: "daily" | "weekly" | "interval";
  timezone: string;
  time: string;
  weekdays: number[];
  interval_minutes: number;
  condition: { kind: "always" | "page_changed" | "page_contains"; url: string; text: string };
};
type Schedule = {
  id: string;
  name: string;
  enabled: boolean;
  next_run: string;
  last_error: string | null;
  config: Config;
};
type Props = {
  agents: { id: string; name: string }[];
  api: (path: string, method?: string, body?: unknown) => Promise<unknown>;
};
const field = "w-full rounded-xl border border-input bg-background/70 p-3 text-sm";
export function CloudSchedules({ agents, api }: Props) {
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [agent, setAgent] = useState("");
  const [name, setName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [config, setConfig] = useState<Config>({
    frequency: "daily",
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    time: "09:00",
    weekdays: [1, 2, 3, 4, 5],
    interval_minutes: 60,
    condition: { kind: "always", url: "", text: "" },
  });
  const refresh = useCallback(async () => {
    setSchedules((await api("schedules")) as Schedule[]);
  }, [api]);
  useEffect(() => {
    void refresh().catch((e) => setError((e as Error).message));
  }, [refresh]);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await work();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="space-y-3" aria-label="Recurring schedules">
      <div className="flex items-center justify-between gap-3">
        <h4>Recurring schedules</h4>
        <KButton disabled={busy} onClick={() => void run(refresh)}>
          Refresh schedules
        </KButton>
      </div>
      <p className="text-xs text-muted-foreground">
        Schedules run on the server when its scheduler is configured. Website monitors require the
        agent’s website-reading permission.
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            await api("schedules", "POST", { agent_id: agent, name, prompt, config });
            setName("");
            setPrompt("");
          });
        }}
      >
        <label className="block text-sm">
          Schedule name
          <input
            className={field}
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Agent
          <select
            className={field}
            required
            value={agent}
            onChange={(e) => setAgent(e.target.value)}
          >
            <option value="">Select an agent</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          Task
          <textarea
            className={field}
            required
            maxLength={16000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Frequency
            <select
              className={field}
              value={config.frequency}
              onChange={(e) =>
                setConfig({ ...config, frequency: e.target.value as Config["frequency"] })
              }
            >
              <option value="daily">Daily</option>
              <option value="weekly">Selected weekdays</option>
              <option value="interval">Every few minutes or hours</option>
            </select>
          </label>
          <label className="block text-sm">
            Timezone
            <input
              className={field}
              required
              maxLength={80}
              value={config.timezone}
              onChange={(e) => setConfig({ ...config, timezone: e.target.value })}
            />
          </label>
          {config.frequency === "interval" ? (
            <label className="block text-sm">
              Interval in minutes
              <input
                className={field}
                type="number"
                required
                min={15}
                max={40320}
                value={config.interval_minutes}
                onChange={(e) => setConfig({ ...config, interval_minutes: Number(e.target.value) })}
              />
            </label>
          ) : (
            <label className="block text-sm">
              Local time
              <input
                className={field}
                type="time"
                required
                value={config.time}
                onChange={(e) => setConfig({ ...config, time: e.target.value })}
              />
            </label>
          )}
        </div>
        {config.frequency === "weekly" && (
          <fieldset className="flex flex-wrap gap-3">
            <legend className="text-sm">Weekdays</legend>
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, i) => (
              <label key={day} className="text-sm">
                <input
                  type="checkbox"
                  checked={config.weekdays.includes(i)}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      weekdays: e.target.checked
                        ? [...config.weekdays, i]
                        : config.weekdays.filter((d) => d !== i),
                    })
                  }
                />{" "}
                {day}
              </label>
            ))}
          </fieldset>
        )}
        <label className="block text-sm">
          Run condition
          <select
            className={field}
            value={config.condition.kind}
            onChange={(e) =>
              setConfig({
                ...config,
                condition: {
                  ...config.condition,
                  kind: e.target.value as Config["condition"]["kind"],
                },
              })
            }
          >
            <option value="always">Every occurrence</option>
            <option value="page_changed">When website text changes</option>
            <option value="page_contains">When website text starts containing a phrase</option>
          </select>
        </label>
        {config.condition.kind !== "always" && (
          <label className="block text-sm">
            Public HTTPS website
            <input
              className={field}
              required
              type="url"
              maxLength={4096}
              value={config.condition.url}
              onChange={(e) =>
                setConfig({ ...config, condition: { ...config.condition, url: e.target.value } })
              }
            />
          </label>
        )}
        {config.condition.kind === "page_contains" && (
          <label className="block text-sm">
            Phrase to monitor
            <input
              className={field}
              required
              maxLength={1000}
              value={config.condition.text}
              onChange={(e) =>
                setConfig({ ...config, condition: { ...config.condition, text: e.target.value } })
              }
            />
          </label>
        )}
        <p className="text-xs text-muted-foreground">
          Daylight-saving gaps are skipped; repeated local times run once. Missed occurrences are
          combined into one run. Change monitoring first saves a baseline; phrase monitoring runs on
          a new match. Monitoring reads the first 12,000 characters of public page text.
        </p>
        <KButton type="submit" disabled={busy || !agents.length}>
          Create schedule
        </KButton>
      </form>
      {schedules.map((s) => (
        <article key={s.id} className="space-y-2 rounded-xl border border-border p-3">
          <p className="text-sm font-medium">
            {s.name} · {s.enabled ? "Enabled" : "Paused"}
          </p>
          <p className="text-xs text-muted-foreground">
            Next: {new Date(s.next_run).toLocaleString(undefined, { timeZone: s.config.timezone })}{" "}
            ({s.config.timezone})
          </p>
          {s.last_error && <p className="text-xs text-destructive">{s.last_error}</p>}
          <div className="flex gap-2">
            <KButton
              disabled={busy}
              onClick={() =>
                void run(() =>
                  api("schedules/" + s.id, "PATCH", { action: s.enabled ? "pause" : "resume" }),
                )
              }
            >
              {s.enabled ? "Pause" : "Resume"}
            </KButton>
            <KButton
              disabled={busy}
              onClick={() => {
                if (window.confirm("Delete this schedule? Existing task history will remain."))
                  void run(() => api("schedules/" + s.id, "PATCH", { action: "delete" }));
              }}
            >
              Delete
            </KButton>
          </div>
        </article>
      ))}
      {!schedules.length && (
        <p className="text-xs text-muted-foreground">No recurring schedules.</p>
      )}
    </section>
  );
}
