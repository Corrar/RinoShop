import type { ReactNode } from "react";
import { Back } from "@/components/painel/courier/back";
import { BigHeader } from "@/components/painel/surface";
import { BROKEN } from "@/lib/clients/server";

/** Moldura das telas de avaliação e de plano. Ficha que não abriu: avisa e não mostra o formulário */
export function EntryPage({ client, title, voided = false, children }: { client: { id: string; name: string; broken: boolean }; title: string; voided?: boolean; children?: ReactNode }) {
  return (
    <div className="grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-5">
      <Back href={`/painel/pacientes/${client.id}`} label="Ficha" />
      <BigHeader eyebrow={client.name} title={title} description={client.broken ? BROKEN : voided ? "Anulada. Não entra nas contas nem no relatório." : undefined} />
      {children}
    </div>
  );
}
