import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/community")({head:()=>({meta:[{title:"Community · Kernel Axiom"},{name:"description",content:"Explore the source and share reproducible bug reports or constructive feature ideas."},{property:"og:title",content:"Community · Kernel Axiom"},{property:"og:description",content:"Explore the source and share reproducible bug reports or constructive feature ideas."}]}),component:()=> <DetailPage pageKey="community" />});
