import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/features/agents")({head:()=>({meta:[{title:"Agents · Kernel Axiom"},{name:"description",content:"Plan a task, use available tools and inspect the evidence before calling it done."},{property:"og:title",content:"Agents · Kernel Axiom"},{property:"og:description",content:"Plan a task, use available tools and inspect the evidence before calling it done."}]}),component:()=> <DetailPage pageKey="agents" />});
