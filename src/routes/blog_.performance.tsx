import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/blog_/performance")({head:()=>({meta:[{title:"Performance · Kernel Axiom"},{name:"description",content:"Engineering notes from exact Windows CI checks, not competitive benchmark claims."},{property:"og:title",content:"Performance · Kernel Axiom"},{property:"og:description",content:"Engineering notes from exact Windows CI checks, not competitive benchmark claims."}]}),component:()=> <DetailPage pageKey="performance" />});
