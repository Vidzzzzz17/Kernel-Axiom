import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/careers")({head:()=>({meta:[{title:"Careers · Kernel Axiom"},{name:"description",content:"There are no announced open roles for Kernel Axiom at this time."},{property:"og:title",content:"Careers · Kernel Axiom"},{property:"og:description",content:"There are no announced open roles for Kernel Axiom at this time."}]}),component:()=> <DetailPage pageKey="careers" />});
