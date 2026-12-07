import { describe, expect, it } from "vitest";

import { DEFAULT_SETTINGS } from "@/lib/kernel/db";
import { PROVIDER_PRESETS, friendlyMessage, resolveBase } from "@/lib/kernel/modelClient";
import { normalizeProviderSettings } from "@/lib/kernel/providerSettings";

describe("Default model", () => {
  it("repairs a stale free-provider model and browser-blocked endpoint", () => {
    const result = normalizeProviderSettings({
      ...DEFAULT_SETTINGS,
      baseUrl: "https://text.pollinations.ai/openai",
      model: "mistral",
    });
    expect(result.baseUrl).toBe("/api/opensource");
    expect(result.model).toBe("openai-fast");
  });
  it("preserves the existing legacy connection settings", () => {
    expect(DEFAULT_SETTINGS.provider).toBe("opensource");
    expect(PROVIDER_PRESETS.opensource.needsKey).toBe(false);
    expect(DEFAULT_SETTINGS.baseUrl).toBe(PROVIDER_PRESETS.opensource.baseUrl);
    expect(DEFAULT_SETTINGS.model).toBe(PROVIDER_PRESETS.opensource.model);
  });

  it("sends the open-source base URL through the app's own bridge, not the public host", () => {
    expect(resolveBase(PROVIDER_PRESETS.opensource.baseUrl)).toBe("/api/opensource");
  });

  it("explains legacy access failures without promising a timed recovery", () => {
    const msg = friendlyMessage("opensource", 402, "Provider error 402: FREE_LIMIT");
    expect(msg).toContain("Check access and quota");
    expect(msg).not.toContain("credits");
  });

  it("keeps the credit message for the built-in provider", () => {
    expect(friendlyMessage("kernel", 402, "Provider error 402")).toContain("credits");
  });
});

describe("Second free model", () => {
  it("offers a free Gemma model through OpenRouter", () => {
    expect(PROVIDER_PRESETS.openrouterfree.model.endsWith(":free")).toBe(true);
  });
});
