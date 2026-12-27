import { describe, expect, it } from "vitest";
import { readablePage, readLimitedText, validatePublicHttpUrl } from "../lib/kernel/safeFetch";

describe("safe page fetching helpers", () => {
  it("accepts public HTTP(S) URLs and strips fragments", () => {
    expect(validatePublicHttpUrl("https://example.com/path#section").toString()).toBe("https://example.com/path");
    expect(validatePublicHttpUrl("http://example.org").hostname).toBe("example.org");
  });
  it.each(["file:///etc/passwd", "javascript:alert(1)", "http://localhost", "http://127.0.0.1", "http://10.0.0.1", "http://192.168.1.1", "http://169.254.169.254", "http://[::1]", "http://printer.local", "http://service.internal", "https://user:pass@example.com"])("rejects unsafe URL %s", (url) => {
    expect(() => validatePublicHttpUrl(url)).toThrow();
  });
  it("extracts readable text without script/style contents", () => {
    expect(readablePage("<title> Example </title><script>secret()</script><style>.x{}</style><p>Hello &amp; welcome</p>")).toEqual({ title: "Example", text: "Hello & welcome" });
  });
  it("caps streamed response size", async () => {
    const response = new Response("123456");
    await expect(readLimitedText(response, 5)).rejects.toThrow("too large");
  });
});
