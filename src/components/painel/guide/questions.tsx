"use client";

import { Input } from "@/components/ui/field";
import { MAX_ANSWER } from "@/lib/store-guide/limits";
import type { GuideAsk } from "@/lib/store-guide/types";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { SURFACE } from "../surface";
import { replyText, type Reply } from "./guide-state";
import { quiet } from "./parts";

const pill = (on: boolean) => cn("inline-flex min-h-11 max-w-full items-center rounded-[22px] border-[1.5px] px-4 py-2 text-left text-[14.5px] font-semibold leading-snug transition-colors [overflow-wrap:anywhere]", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink");

/** O que muda a sugestão. Tocar numa resposta basta; nada aqui é obrigatório */
export function Questions({ asks, replies, onReply, onAsk, onSkip }: { asks: readonly GuideAsk[]; replies: Record<string, Reply>; /** null = tira a resposta */ onReply: (id: string, r: Reply | null) => void; onAsk: () => void; onSkip: () => void }) {
  const some = asks.some((a) => replyText(replies[a.id]));
  return (
    <section aria-labelledby="guia-perguntas" className={cn(SURFACE, "p-5 sm:p-6")}>
      <h2 id="guia-perguntas" className="text-[19px] font-bold leading-tight tracking-[-0.02em] text-ink">
        {asks.length > 1 ? "Responda e eu acerto a sugestão" : "Uma resposta e eu acerto a sugestão"}
      </h2>
      <form
        className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (some) onAsk();
        }}
      >
        {asks.map((a) => {
          const r = replies[a.id];
          const field = `guia-resposta-${a.id}`;
          return (
            <fieldset key={a.id} className="min-w-0">
              <legend className="text-[15.5px] font-medium leading-snug text-ink [overflow-wrap:anywhere]">{a.question}</legend>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {a.options.map((o) => {
                  const on = r?.own === false && r.text === o;
                  return (
                    <button key={o} type="button" aria-pressed={on} onClick={() => onReply(a.id, on ? null : { text: o, own: false })} className={pill(on)}>
                      {o}
                    </button>
                  );
                })}
                <button type="button" aria-pressed={Boolean(r?.own)} aria-expanded={Boolean(r?.own)} onClick={() => onReply(a.id, r?.own ? null : { text: "", own: true })} className={pill(Boolean(r?.own))}>
                  Outra resposta
                </button>
              </div>
              {r?.own && <Input id={field} autoFocus={!r.text} value={r.text} maxLength={MAX_ANSWER} onChange={(e) => onReply(a.id, { text: e.target.value, own: true })} aria-label={`Sua resposta: ${a.question}`} placeholder="Escreva do seu jeito" autoComplete="off" className="mt-2.5 max-w-[520px] text-[16px]" />}
            </fieldset>
          );
        })}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
          <button type="submit" disabled={!some} className={cn(dark, "w-full sm:w-auto")}>
            Refazer com as respostas
          </button>
          <button type="button" onClick={onSkip} className={cn(quiet, "w-full text-fg-2 hover:text-ink sm:w-auto")}>
            Seguir sem responder
          </button>
        </div>
      </form>
    </section>
  );
}
