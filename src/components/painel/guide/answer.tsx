"use client";

import Link from "next/link";
import type { Ref } from "react";
import { ArrowLeft, ArrowRight, LifeBuoy } from "lucide-react";
import { MAX_ANSWER, MAX_STORY } from "@/lib/store-guide/limits";
import { topicById } from "@/lib/store-guide/topics";
import { cn } from "@/lib/utils";
import { dark, line } from "../addons/window";
import { SURFACE } from "../surface";
import { AskBox } from "./ask-box";
import type { Answered } from "./guide-state";
import { ProblemNote, quietOnPage, type Problem } from "./parts";
import { onScreen, topicOnScreen, type Area } from "./guide-topics";
import { TopicRows } from "./topics";

const titleSize = (text: string) => (text.length > 90 ? "text-[20px] leading-[1.25] sm:text-[25px]" : "text-[26px] leading-[1.12] sm:text-[34px]");

/** A resposta a uma dúvida: o que a pessoa perguntou, a resposta, o botão da tela certa e o que mais pode servir */
export function AnswerView({ answered: { question, reply, from }, more, changes, plan, support, area = "Produtos", note, waiting, problem, top, doors, onMore, onSend, onBack, onPlan, onCancel, onRetry }: { answered: Answered; /** o campo do pé */ more: string; /** o que ela escrever mexe na sugestão que já existe */ changes: boolean; /** há uma sugestão guardada */ plan: boolean; /** por onde falar com o suporte */ support: string; /** o nome da área de itens no menu desta loja */ area?: Area; /** um cuidado, embaixo do campo */ note?: string; waiting: boolean; problem: Problem | null; top?: Ref<HTMLHeadingElement>; /** a revisão já sabe qual é o item deste assunto: o botão vai direto nele */ doors?: Record<string, { label: string; href: string } | undefined>; onMore: (v: string) => void; onSend: () => void; onBack: () => void; onPlan: () => void; onCancel: () => void; onRetry: () => void }) {
  const known = reply.topics.map(topicById).filter((t) => t !== undefined).map((t) => topicOnScreen(t, area));
  const [main, ...others] = known;
  const door = main && (doors?.[main.id] ?? main);
  const said = onScreen(reply.answer.trim(), area);
  const title = said ? question : known.length ? "Qual destes é o seu caso?" : "Essa eu ainda não sei responder";
  const back = from === "plan" && plan;
  // sem resposta e sem assunto, o suporte é o único caminho
  const help = (reply.support || !known.length) && (
    <a href={support} target="_blank" rel="noopener noreferrer" className={cn(!said && !known.length ? dark : line, "w-full sm:w-auto sm:justify-self-start")}>
      <LifeBuoy aria-hidden /> Falar com o suporte
    </a>
  );
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 motion-safe:animate-fade-up sm:gap-6">
      <header className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3">
          <button type="button" onClick={onBack} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-[14px] font-medium text-fg-2 hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden /> {back ? "Voltar para a sugestão" : "Voltar"}
          </button>
          {plan && !back && (
            <button type="button" onClick={onPlan} className={quietOnPage}>
              Voltar para a sugestão
            </button>
          )}
        </div>
        <div className="max-w-[680px]">
          <p className={cn("text-[13.5px] font-medium text-fg-2 [overflow-wrap:anywhere]", !said && "line-clamp-3 text-[15px] leading-snug")}>{said ? "Você perguntou" : question}</p>
          <h1 ref={top} tabIndex={-1} className={cn("mt-1 line-clamp-5 font-bold tracking-[-0.03em] text-ink outline-none [overflow-wrap:anywhere]", titleSize(title))}>
            {title}
          </h1>
        </div>
      </header>

      {said ? (
        <section aria-label="Resposta" className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-5 p-5 sm:p-6")}>
          <p className="max-w-[620px] whitespace-pre-line text-pretty text-[18px] leading-[1.5] tracking-[-0.005em] text-ink [overflow-wrap:anywhere]">{said}</p>
          {(door || help) && (
            <div className="grid gap-2.5 sm:flex sm:flex-wrap">
              {door && (
                <Link href={door.href} className={cn(dark, "w-full sm:w-auto")}>
                  {door.label} <ArrowRight aria-hidden />
                </Link>
              )}
              {help}
            </div>
          )}
        </section>
      ) : (
        <>
          {known.length > 0 ? <TopicRows topics={known} /> : <p className="max-w-[560px] text-pretty text-[16px] leading-relaxed text-fg">Tente com outras palavras, ou fale com o suporte.</p>}
          {help}
        </>
      )}

      {said && others.length > 0 && (
        <section aria-labelledby="guia-tambem" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
          <h2 id="guia-tambem" className="px-1 text-[14px] font-medium tracking-normal text-fg-2">
            Também pode ajudar
          </h2>
          <TopicRows topics={others} />
        </section>
      )}

      {problem && <ProblemNote problem={problem} onRetry={onRetry} />}
      <AskBox
        id="guia-mais"
        label={said ? "Quer perguntar outra coisa?" : "Não é nenhum destes?"}
        value={more}
        max={changes ? MAX_ANSWER : MAX_STORY}
        placeholder={changes ? "Pergunte ou peça uma mudança" : "Pergunte ou conte o que vende"}
        button="Enviar"
        note={note}
        waiting={waiting}
        onChange={onMore}
        onSend={onSend}
        onCancel={onCancel}
      />
    </div>
  );
}
