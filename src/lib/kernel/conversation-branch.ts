import type { ChatMessage } from "./types.ts";

/** Re-run the selected turn in a new conversation without altering the original. */
export function selectBranch(messages: ChatMessage[], messageId: string) {
  let index = messages.findIndex((m) => m.id === messageId);
  if (index < 0) throw new Error("Message no longer exists.");
  while (index >= 0 && messages[index]?.role !== "user") index--;
  const user = messages[index];
  if (!user) throw new Error("No user prompt precedes this reply.");
  return { history: messages.slice(0, index), prompt: user.content };
}
