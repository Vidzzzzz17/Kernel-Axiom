import { createFileRoute } from "@tanstack/react-router";
import { SitePage } from "@/components/marketing/SitePage";
export const Route = createFileRoute("/agents")({ component: () => <SitePage page="agents" /> });
