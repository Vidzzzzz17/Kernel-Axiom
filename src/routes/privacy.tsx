import { createFileRoute } from "@tanstack/react-router";
import { DetailPage } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/privacy")({head:()=>({meta:[{title:"Security & Privacy · Kernel Axiom"},{name:"description",content:"Know what stays local, what leaves your device, and where the current boundaries are."},{property:"og:title",content:"Security & Privacy · Kernel Axiom"},{property:"og:description",content:"Know what stays local, what leaves your device, and where the current boundaries are."}]}),component:()=> <DetailPage pageKey="privacy" />});
