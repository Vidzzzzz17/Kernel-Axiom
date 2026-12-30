import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/policy/terms")({head:()=>({meta:[{title:"Terms · Kernel Axiom"},{name:"description",content:"This is an informational summary for the experimental build, not final commercial terms of service."},{property:"og:title",content:"Terms · Kernel Axiom"},{property:"og:description",content:"This is an informational summary for the experimental build, not final commercial terms of service."}]}),component:()=> <DetailPage pageKey="terms" />});
