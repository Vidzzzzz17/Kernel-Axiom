import { createFileRoute } from "@tanstack/react-router";
import { cloudHandler } from "@/lib/server/cloud.server";

export const Route = createFileRoute("/api/cloud/$")({
  server: {
    handlers: {
      GET: ({ request }) => cloudHandler(request),
      POST: ({ request }) => cloudHandler(request),
      PATCH: ({ request }) => cloudHandler(request),
      DELETE: ({ request }) => cloudHandler(request),
    },
  },
});
