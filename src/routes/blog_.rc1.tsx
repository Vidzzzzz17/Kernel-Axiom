import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/blog_/rc1")({head:()=>({meta:[{title:"0.2.0 RC1 · Kernel Axiom"},{name:"description",content:"December 31, 2026 · Windows release candidate"},{property:"og:title",content:"0.2.0 RC1 · Kernel Axiom"},{property:"og:description",content:"December 31, 2026 · Windows release candidate"}]}),component:()=> <DetailPage pageKey="rc1" />});
