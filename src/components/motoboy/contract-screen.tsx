import "server-only";
import { notFound } from "next/navigation";
import { ContractView } from "@/components/motoboy/contract-view";
import { type Place, PLACES } from "@/lib/courier/places";
import { PageHead, pageIn } from "@/components/motoboy/ui";
import { requireDealParty } from "@/lib/courier/gate";
import { courierContract } from "@/lib/courier/queries-courier";

/** A cópia do motoboy: o texto inteiro, o código e o botão de imprimir. Só de combinado que chegou a fechar */
export async function ContractScreen({ id, at }: { id: string; at: Place }) {
  const to = PLACES[at];
  const { side, deal } = await requireDealParty(id, to.contract(id));
  if (side !== "COURIER" || !deal.profileId) notFound();
  const contract = await courierContract(id, deal.profileId);
  if (!contract?.closed) notFound();
  return (
    <div className={`${pageIn(at)} max-w-[760px]!`}>
      <PageHead back={{ href: to.deal(id), label: "Combinado" }} title={`Contrato nº ${contract.number}`} sub={deal.storeName || undefined} />
      <ContractView text={contract.text} code={contract.code} draft={contract.notice} />
    </div>
  );
}
