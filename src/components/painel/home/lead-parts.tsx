import Link from "next/link";
import { ArrowRight, ChevronDown, ChevronRight, Clock } from "lucide-react";
import type { ReactNode } from "react";
import type { LeadStep } from "@/lib/home/quotes-lead";
import { cn, initials } from "@/lib/utils";

/* Peças dos blocos de orçamento e de aulas do Início, no mesmo desenho de "pedidos esperando você" */

export const LEAD_CARD = "glass glass-flat overflow-hidden rounded-[28px] pb-1.5";

/** Uma parte do cartão. A primeira abre com o título grande; as outras, com um menor. `more`: outra tela. `rest`: o que não coube, aberto ali mesmo */
export function LeadPart({ id, title, more, rest, children }: { id: string; title: string; more?: { href: string; label: string } | null; rest?: { label: string; rows: ReactNode } | null; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="group/part pt-5 [&:not(:first-child)]:border-t [&:not(:first-child)]:border-line-2 [&:not(:first-child)]:pt-4">
      <h2 id={id} className="px-5 text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink group-[:not(:first-child)]/part:text-[16px] group-[:not(:first-child)]/part:tracking-[-0.015em]">
        {title}
      </h2>
      <ul className="mt-1">{children}</ul>
      {more && (
        <Link href={more.href} className="flex h-12 items-center justify-center gap-1 text-[14px] font-semibold text-ink">
          {more.label} <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
      {rest && (
        <details className="group/rest">
          <summary className="flex h-12 cursor-pointer list-none items-center justify-center gap-1 text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {rest.label} <ChevronDown className="size-4 transition-transform group-open/rest:rotate-180 motion-reduce:transition-none" aria-hidden />
          </summary>
          <ul>{rest.rows}</ul>
        </details>
      )}
    </section>
  );
}

const TILE = "grid size-[52px] shrink-0 place-content-center justify-items-center rounded-[14px] bg-ink/[.07] text-ink";
export const NameTile = ({ name }: { name: string }) => (
  <span className={cn(TILE, "text-[20px] font-bold")} aria-hidden>
    {initials(name)[0]}
  </span>
);
export const TimeTile = ({ time }: { time: string }) => <span className={cn(TILE, "text-[15px] font-bold tracking-[-0.02em] tabular-nums")}>{time}</span>;
const WEEK = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** "qua 30": a data por extenso vai no texto da linha */
export const DayTile = ({ day }: { day: string }) => (
  <span className={TILE} aria-hidden>
    <span className="text-[12px] font-medium leading-none text-fg-2">{WEEK[new Date(`${day}T12:00:00Z`).getUTCDay()]}</span>
    <b className="mt-1 text-[19px] font-bold leading-none tracking-[-0.03em] tabular-nums">{Number(day.slice(8))}</b>
  </span>
);

export const LEAD_LINK = "group flex min-w-0 flex-1 items-center gap-3.5 pl-4 transition-colors hover:bg-hover active:bg-hover sm:pl-5";
/** `answer`: espera resposta, com o botão vermelho. `side`: outro toque, fora do link da linha */
export function LeadRow({ href, tile, name, note, wait, answer, side }: { href: string; tile: ReactNode; name: string; note?: string; /** "há 2 h" */ wait?: string; answer?: string; side?: ReactNode }) {
  return (
    <li className="group/item flex items-center">
      <Link href={href} className={LEAD_LINK}>
        <LeadBody tile={tile} name={name} note={note} wait={wait} tight={Boolean(side)}>
          {answer ? (
            <span className="shrink-0 rounded-full bg-[#c8371f] px-3 py-1.5 text-[12.5px] font-semibold leading-none text-white">{answer}</span>
          ) : (
            !side && <LeadGo />
          )}
        </LeadBody>
      </Link>
      {side}
    </li>
  );
}

export const LeadGo = () => <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />;

/** O miolo da linha: quadrinho, nome e uma frase */
export function LeadBody({ tile, name, note, wait, tight, children }: { tile: ReactNode; name: string; note?: string; wait?: string; tight?: boolean; children?: ReactNode }) {
  return (
    <>
      {tile}
      <span className={cn("flex min-h-[72px] min-w-0 flex-1 items-center gap-3 border-line-2 py-2.5 group-[:not(:last-child)]/item:border-b", tight ? "pr-3" : "pr-4 sm:pr-5")}>
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
          <b className="text-[15.5px] [overflow-wrap:anywhere] font-semibold leading-tight tracking-[-0.01em] text-ink">{name}</b>
          {/* com o tempo de espera embaixo, uma linha; sem ele, alunos, vagas e serviço cabem em duas */}
          {note && <span className={cn("text-[13px] leading-snug text-fg-2", wait ? "truncate" : "line-clamp-2")}>{note}</span>}
          {wait && (
            <span className="text-[13px] font-semibold leading-snug text-ink">
              <Clock className="mr-1 inline size-3.5 -translate-y-px text-coral" strokeWidth={2.4} aria-hidden />
              {wait}
            </span>
          )}
        </span>
        {children}
      </span>
    </>
  );
}

/** Dia vazio: um passo só, o cartão inteiro é o toque */
export function LeadStepCard({ title, hint, href }: LeadStep) {
  return (
    <Link href={href} className="glass glass-flat group flex items-center gap-4 rounded-[28px] p-5">
      <span className="grid min-w-0 flex-1 gap-1">
        <b className="text-balance text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">{title}</b>
        <span className="text-[13.5px] leading-snug text-fg-2">{hint}</span>
      </span>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none">
        <ArrowRight className="size-[18px]" strokeWidth={2.2} aria-hidden />
      </span>
    </Link>
  );
}
