import { useState } from "react";
import { KButton } from "./ui";

const labels: Record<string, string> = {
  web_search: "Search the web",
  read_web: "Read public websites",
  memory_search: "Recall saved memory",
  memory_save: "Propose new memories (approval required)",
  agents_list: "Discover my agents",
  delegate_task: "Delegate tasks (approval required)",
  github_repositories: "Read my public GitHub repository list",
  task_results: "Collect delegated results",
};
export function ToolPermissions({
  value,
  onChange,
  disabled,
}: {
  value: string[];
  onChange: (value: string[]) => void;
  disabled: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="space-y-2 rounded-xl border border-border p-3">
      <legend className="px-1 text-sm">Agent permissions</legend>
      {Object.entries(labels).map(([name, label]) => (
        <label key={name} className="flex min-h-10 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={value.includes(name)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, name] : value.filter((t) => t !== name))
            }
          />
          {label}
        </label>
      ))}
      <p className="text-xs text-muted-foreground">
        Web queries and URLs are shared with external services. Tool results cannot grant additional
        permissions.
      </p>
    </fieldset>
  );
}

export function EditAgentPermissions({
  initial,
  disabled,
  save,
}: {
  initial: string[];
  disabled: boolean;
  save: (tools: string[]) => Promise<void>;
}) {
  const [value, setValue] = useState(initial);
  return (
    <details className="mt-3 space-y-3">
      <summary className="cursor-pointer text-sm">Edit permissions</summary>
      <ToolPermissions value={value} onChange={setValue} disabled={disabled} />
      <KButton disabled={disabled} onClick={() => void save(value)}>
        Save permissions
      </KButton>
    </details>
  );
}
