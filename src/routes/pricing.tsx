import { createFileRoute } from "@tanstack/react-router";
import { Pricing } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/pricing")({
 head:()=>({meta:[{title:"Pricing · Kernel Axiom"},{name:"description",content:"Axiom workspace access, optional local text and supported model providers."},{property:"og:title",content:"Pricing · Kernel Axiom"},{property:"og:description",content:"Axiom workspace access, optional local text and supported model providers."},{property:"og:type",content:"website"}]}),
 component:Pricing,
});
