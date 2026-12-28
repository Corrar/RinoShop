import type { Metadata } from "next";
import { DealScreen } from "@/components/motoboy/deal-screen";
import { PLACES } from "@/lib/courier/places";
import { requireRider } from "@/lib/courier/app-access";

export const metadata: Metadata = { title: "Combinado" };

export default async function RiderDealPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRider(PLACES.app.deal(id));
  return <DealScreen id={id} at="app" />;
}
