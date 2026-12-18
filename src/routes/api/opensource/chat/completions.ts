import { createFileRoute } from "@tanstack/react-router";

/** The previous anonymous provider now requires authentication. Never offer a fake free reply. */
export const Route = createFileRoute("/api/opensource/chat/completions")({
  server: {handlers:{POST:async()=>Response.json({error:"The anonymous hosted model is retired. Choose Local Ollama or configure a provider in Settings."},{status:410})}},
});
