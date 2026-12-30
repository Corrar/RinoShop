"use client";

import { useRef, type ReactNode, type Ref } from "react";
import { ArrowRight, Mic } from "lucide-react";
import { MAX_STORY } from "@/lib/store-guide/limits";
import type { CraftScreen } from "@/lib/store-guide/trade";
import { cn } from "@/lib/utils";
import { dark } from "../addons/window";
import { SURFACE } from "../surface";
import type { StoryExample } from "./guide-examples";
import { Grow, ProblemNote, Thinking, quietOnPage, type Problem } from "./parts";

/** a partir de quantas letras restantes a tela avisa */
const NEAR = 150;

/** Começo: uma caixa só para contar o que vende, perguntar ou pedir ajuda, com as palavras da pessoa */
export function TellView({ story, examples, orders = [], cards, after, craft = null, note, onTap, seen, kept = false, waiting, problem, top, review, topics, onStory, onSend, onSee, onCancel, onRetry }: { story: string; /** histórias e dúvidas do ramo */ examples: readonly StoryExample[]; /** pedidos que o Assistente cumpre na hora, com os itens desta loja */ orders?: readonly StoryExample[]; /** o que ele acabou de fazer: fica montado também na espera, para não perder o Desfazer */ cards?: ReactNode; /** o que já deixou pronto, depois da caixa e da resposta; também fica montado */ after?: ReactNode; /** o que é da profissão: exemplo no campo e pedidos de um toque, no lugar dos exemplos do ramo */ craft?: CraftScreen | null; /** um cuidado, embaixo do campo */ note?: string; onTap?: (story: string) => void; /** já há uma sugestão para este mesmo texto */ seen: boolean; /** há uma sugestão guardada, de outro texto */ kept?: boolean; waiting: boolean; problem: Problem | null; top?: Ref<HTMLHeadingElement>; /** a revisão da loja */ review?: ReactNode; /** as dúvidas comuns */ topics?: ReactNode; onStory: (v: string) => void; onSend: () => void; onSee: () => void; onCancel: () => void; onRetry: () => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const left = MAX_STORY - story.length;
  const typed = story.trim();
  // quem já escreveu o seu não corre o risco de trocar por um exemplo
  const written = craft ? orders : [...orders, ...examples];
  const open = !typed || [...written, ...(craft?.taps ?? [])].some((e) => e.text === story);

  // esperando, fica montado fora da vista: o Desfazer continua aqui na volta
  const shelf = (what: ReactNode) => (
    <div hidden={waiting} className={cn(!waiting && "grid grid-cols-[minmax(0,1fr)] gap-3 empty:hidden")}>
      {what}
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
      <header className="max-w-[560px]">
        <p className="text-[13.5px] font-medium text-fg-2">Assistente</p>
        <h1 ref={top} tabIndex={-1} className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink outline-none sm:text-[38px]">
          Como posso ajudar?
        </h1>
        {/* com a resposta na tela, a abertura encolhe: ela cabe logo abaixo da caixa */}
        <p className={cn("mt-2 text-pretty text-[15.5px] leading-snug text-fg-2", cards && !waiting && "hidden")}>Peça e eu faço na hora. Ou {craft ? "conte como você atende" : "conte o que você vende"} e tire suas dúvidas.</p>
      </header>

      {waiting ? (
        <section aria-label="Preparando a resposta" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-5 p-5 motion-safe:animate-fade-up sm:p-6")}>
          <Thinking className="text-[19px] tracking-[-0.015em]" />
          <p className="line-clamp-5 border-l-[3px] border-line-2 pl-3.5 text-[15.5px] leading-relaxed text-fg-2 [overflow-wrap:anywhere]">{typed}</p>
          <button type="button" onClick={onCancel} className={cn(quietOnPage, "justify-self-start")}>
            Cancelar
          </button>
        </section>
      ) : (
        <>
          {problem && <ProblemNote problem={problem} onRetry={onRetry} />}
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!typed) return field.current?.focus();
              if (seen) onSee();
              else onSend();
            }}
            className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] ring-ink transition-shadow focus-within:ring-[1.5px]")}
          >
            <Grow
              ref={field}
              id="guia-historia"
              value={story}
              onChange={(e) => onStory(e.target.value)}
              maxLength={MAX_STORY}
              aria-label={craft ? "Peça uma mudança, conte como você atende ou faça uma pergunta" : "Peça uma mudança, conte o que você vende ou faça uma pergunta"}
              aria-describedby={note ? "guia-aviso guia-falar" : "guia-falar"}
              placeholder={`Ex.: ${orders[0]?.text ?? craft?.story ?? examples[0].text}`}
              className={cn("px-5 pb-1 text-[16px] leading-relaxed text-ink placeholder:text-fg-3 sm:px-6", cards ? "min-h-[56px] pt-4" : "min-h-[112px] pt-5")}
            />
            {note && (
              <p id="guia-aviso" className="px-5 text-[13.5px] leading-snug text-fg-2 sm:px-6">
                {note}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3 p-3 pt-2 sm:pl-6">
              <p id="guia-falar" className={cn("min-w-[220px] flex-1 items-center gap-1.5 px-2 text-[13.5px] leading-snug text-fg-2 sm:px-0", cards && left > NEAR ? "hidden sm:flex" : "flex")}>
                {left <= NEAR ? (
                  <span role="status">{left === 1 ? "Resta 1 letra" : `Restam ${left} letras`}</span>
                ) : (
                  // no computador não há teclado na tela
                  <span className="flex items-center gap-1.5 pointer-fine:invisible">
                    <Mic className="size-4 shrink-0" aria-hidden /> Prefere falar? Use o microfone do teclado.
                  </span>
                )}
              </p>
              <button type="submit" data-guide-send disabled={!typed} className={cn(dark, "w-full sm:w-auto")}>
                {seen ? "Ver a sugestão" : "Enviar"} <ArrowRight aria-hidden />
              </button>
            </div>
          </form>
        </>
      )}

      {cards && shelf(cards)}

      {!waiting && (
        <>
          {kept && !seen && (
            <button type="button" onClick={onSee} className={cn(quietOnPage, "justify-self-start")}>
              Voltar para a sugestão
            </button>
          )}

          {open && !cards && (
            <section aria-labelledby="guia-exemplos" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
              <h2 id="guia-exemplos" className="px-1 text-[14px] font-medium tracking-normal text-fg-2">
                {craft && !orders.length ? "Ou resolva com um toque" : "Ou comece por um destes"}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {written.map((e) => {
                  const on = e.text === story;
                  return (
                    <li key={e.label}>
                      <button
                        type="button"
                        aria-pressed={on}
                        onClick={() => onStory(e.text)}
                        className={cn("inline-flex min-h-11 items-center rounded-full px-4 text-[14.5px] font-semibold transition-colors", on ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float hover:bg-sunken")}
                      >
                        {e.label}
                      </button>
                    </li>
                  );
                })}
                {craft?.taps.map((t) => (
                  <li key={t.label}>
                    <button type="button" onClick={() => onTap?.(t.text)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-card px-4 text-left text-[14.5px] font-semibold text-ink shadow-float transition-colors hover:bg-sunken">
                      {t.label} <ArrowRight className="size-4 shrink-0 text-fg-2" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {after && shelf(after)}
      {!waiting && review}
      {!waiting && topics}
    </div>
  );
}
