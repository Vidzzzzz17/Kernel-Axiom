import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/manifesto")({head:()=>({meta:[{title:"About · Kernel Axiom"},{name:"description",content:"Axiom is Substrate's exploration of a more deliberate, inspectable AI workspace."},{property:"og:title",content:"About · Kernel Axiom"},{property:"og:description",content:"Axiom is Substrate's exploration of a more deliberate, inspectable AI workspace."}]}),component:()=> <DetailPage pageKey="manifesto" />});
