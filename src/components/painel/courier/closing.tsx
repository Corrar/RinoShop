"use client";

import { useState } from "react";
import { ChevronRight, FileText, FileWarning, Loader2 } from "lucide-react";
import type { ContractView as Contract, TermsView } from "@/lib/courier/deal-view";
import { sawMissing } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import { ContractView } from "@/components/motoboy/contract-view";
import { readAgain } from "@/components/motoboy/reread";
import type { ActionResult } from "@/components/painel/action-state";
import { FormMessage } from "@/components/ui/misc";
import { useAct } from "./act";
import { DealFacts } from "./deal-facts";
import { CourierSheet } from "./sheet";
import { nb, pillInk } from "./ui";

/**
 * Antes de assinar: o resumo, o contrato inteiro, o que falta e "Li o contrato". A marca de leitura só entra depois
 * de abrir o texto. `sign` recebe há quanto tempo a pessoa leu (o relógio do celular não vai).
 */
export function Closing({ view, contract, missingText, name, cta, busyText, sign, onDone, children }: {
  view: TermsView; contract: Contract; missingText: string; name: string; cta: string; busyText: string;
  sign: (read: { read: true; readAgoMs: number }) => Promise<ActionResult>; onDone?: (r: ActionResult) => void; children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [readAt, setReadAt] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);
  const [state, setState] = useState<ActionResult | null>(null);
  const { run, pending } = useAct();
  const box = "flex cursor-pointer items-start gap-3 rounded-[18px] border-[1.5px] bg-card px-3.5 py-3 text-[14.5px] leading-snug text-ink transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10";
  const tick = "mt-px size-5 shrink-0 accent-[var(--color-ink)]";
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {contract.notice && (
        <p className="flex items-start gap-2 rounded-[18px] bg-amber-soft px-3.5 py-3 text-[13px] font-semibold leading-snug text-amber-deep">
          <FileWarning className="mt-px size-4 shrink-0" aria-hidden /> {contract.notice}
        </p>
      )}
      <section className="rounded-[28px] bg-card p-5 shadow-float">
        <h2 className="mb-3 text-[18px] font-semibold tracking-[-0.01em] text-ink">O que vocês combinam</h2>
        <DealFacts view={view} />
        {view.example && <p className="mt-3 rounded-[16px] bg-sunken/70 px-3.5 py-2.5 text-[13px] leading-snug text-fg">{nb(view.example)}</p>}
      </section>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-14 items-center gap-3 rounded-[24px] bg-card px-4 py-3 text-left shadow-float transition-colors hover:bg-hover">
        <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink"><FileText className="size-[18px]" /></span>
        <span className="min-w-0 flex-1">
          <b className="block text-[15px] font-semibold text-ink">Ler o contrato</b>
          <span className="block text-[13px] leading-snug text-fg-2">O nome completo e os documentos de {name} aparecem depois de fechar.</span>
        </span>
        <ChevronRight className="size-4 shrink-0 text-fg-3" />
      </button>
      <div className="grid gap-2">
        {missingText && (
          <label className={cn(box, seen ? "border-ink" : "border-line-2")}>
            <input type="checkbox" checked={seen} onChange={(e) => setSeen(e.target.checked)} className={tick} />
            <span>{sawMissing(missingText)} Sei que a loja pode responder por isso.</span>
          </label>
        )}
        <label className={cn(box, readAt ? "border-ink" : "border-line-2")}>
          <input type="checkbox" checked={readAt !== null} onChange={(e) => (e.target.checked ? setOpen(true) : setReadAt(null))} className={tick} />
          <span>Li o contrato</span>
        </label>
      </div>
      {children}
      <FormMessage state={state} />
      <button
        type="button"
        disabled={pending || readAt === null || (Boolean(missingText) && !seen)}
        onClick={() => run("sign", async () => {
          const r = await sign({ read: true, readAgoMs: Date.now() - readAt! });
          setState(r.ok ? null : r);
          if (readAgain(r)) setReadAt(null);
          return r;
        }, onDone)}
        className={cn(pillInk, "h-13! w-full text-[15.5px]!")}
      >
        {pending && <Loader2 className="size-4 animate-spin" />} {pending ? busyText : cta}
      </button>
      {open && (
        <CourierSheet
          title="Contrato"
          onClose={() => setOpen(false)}
          wide
          footer={<button type="button" onClick={() => { setReadAt(Date.now()); setOpen(false); }} className={cn(pillInk, "h-12! w-full")}>Li o contrato</button>}
        >
          <ContractView text={contract.text} code={contract.code} draft={contract.notice} bare />
        </CourierSheet>
      )}
    </div>
  );
}
