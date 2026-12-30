import { createFileRoute } from "@tanstack/react-router";
import { Home } from "@/components/marketing/Marketing";
export const Route = createFileRoute("/")({
 head:()=>({meta:[{title:"The AI workspace that turns your ideas into real work · Kernel Axiom"},{name:"description",content:"Axiom helps you plan, research, and interact with your Windows computer with explicit approval."},{property:"og:title",content:"The AI workspace that turns your ideas into real work · Kernel Axiom"},{property:"og:description",content:"Axiom helps you plan, research, and interact with your Windows computer with explicit approval."},{property:"og:type",content:"website"}]}),
 component:Home,
});
