import { useState, type SetStateAction } from "react";

// The empty composer has its own slot. Unsent text and attachments stay in
// memory and never enter conversation history or a model request on navigation.
export function useTaskDrafts(taskId: string | null) {
  const [drafts, setDrafts] = useState(() => new Map<string | null, string>());
  function update(id: string | null, action: SetStateAction<string>) {
    setDrafts(previous => {
      const current = previous.get(id) ?? "";
      const next = typeof action === "function" ? action(current) : action;
      if (current === next) return previous;
      const copy = new Map(previous);
      if (next) copy.set(id, next);
      else copy.delete(id);
      return copy;
    });
  }
  return {
    value: drafts.get(taskId) ?? "",
    setValue: (action: SetStateAction<string>) => update(taskId, action),
    clear: (id: string) => update(id, ""),
    insertPrompt: (prompt: string) => update(null, current => current ? current + "\n\n" + prompt : prompt),
  };
}
