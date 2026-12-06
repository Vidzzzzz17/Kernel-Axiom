import { createFileRoute } from "@tanstack/react-router";
import { workerHandler } from "@/lib/server/worker.server";
export const Route = createFileRoute("/api/worker")({
  server: { handlers: { POST: ({ request }) => workerHandler(request) } },
});
