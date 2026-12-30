import { ClientOnly, createFileRoute } from "@tanstack/react-router";
import { KernelApp } from "@/components/kernel/KernelApp";
import { Backdrop } from "@/components/kernel/Backdrop";
export const Route = createFileRoute("/app")({ component: AppRoute });
function AppRoute() { return <ClientOnly fallback={<Backdrop />}><KernelApp /></ClientOnly>; }
