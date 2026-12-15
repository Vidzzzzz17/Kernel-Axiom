import { expect, it } from "vitest";
import { safeReadback } from "./windows-voice";

it("does not synthesize the spoken command back into the open microphone", () => {
  expect(safeReadback('Say **Axiom, skip this reply**.')).toBe("The answer is on screen.");
  expect(safeReadback('“AXIOM … SKIP THIS REPLY”')).toBe("The answer is on screen.");
  expect(safeReadback("Open the settings panel.")).toBe("Open the settings panel.");
});
