import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/status")({head:()=>({meta:[{title:"Status · Kernel Axiom"},{name:"description",content:"Current documented readiness rather than a live uptime guarantee."},{property:"og:title",content:"Status · Kernel Axiom"},{property:"og:description",content:"Current documented readiness rather than a live uptime guarantee."}]}),component:()=> <DetailPage pageKey="status" />});
