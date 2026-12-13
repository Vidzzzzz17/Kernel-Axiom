import { createFileRoute } from "@tanstack/react-router";
import {
  GatewayError,
  configuredProviders,
  gatewayStream,
} from "@/lib/server/model-gateway.server";

/** Fixed keyless provider. Never forward incoming credentials or a client-supplied model. */
export const Route = createFileRoute("/api/opensource/chat/completions")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return Response.json({ error: "Invalid request." }, { status: 400 });
        }

        try {
          const { messages, tools } = (body ?? {}) as { messages?: unknown; tools?: unknown };
          return await gatewayStream(
            { messages, tools },
            configuredProviders({ VITE_KERNEL_FREE_ONLY: "true" }),
            request.signal,
          );
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof GatewayError)
            return Response.json({ error: error.message }, { status: error.status });
          return Response.json({ error: "Free model unavailable." }, { status: 503 });
        }
      },
    },
  },
});
