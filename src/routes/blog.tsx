import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/blog")({head:()=>({meta:[{title:"Blog · Kernel Axiom"},{name:"description",content:"Product updates, engineering notes and practical ways to work with Axiom."},{property:"og:title",content:"Blog · Kernel Axiom"},{property:"og:description",content:"Product updates, engineering notes and practical ways to work with Axiom."}]}),component:()=> <DetailPage pageKey="blog" />});
