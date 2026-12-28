import type { Metadata } from "next";
import { DealScreen } from "@/components/motoboy/deal-screen";

export const metadata: Metadata = { title: "Combinado", robots: { index: false, follow: false } };

export default async function CourierDealPage({ params }: { params: Promise<{ id: string }> }) {
  return <DealScreen id={(await params).id} at="site" />;
}
