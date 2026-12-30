import { createFileRoute } from "@tanstack/react-router";
import { SitePage } from "@/components/marketing/SitePage";
export const Route = createFileRoute("/memory")({ component: () => <SitePage page="memory" /> });
