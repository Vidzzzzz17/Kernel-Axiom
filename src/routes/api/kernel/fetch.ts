import { createFileRoute } from "@tanstack/react-router";
import { readPublicPage } from "@/lib/server/public-web.server";
import { readJSON } from "@/lib/server/cloud.server";

export const Route = createFileRoute("/api/kernel/fetch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const body = await readJSON(request, 8192);
          if (typeof body?.url !== "string")
            return Response.json({ error: "Invalid URL." }, { status: 400 });
          return Response.json(await readPublicPage(body.url, request.signal), {
            headers: { "Cache-Control": "no-store" },
          });
        } catch {
          return Response.json(
            {
              error:
                "Could not read that public HTTPS page. The target may be blocked, unavailable or too large.",
            },
            { status: 400 },
          );
        }
      },
    },
  },
});
