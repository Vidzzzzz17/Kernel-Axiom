import { createFileRoute } from "@tanstack/react-router";
import { SitePage } from "@/components/marketing/SitePage";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Kernel Axiom — Get more done. Stay in control." },
      { name: "description", content: "A thoughtful AI workspace for research, files, code and your desktop. Plan the work, see what happens, and approve the actions that matter." },
      { property: "og:title", content: "Kernel Axiom — Get more done. Stay in control." },
      { property: "og:description", content: "A thoughtful AI workspace for research, files, code and your desktop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <SitePage page="home" />,
});
