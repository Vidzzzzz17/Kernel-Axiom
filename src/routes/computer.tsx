import { createFileRoute } from "@tanstack/react-router";
import { SitePage } from "@/components/marketing/SitePage";
export const Route = createFileRoute("/computer")({ component: () => <SitePage page="computer" /> });
