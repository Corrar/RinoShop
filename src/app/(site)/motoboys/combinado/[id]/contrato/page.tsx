import type { Metadata } from "next";
import { ContractScreen } from "@/components/motoboy/contract-screen";

export const metadata: Metadata = { title: "Contrato", robots: { index: false, follow: false } };

export default async function CourierContractPage({ params }: { params: Promise<{ id: string }> }) {
  return <ContractScreen id={(await params).id} at="site" />;
}
