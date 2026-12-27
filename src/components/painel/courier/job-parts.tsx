"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, Loader2 } from "lucide-react";
import { closeJobAction } from "@/app/painel/motoboys/actions";
import type { StoreJobCard } from "@/lib/courier/queries-store";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { useAct } from "./act";
import { CourierSheet } from "./sheet";
import { nb, pillInk, textButton } from "./ui";

/** Vaga na lista: quando, quanto e quantos candidatos esperam a loja */
export function JobRow({ job, left }: { job: StoreJobCard; left: string | null }) {
  const n = job.candidates;
  return (
    <li>
      <Link href={`/painel/motoboys/vaga/${job.id}`} className="flex items-center gap-3 rounded-[24px] bg-card p-4 shadow-float transition-colors hover:bg-hover">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <b className="text-[15.5px] font-semibold leading-snug text-ink">{job.summary.when.charAt(0).toUpperCase() + job.summary.when.slice(1)}</b>
            {job.kind === "URGENT" && <Badge tone="amber">Chamar agora</Badge>}
          </span>
          <span className="mt-0.5 block text-[13.5px] leading-snug text-fg-2">{nb(job.summary.pay)}</span>
          <span className={cn("mt-1.5 block text-[13px]", n ? "font-semibold text-coral-deep" : "text-fg-2")}>
            {n ? `${n} ${n === 1 ? "candidato espera" : "candidatos esperam"} sua resposta` : job.state === "FULL" ? "Vaga preenchida" : job.state === "ENDED" ? "Encerrada" : `Ninguém se candidatou ainda${left ? ` · aberta até ${left}` : ""}`}
          </span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
      </Link>
    </li>
  );
}

export function CloseJob({ jobId, candidates }: { jobId: string; candidates: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, pending } = useAct();
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(textButton, "justify-self-center text-coral-deep!")}>Encerrar vaga</button>
      {open && (
        <CourierSheet
          title="Encerrar a vaga?"
          text={candidates ? "Quem se candidatou recebe um aviso curto de que a vaga acabou." : "Ela sai da lista dos motoboys."}
          onClose={() => setOpen(false)}
          busy={pending}
          footer={
            <button type="button" disabled={pending} onClick={() => run("close", () => closeJobAction(jobId), () => router.replace("/painel/motoboys?aba=vagas"))} className={cn(pillInk, "h-12! w-full")}>
              {pending && <Loader2 className="size-4 animate-spin" />} Encerrar vaga
            </button>
          }
        >
          <span className="sr-only">Contratos já fechados continuam valendo.</span>
        </CourierSheet>
      )}
    </>
  );
}
