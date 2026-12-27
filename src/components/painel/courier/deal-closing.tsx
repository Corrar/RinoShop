"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { declineAction, signDealAction } from "@/app/painel/motoboys/actions";
import type { ContractView, DealView } from "@/lib/courier/deal-view";
import type { ItemKey } from "@/lib/courier/types";
import { useAct } from "./act";
import { Closing } from "./closing";
import { CourierSheet } from "./sheet";
import { pillInk, textButton } from "./ui";
import { cn } from "@/lib/utils";

/** A loja responde a uma proposta: fecha com o candidato, aceita o outro valor, confere de novo ou assina o convite do substituto */
export function DealClosing({ deal, contract, missing, missingText, cta }: { deal: DealView; contract: ContractView; missing: ItemKey[]; missingText: string; cta: string }) {
  const router = useRouter();
  const [no, setNo] = useState(false);
  const { run, pending } = useAct();
  return (
    <>
      <Closing
        // proposta mudou: as marcas são desta versão, e a pessoa lê de novo
        key={`${deal.version}:${missingText}`}
        view={deal}
        contract={contract}
        missingText={missingText}
        name={deal.courierName}
        cta={cta}
        busyText="Fechando…"
        sign={(read) => signDealAction({ dealId: deal.id, version: deal.version, termsHash: deal.termsHash, missingAck: missing, ...read })}
        onDone={() => window.scrollTo({ top: 0 })}
      />
      <button type="button" onClick={() => setNo(true)} className={cn(textButton, "justify-self-center text-coral-deep!")}>Recusar</button>
      {no && (
        <CourierSheet
          title={`Recusar ${deal.courierName}?`}
          text="Ele recebe um aviso curto, sem motivo. A proposta sai da sua lista."
          onClose={() => setNo(false)}
          busy={pending}
          footer={
            <button type="button" disabled={pending} onClick={() => run("no", () => declineAction(deal.id), () => router.replace(deal.jobId && deal.kind !== "INVITE" ? `/painel/motoboys/vaga/${deal.jobId}` : "/painel/motoboys"))} className={cn(pillInk, "h-12! w-full")}>
              {pending && <Loader2 className="size-4 animate-spin" />} Recusar
            </button>
          }
        >
          <span className="sr-only">Isto não se desfaz.</span>
        </CourierSheet>
      )}
    </>
  );
}
