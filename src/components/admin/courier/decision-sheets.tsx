"use client";

import { useState } from "react";
import type { CourierFileKind } from "@prisma/client";
import { Loader2 } from "lucide-react";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { REJECT_REASONS } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";
import { FILE_LABEL } from "./texts";

type Common = { open: boolean; busy: boolean; error: string; onClose: () => void };
const body = "grid min-h-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-4 sm:px-5";

const QUICK = ["Ficou tremida.", "Tem reflexo.", "Está cortada.", "É print. Mande o PDF do app oficial.", "Falta o código no papel.", "O código do papel está errado."];

/** Pedir correção: quais arquivos vieram ruins (só eles são apagados) e o que ele lê */
export function FixSheet({ files, onSend, ...p }: Common & { files: CourierFileKind[]; onSend: (reason: string, bad: CourierFileKind[]) => void }) {
  const [bad, setBad] = useState<CourierFileKind[]>([]);
  const [text, setText] = useState("");
  const add = (q: string) => setText((t) => (t.includes(q) ? t : `${t.trim()}${t.trim() ? " " : ""}${q}`));
  return (
    <Sheet open={p.open} onClose={p.onClose} busy={p.busy} labelledBy="pedir-correcao">
      <SheetHeader title="Pedir correção" titleId="pedir-correcao" onClose={p.onClose} busy={p.busy} />
      <div className={body}>
        <fieldset className="min-w-0">
          <legend className="mb-2 text-[13px] font-semibold text-ink">Qual arquivo precisa vir de novo?</legend>
          <div className="flex flex-wrap gap-2">
            {files.map((k) => {
              const on = bad.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} onClick={() => setBad((b) => (on ? b.filter((x) => x !== k) : [...b, k]))} className={cn("press h-11 rounded-full border px-4 text-[13px] font-semibold", on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-ink")}>
                  {FILE_LABEL[k]}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[12.5px] text-fg-2">Só o que você marcar é apagado. Quando ele manda o arquivo novo, seu recado some.</p>
        </fieldset>
        <Field label="O que ele vai ler">
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={300} placeholder="Não deu para ler a validade da CNH. Mande outra, sem reflexo." />
        </Field>
        <div className="-mt-1 flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" onClick={() => add(q)} className="press min-h-9 rounded-full bg-sunken px-3 py-1.5 text-left text-[12.5px] font-medium text-ink">
              {q}
            </button>
          ))}
        </div>
        {p.error && <FormMessage state={{ ok: false, message: p.error }} />}
        <Button size="lg" className="w-full" disabled={p.busy || text.trim().length < 5} onClick={() => onSend(text.trim(), bad)}>
          {p.busy && <Loader2 className="size-4 animate-spin" aria-hidden />} Enviar pedido
        </Button>
      </div>
    </Sheet>
  );
}

/** Recusar: motivo da lista fechada. Nada além dela */
export function RejectSheet({ member, onSend, ...p }: Common & { member: boolean; onSend: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Sheet open={p.open} onClose={p.onClose} busy={p.busy} labelledBy="recusar">
      <SheetHeader title={member ? "Não aceitar a mudança" : "Recusar cadastro"} titleId="recusar" onClose={p.onClose} busy={p.busy} />
      <div className={body}>
        <fieldset className="min-w-0">
          <legend className="mb-1 text-[13px] text-fg-2">{member ? "Ele continua na rede, com os dados de antes." : "Ele lê o motivo e pode pedir nova análise em até 15 dias."}</legend>
          <div className="divide-y divide-line">
            {Object.entries(REJECT_REASONS).map(([key, label]) => (
              <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 text-[14.5px] text-ink">
                <input type="radio" name="motivo" value={key} checked={reason === key} onChange={() => setReason(key)} className="size-5 shrink-0 accent-[var(--color-coral)]" />
                {label === "idade" ? "Idade abaixo do mínimo" : label[0].toUpperCase() + label.slice(1)}
              </label>
            ))}
          </div>
        </fieldset>
        {!member && reason === "FAKE" && <p className="rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] text-amber-deep">Este CPF fica 2 anos sem poder entrar.</p>}
        {p.error && <FormMessage state={{ ok: false, message: p.error }} />}
        <Button size="lg" variant="danger" className="w-full" disabled={p.busy || !reason} onClick={() => onSend(reason)}>
          {p.busy && <Loader2 className="size-4 animate-spin" aria-hidden />} {member ? "Não aceitar" : "Recusar"}
        </Button>
      </div>
    </Sheet>
  );
}
