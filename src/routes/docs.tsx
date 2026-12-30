import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/docs")({head:()=>({meta:[{title:"Docs · Kernel Axiom"},{name:"description",content:"Everything you need to understand the current Windows candidate and the existing web workspace."},{property:"og:title",content:"Docs · Kernel Axiom"},{property:"og:description",content:"Everything you need to understand the current Windows candidate and the existing web workspace."}]}),component:()=> <DetailPage pageKey="docs" />});
