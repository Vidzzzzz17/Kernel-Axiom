import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/trust")({head:()=>({meta:[{title:"Trust Center · Kernel Axiom"},{name:"description",content:"Read the checks, constraints and outstanding review items for Axiom before using it."},{property:"og:title",content:"Trust Center · Kernel Axiom"},{property:"og:description",content:"Read the checks, constraints and outstanding review items for Axiom before using it."}]}),component:()=> <DetailPage pageKey="trust" />});
