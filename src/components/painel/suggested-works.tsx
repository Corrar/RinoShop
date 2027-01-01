import type { ReactNode } from "react";
import Link from "next/link";
import { Check, ChevronRight, FileText, Images, MessageCircle } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StartHead } from "@/components/painel/suggested-ready";
import { ButtonLink } from "@/components/ui/button";
import type { ServiceKind } from "@/lib/service-kinds";
import { cn } from "@/lib/utils";

/** quantos trabalhos bastam para passar ao próximo passo */
export const WORKS_GOAL = 3;

/** Em Trabalhos realizados, com a loja ainda sem itens: o que falta para ela começar a receber pedidos */
export function WorksNext({ works, nextHref }: { works: number; nextHref: string }) {
  const left = Math.max(0, WORKS_GOAL - works);
  return (
    <section className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float sm:p-5">
      <div>
        <h2 className="text-[16px] font-semibold text-ink">{left ? `${left === 1 ? "Falta" : "Faltam"} ${left} ${left === 1 ? "trabalho" : "trabalhos"}` : "Agora diga o que você faz"}</h2>
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">
          {left ? `Com ${WORKS_GOAL}, quem abre a sua página já entende o que você faz. Depois é só dizer os seus serviços.` : "Seus trabalhos já estão na página. Coloque os serviços para o cliente pedir orçamento."}
        </p>
      </div>
      <ButtonLink href={left ? "/painel/trabalhos/novo" : nextHref} variant="primary" size="lg" className="w-full sm:w-auto sm:justify-self-start">
        {left ? "Adicionar outro trabalho" : "Dizer o que eu faço"}
      </ButtonLink>
    </section>
  );
}

type Start = { sub: string; does: string; sample: { emoji: string[]; name: string; text: string } };
const PARTY: Start = {
  sub: "Para projetos, festas e personalizados, a loja começa pelo que você já fez.",
  does: "Convites, lembrancinhas, decoração…",
  sample: { emoji: ["🎉", "🎁"], name: "Festa de 1 ano", text: "Painel, topo de bolo e 40 lembrancinhas" },
};
const START: Partial<Record<ServiceKind, Start>> = {
  project: { ...PARTY, does: "Projeto de casa, reforma, regularização…", sample: { emoji: ["🏠", "📋"], name: "Casa térrea com varanda", text: "180 m² · projeto completo" } },
  photo: {
    sub: "Coloque as suas melhores fotos: é por elas que o cliente escolhe você.",
    does: "Ensaios, casamentos, aniversários…",
    sample: { emoji: ["📷", "🌳"], name: "Ensaio ao ar livre", text: "20 fotos · fim de tarde" },
  },
};

/** Começo de quem vende pelo trabalho pronto: fotos (em Trabalhos realizados), serviços e orçamento */
export function SuggestedWorks({ works, kind, nextHref, page, aside }: { works: number; /** ramo da loja */ kind: ServiceKind | null; /** onde dizer o que faz */ nextHref: string; page?: boolean; /** outro caminho, logo embaixo do título */ aside?: ReactNode }) {
  const shown = works >= WORKS_GOAL;
  const { sub, does, sample } = (kind && START[kind]) || PARTY;
  const steps = [
    {
      icon: <Images />,
      title: `Mostre ${WORKS_GOAL} trabalhos`,
      text: shown ? `${works} trabalhos na sua página.` : works ? `${works} de ${WORKS_GOAL} na sua página.` : "Foto e uma frase. É o que mais convence.",
      href: shown ? "/painel/trabalhos" : "/painel/trabalhos/novo",
      done: shown,
    },
    {
      icon: <FileText />,
      title: "Diga o que você faz",
      text: does,
      href: nextHref,
      done: false,
    },
    { icon: <MessageCircle />, title: "Receba pedidos de orçamento", text: "O cliente conta o que precisa e você responde.", href: "/painel/pedidos/orcamentos", done: false },
  ];
  const now = shown ? 1 : 0;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <StartHead page={page} title="Seu trabalho vende por foto" sub={sub} />
      {aside}
      <ol className="grid grid-cols-[minmax(0,1fr)] divide-y divide-line rounded-[24px] bg-card px-4 py-1 shadow-float">
        {steps.map((s, i) => (
          <li key={s.title}>
            <Link href={s.href} aria-current={i === now ? "step" : undefined} className="flex items-center gap-3 py-3.5">
              <span className={cn("grid size-10 shrink-0 place-items-center rounded-full [&_svg]:size-5", i === now ? "bg-ink text-on-ink" : "bg-sunken text-ink")}>
                {s.done ? <Check aria-label="Feito" /> : s.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-semibold text-ink">
                  {i + 1}. {s.title}
                </span>
                <span className="block text-[12.5px] leading-snug text-fg-2">{s.text}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-fg-3" />
            </Link>
          </li>
        ))}
      </ol>
      <section className="grid gap-2.5 rounded-[24px] bg-sunken p-3.5">
        <p className="px-0.5 text-[12.5px] font-semibold text-fg-2">Assim o cliente vê</p>
        <div className="overflow-hidden rounded-[18px] bg-card">
          <div className="grid grid-cols-[1.6fr_1fr] gap-0.5">
            {sample.emoji.map((e) => (
              <span key={e} className="grid h-[132px] place-items-center bg-raised/60 text-[52px]">
                <Emoji char={e} />
              </span>
            ))}
          </div>
          <div className="p-3.5">
            <p className="text-[14.5px] font-semibold text-ink">{sample.name}</p>
            <p className="text-[12.5px] text-fg-2">{sample.text}</p>
            <span className="mt-3 flex h-10 items-center justify-center rounded-full bg-ink text-[13.5px] font-semibold text-on-ink">Pedir orçamento parecido</span>
          </div>
        </div>
      </section>
      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 rounded-[28px] bg-card p-2.5 shadow-pop lg:bottom-4">
        <ButtonLink href={shown ? nextHref : "/painel/trabalhos/novo"} variant="primary" size="lg" className="w-full">
          {shown ? "Dizer o que eu faço" : works ? "Adicionar outro trabalho" : "Adicionar o primeiro trabalho"}
        </ButtonLink>
      </div>
    </div>
  );
}
