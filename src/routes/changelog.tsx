import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/changelog")({head:()=>({meta:[{title:"Changelog · Kernel Axiom"},{name:"description",content:"A record of verified development milestones and release candidates."},{property:"og:title",content:"Changelog · Kernel Axiom"},{property:"og:description",content:"A record of verified development milestones and release candidates."}]}),component:()=> <DetailPage pageKey="changelog" />});
