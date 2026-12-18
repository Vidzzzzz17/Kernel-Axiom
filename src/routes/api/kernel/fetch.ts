import { createFileRoute } from "@tanstack/react-router";
import { readPublicPage } from "@/lib/kernel/public-web-reader";
/** Read only bounded content from explicitly approved HTTPS origins. */
export const Route = createFileRoute("/api/kernel/fetch")({
  server: { handlers: { POST: ({ request }) => readPublicPage(request) } },
});
