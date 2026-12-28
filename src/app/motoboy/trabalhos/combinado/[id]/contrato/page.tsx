import type { Metadata } from "next";
import { ContractScreen } from "@/components/motoboy/contract-screen";
import { PLACES } from "@/lib/courier/places";
import { requireRider } from "@/lib/courier/app-access";

export const metadata: Metadata = { title: "Contrato" };

export default async function RiderContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireRider(PLACES.app.contract(id));
  return <ContractScreen id={id} at="app" />;
}
