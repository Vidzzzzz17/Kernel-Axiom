import { createFileRoute } from "@tanstack/react-router";
import { readablePage, readLimitedText, validatePublicHttpUrl } from "@/lib/kernel/safeFetch";

/** Bounded, redirect-checked read-only fetch for the agent's fetch_url tool. */
export const Route = createFileRoute("/api/kernel/fetch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: { url?: unknown };
        try {
          const raw = await request.text();
          if (raw.length > 16_384) return Response.json({ error: "Request too large." }, { status: 413 });
          body = JSON.parse(raw) as { url?: unknown };
        } catch { return Response.json({ error: "Invalid request." }, { status: 400 }); }
        if (typeof body.url !== "string" || body.url.length > 2048) return Response.json({ error: "Invalid URL." }, { status: 400 });

        const controller = new AbortController();
        const abort = () => controller.abort(request.signal.reason);
        request.signal.addEventListener("abort", abort, { once: true });
        const timer = setTimeout(() => controller.abort(new Error("Fetch timed out.")), 12_000);
        try {
          let target = validatePublicHttpUrl(body.url);
          let response: Response | undefined;
          for (let hop = 0; hop <= 3; hop++) {
            response = await fetch(target, {
              headers: { "User-Agent": "KernelAxiom/1.0", Accept: "text/html,application/xhtml+xml,text/plain;q=0.9" },
              redirect: "manual", signal: controller.signal,
            });
            if (![301, 302, 303, 307, 308].includes(response.status)) break;
            const location = response.headers.get("location");
            if (!location || hop === 3) return Response.json({ error: "The page redirected too many times." }, { status: 502 });
            target = validatePublicHttpUrl(new URL(location, target));
            await response.body?.cancel();
          }
          if (!response) return Response.json({ error: "No response from the page." }, { status: 502 });
          if (!response.ok) return Response.json({ error: `The page returned HTTP ${response.status}.` }, { status: 502 });
          const type = response.headers.get("content-type")?.toLowerCase() ?? "";
          if (!(type.includes("text/html") || type.includes("application/xhtml+xml") || type.startsWith("text/plain"))) {
            await response.body?.cancel();
            return Response.json({ error: "This page does not return readable text." }, { status: 415 });
          }
          const source = await readLimitedText(response, 1_000_000);
          const page = readablePage(source);
          return Response.json({ status: response.status, url: target.toString(), ...page });
        } catch (error) {
          const message = (error as Error).message;
          const status = message.includes("public HTTP") || message.includes("Invalid URL") ? 400 : message.includes("too large") ? 413 : controller.signal.aborted ? 504 : 502;
          return Response.json({ error: status === 400 || status === 413 ? message : "The page could not be fetched safely." }, { status });
        } finally {
          clearTimeout(timer);
          request.signal.removeEventListener("abort", abort);
        }
      },
    },
  },
});
