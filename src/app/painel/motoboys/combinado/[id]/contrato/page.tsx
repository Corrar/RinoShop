import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { storeContract } from "@/lib/courier/queries-store";
import { ContractView } from "@/components/motoboy/contract-view";
import { Back } from "@/components/painel/courier/back";

export const metadata: Metadata = { title: "Contrato" };

/** Abre também com a rede desligada: a cópia do contrato é da loja */
export default async function ContratoPage(props: { params: Promise<{ id: string }> }) {
  const { store } = await requireMerchant();
  const { id } = await props.params;
  const c = await storeContract(id, store.id);
  if (!c) notFound();
  return (
    <div className="mx-auto grid w-full max-w-[720px] grid-cols-[minmax(0,1fr)] gap-4">
      <Back href={`/painel/motoboys/combinado/${id}`} label="Combinado" />
      <h1 className="sr-only">Contrato</h1>
      <ContractView text={c.text} code={c.closed ? c.code : null} draft={c.notice} />
    </div>
  );
}
