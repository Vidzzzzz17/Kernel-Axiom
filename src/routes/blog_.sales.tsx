import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/blog_/sales")({head:()=>({meta:[{title:"Sales · Kernel Axiom"},{name:"description",content:"Example workflow: build a research brief and draft a follow-up for human review."},{property:"og:title",content:"Sales · Kernel Axiom"},{property:"og:description",content:"Example workflow: build a research brief and draft a follow-up for human review."}]}),component:()=> <DetailPage pageKey="sales" />});
