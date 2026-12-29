"use client";

import Link from "next/link";
import { useId, useState, type Ref } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, Search } from "lucide-react";
import type { GuideTopic } from "@/lib/store-guide/topics";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";
import { groupTopics, searchTopics } from "./guide-topics";
import { quietOnPage } from "./parts";

/** Assuntos em linhas: tocar abre a resposta ali mesmo, sem esperar nada. Um aberto por vez */
export function TopicRows({ topics, children }: { topics: readonly GuideTopic[]; /** última linha, no mesmo cartão */ children?: React.ReactNode }) {
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  return (
    <ul className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] divide-y divide-line overflow-hidden")}>
      {topics.map((t) => {
        const on = open === t.id;
        const panel = `${base}-${t.id}`;
        return (
          <li key={t.id}>
            <button type="button" aria-expanded={on} aria-controls={on ? panel : undefined} onClick={() => setOpen(on ? null : t.id)} className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-hover">
              <span className="min-w-0 flex-1 text-[15.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{t.question}</span>
              <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 motion-safe:transition-transform", on && "rotate-180")} aria-hidden />
            </button>
            {on && (
              <div id={panel} className="grid grid-cols-[minmax(0,1fr)] gap-3.5 px-5 pb-5 motion-safe:animate-fade-up">
                <p className="whitespace-pre-line text-pretty text-[15.5px] leading-relaxed text-fg [overflow-wrap:anywhere]">{t.answer}</p>
                <Link href={t.href} className={cn(quietOnPage, "justify-self-start")}>
                  {t.label} <ArrowRight aria-hidden />
                </Link>
              </div>
            )}
          </li>
        );
      })}
      {children}
    </ul>
  );
}

/** No começo: as dúvidas que mais aparecem neste tipo de loja */
export function CommonTopics({ topics, onAll }: { topics: readonly GuideTopic[]; onAll: () => void }) {
  if (!topics.length) return null;
  return (
    <section aria-labelledby="guia-duvidas" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
      <h2 id="guia-duvidas" className="px-1 text-[14px] font-medium tracking-normal text-fg-2">
        Dúvidas comuns
      </h2>
      <TopicRows topics={topics}>
        <li>
          <button type="button" onClick={onAll} className="flex min-h-[56px] w-full items-center gap-3 px-5 py-3 text-left text-[15.5px] font-medium text-fg-2 transition-colors hover:bg-hover hover:text-ink">
            <span className="flex-1">Ver todas</span>
            <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          </button>
        </li>
      </TopicRows>
    </section>
  );
}

/** A lista inteira, por assunto e com busca */
export function AllTopics({ topics, top, onBack, onAsk }: { topics: readonly GuideTopic[]; top?: Ref<HTMLHeadingElement>; onBack: () => void; /** não achou: leva o que escreveu para a caixa do começo */ onAsk: (text: string) => void }) {
  const [find, setFind] = useState("");
  const typed = find.trim();
  const found = searchTopics(topics, typed);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 motion-safe:animate-fade-up sm:gap-6">
      <header className="grid grid-cols-[minmax(0,1fr)] gap-3">
        <button type="button" onClick={onBack} className="-ml-1 inline-flex min-h-11 items-center gap-1.5 justify-self-start px-1 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" aria-hidden /> Voltar
        </button>
        <h1 ref={top} tabIndex={-1} className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink outline-none sm:text-[38px]">
          Dúvidas comuns
        </h1>
        <label className={cn(SURFACE, "mt-1 flex min-h-[52px] items-center gap-3 rounded-full px-5 ring-ink transition-shadow focus-within:ring-[1.5px]")}>
          <Search className="size-[18px] shrink-0 text-fg-2" aria-hidden />
          <span className="sr-only">Procurar uma dúvida</span>
          <input type="search" value={find} maxLength={80} onChange={(e) => setFind(e.target.value)} enterKeyHint="search" autoComplete="off" placeholder="Procurar" className="h-[52px] min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-fg-3 [&::-webkit-search-cancel-button]:hidden" />
        </label>
      </header>
      {typed ? (
        <section aria-label="Resultado da busca" className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <p role="status" className="px-1 text-[14px] leading-snug text-fg-2">
            {found.length ? `${found.length} ${found.length === 1 ? "resposta" : "respostas"}` : "Não achei nada com essas palavras."}
          </p>
          {found.length > 0 && <TopicRows key={typed} topics={found} />}
          <button type="button" onClick={() => onAsk(typed)} className={cn(quietOnPage, "justify-self-start")}>
            Perguntar ao Assistente
          </button>
        </section>
      ) : (
        groupTopics(topics).map((g) => (
          <section key={g.title} aria-label={g.title} className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
            <h2 className="px-1 text-[14px] font-medium tracking-normal text-fg-2">{g.title}</h2>
            <TopicRows topics={g.topics} />
          </section>
        ))
      )}
    </div>
  );
}
