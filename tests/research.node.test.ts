import test from "node:test";
import assert from "node:assert/strict";
import { publicAddress, publicURL, readPublicPage } from "../src/lib/server/public-web.server.ts";
import { searchWeb } from "../src/lib/server/research.server.ts";

test("public web reader blocks private, mapped, reserved and unusual URL targets", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fe80::1",
    "2002:7f00:1::",
    "2001:db8::1",
  ])
    assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress("8.8.8.8"), true);
  assert.equal(publicAddress("2606:4700::1111"), true);
  for (const url of [
    "http://example.com",
    "https://user:pass@example.com",
    "https://example.com:444",
    "https://2130706433",
    "https://[::1]",
    "https://host.local",
  ])
    assert.throws(() => publicURL(url));
});
test("website reader validates redirect destinations and pins the checked address", async () => {
  let called = 0;
  await assert.rejects(
    readPublicPage(
      "https://example.com",
      new AbortController().signal,
      async () => [{ address: "8.8.8.8", family: 4 }],
      async (_url, address) => {
        called++;
        assert.equal(address, "8.8.8.8");
        return { status: 302, location: "https://127.0.0.1", html: "" };
      },
    ),
    /Private/,
  );
  assert.equal(called, 1);
  await assert.rejects(
    readPublicPage(
      "https://example.com",
      new AbortController().signal,
      async () => [{ address: "172.20.0.1", family: 4 }],
      async () => {
        throw new Error("must not connect");
      },
    ),
    /private/,
  );
});
test("website cancellation does not wait for a stalled DNS resolver", async () => {
  const controller = new AbortController();
  let rejectLookup!: (reason: Error) => void;
  let connected = false;
  const result = readPublicPage(
    "https://example.com",
    controller.signal,
    () => new Promise((_resolve, reject) => (rejectLookup = reject)),
    async () => {
      connected = true;
      return { status: 200, html: "must not read" };
    },
  );
  controller.abort(new Error("User cancelled"));
  await assert.rejects(result, /User cancelled/);
  rejectLookup(new Error("Late DNS failure"));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(connected, false);
});

test("search returns only API-supplied source records", async () => {
  const result = await searchWeb(
    "topic",
    { BRAVE_SEARCH_API_KEY: "test" },
    new AbortController().signal,
    async () =>
      Response.json({
        web: {
          results: [
            { title: "A", url: "https://example.com/a", description: "Observed snippet" },
            { title: "bad", url: "javascript:alert(1)", description: "bad" },
          ],
        },
      }),
  );
  assert.deepEqual(result.urls, ["https://example.com/a"]);
  assert.match(result.text, /Observed snippet/);
  await assert.rejects(searchWeb("topic", {}, new AbortController().signal), /not configured/);
});
