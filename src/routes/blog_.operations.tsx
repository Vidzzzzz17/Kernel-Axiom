import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/blog_/operations")({head:()=>({meta:[{title:"Operations · Kernel Axiom"},{name:"description",content:"Example workflow: turn a set of provided notes into a reviewable project checklist."},{property:"og:title",content:"Operations · Kernel Axiom"},{property:"og:description",content:"Example workflow: turn a set of provided notes into a reviewable project checklist."}]}),component:()=> <DetailPage pageKey="operations" />});
