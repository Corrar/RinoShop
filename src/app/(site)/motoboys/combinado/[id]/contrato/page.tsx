import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContractView } from "@/components/motoboy/contract-view";
import { page, PageHead } from "@/components/motoboy/ui";
import { requireDealParty } from "@/lib/courier/gate";
import { courierContract } from "@/lib/courier/queries-courier";

export const metadata: Metadata = { title: "Contrato", robots: { index: false, follow: false } };

/** A cópia do motoboy: o texto inteiro, o código e o botão de imprimir. Só de combinado que chegou a fechar */
export default async function CourierContractPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { side, deal } = await requireDealParty(id, `/motoboys/combinado/${encodeURIComponent(id)}/contrato`);
  if (side !== "COURIER" || !deal.profileId) notFound();
  const contract = await courierContract(id, deal.profileId);
  if (!contract?.closed) notFound();
  return (
    <div className={`${page} max-w-[760px]!`}>
      <PageHead back={{ href: `/motoboys/combinado/${encodeURIComponent(id)}`, label: "Combinado" }} title={`Contrato nº ${contract.number}`} sub={deal.storeName || undefined} />
      <ContractView text={contract.text} code={contract.code} draft={contract.notice} />
    </div>
  );
}
