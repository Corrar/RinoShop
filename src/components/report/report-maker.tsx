"use client";

import { useState, useTransition } from "react";
import { Copy, Link2, Loader2 } from "lucide-react";
import { makeReport, stopReport } from "@/app/painel/pacientes/[id]/relatorio/actions";
import { ActionButton } from "@/components/painel/confirm-button";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { Field, Switch, Textarea } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import type { Sheet } from "@/lib/clients/report-data";
import { NOTE_MAX } from "@/lib/clients/report-text";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { PrintReport } from "./print-report";
import { ReportSheet } from "./report-sheet";

/** O link que está valendo agora */
type LiveLink = { id: string; text: string };

type Props = {
  clientId: string;
  sheet: Sheet;
  /** ponto de partida do recado: ela lê e muda antes de enviar */
  conduct: string;
  plan: Sheet["plan"];
  link: LiveLink | null;
};

/** Fora da ReportMaker também: com link ativo, dá para cancelar mesmo sem poder gerar outro */
export function ActiveLink({ clientId, link, note = "", onStop, className }: { clientId: string; link: LiveLink; note?: string; onStop?: () => void; className?: string }) {
  return (
    <div className={cn("flex w-full items-center justify-between gap-3", className)}>
      <p className="min-w-0 text-[13.5px] leading-snug text-fg-2">
        <b className="block font-semibold text-ink">Link ativo</b>
        {link.text}
        {note}
      </p>
      <ActionButton
        action={async () => {
          const r = await stopReport(clientId, link.id);
          onStop?.();
          return r;
        }}
        confirm="Cancelar o link? O paciente não vai mais conseguir abrir."
        variant="danger"
        className="h-11 shrink-0 px-4"
      >
        Cancelar link
      </ActionButton>
    </div>
  );
}

export function ReportMaker({ clientId, sheet, conduct, plan, link }: Props) {
  const [note, setNote] = useState(conduct);
  // plano feito na mesma consulta já vai junto; desligar é um toque
  const [withPlan, setWithPlan] = useState(plan !== null && plan.day === sheet.history.at(-1)?.day);
  const [made, setMade] = useState<{ url: string; whatsapp: string } | null>(null);
  const [pending, start] = useTransition();
  /** o link leva uma cópia: mudou a folha, o que foi gerado não é mais o que está na tela */
  const change = (run: () => void) => {
    run();
    setMade(null);
  };
  const make = () =>
    start(async () => {
      const r = await runAction(() => makeReport(clientId, { note, withPlan }));
      if (r?.ok) setMade({ url: r.url, whatsapp: r.whatsapp });
    });
  const copy = (url: string) =>
    navigator.clipboard.writeText(url).then(
      () => toast.success("Link copiado."),
      () => toast.error("Não deu para copiar. Use o WhatsApp."),
    );

  return (
    <>
      <section className="grid grid-cols-[minmax(0,1fr)] gap-5 rounded-[22px] bg-card p-4 shadow-float sm:p-6">
        <Field label="Recado para o paciente" hint="Ele vai ler este texto. Tire o que for só seu." htmlFor="recado">
          <Textarea id="recado" value={note} maxLength={NOTE_MAX} disabled={pending} onChange={(e) => change(() => setNote(e.target.value))} className="field-sizing-content max-h-[320px] min-h-28 text-[16px]" />
        </Field>
        {plan && <Switch label="Juntar o plano alimentar" checked={withPlan} disabled={pending} onChange={(e) => change(() => setWithPlan(e.target.checked))} className="min-h-11 items-center" />}

        <div className="grid gap-2.5 sm:flex sm:flex-wrap">
          {made ? (
            <>
              <a href={made.whatsapp} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "lg")}>
                <WhatsAppIcon className="size-[18px]" /> Enviar no WhatsApp
              </a>
              <Button type="button" variant="secondary" size="lg" onClick={() => copy(made.url)}>
                <Copy className="size-[18px]" aria-hidden /> Copiar link
              </Button>
            </>
          ) : (
            <Button type="button" variant="ink" size="lg" disabled={pending} onClick={make}>
              {pending ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : <Link2 className="size-[18px]" aria-hidden />} Gerar link
            </Button>
          )}
          <PrintReport label="Imprimir ou salvar em PDF" variant="secondary" />
        </div>

        {link && <ActiveLink clientId={clientId} link={link} note={made ? "" : " Gerar outro cancela este."} onStop={() => setMade(null)} className="border-t border-line pt-3" />}
      </section>
      <ReportSheet sheet={{ ...sheet, note: note.trim(), plan: withPlan ? plan : null }} />
    </>
  );
}
