import { createFileRoute } from "@tanstack/react-router";
import { Download } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/download")({
 head:()=>({meta:[{title:"Download · Kernel Axiom"},{name:"description",content:"Windows x64 candidate release access and verified build details."},{property:"og:title",content:"Download · Kernel Axiom"},{property:"og:description",content:"Windows x64 candidate release access and verified build details."},{property:"og:type",content:"website"}]}),
 component:Download,
});
