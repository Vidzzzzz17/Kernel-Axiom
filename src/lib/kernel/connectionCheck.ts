import { streamChat, type StreamResult } from "./modelClient";
import type { Settings } from "./types";

// No user messages, workspace data or real tools belong in a readiness probe.
export function confirmedTools(result: StreamResult) {
  const [call] = result.toolCalls;
  if (
    result.toolCalls.length !== 1 ||
    !call?.id?.trim() ||
    call.type !== "function" ||
    call.function.name !== "connection_check"
  )
    return false;
  try {
    const args: unknown = JSON.parse(call.function.arguments);
    return (
      args !== null &&
      typeof args === "object" &&
      !Array.isArray(args) &&
      Object.keys(args).length === 0
    );
  } catch {
    return false;
  }
}

export async function checkConnection(settings: Settings, pc: boolean, signal: AbortSignal) {
  if (settings.provider === "demo" || (pc && settings.provider === "embedded"))
    throw new Error("Choose a model that supports computer actions.");
  signal.throwIfAborted();
  const result = await streamChat({
    settings,
    signal,
    onToken: () => undefined,
    messages: [
      {
        role: "user",
        content: pc
          ? "Call connection_check once with an empty object. Do nothing else."
          : "What is two plus two? Reply with one digit.",
      },
    ],
    ...(pc
      ? {
          tools: [
            {
              type: "function" as const,
              function: {
                name: "connection_check",
                description: "Check tool support without performing any action.",
                parameters: {
                  type: "object",
                  properties: {},
                  required: [],
                  additionalProperties: false,
                },
              },
            },
          ],
        }
      : {}),
  });
  signal.throwIfAborted();
  if (pc && !confirmedTools(result)) throw new Error("The model did not confirm tool support.");
  if (!pc && (!result.text.trim() || result.toolCalls.length)) throw new Error("No text reply.");
}
