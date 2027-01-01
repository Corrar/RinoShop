import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import type { PreorderGroup, PreorderLeadData, PreorderRow } from "@/lib/home/preorder-lead";
import type { HomeCtx } from "@/lib/home/types";
import { orderPanelUrl } from "@/lib/order-details";
import { cn, initials } from "@/lib/utils";
import { ActRow } from "./act-row";
import { SeeMore } from "./day-agenda";

const MARK: Record<PreorderRow["state"], { text: string; tone: string } | null> = {
  late: { text: "Atrasada", tone: "text-coral-deep" },
  todo: null,
  later: null,
  ready: { text: "Pronta", tone: "text-mint-deep" },
};

/** Entregas de hoje, de amanhã e da semana: o que falta fazer salta aos olhos, e o toque abre o pedido */
export function PreorderLead({ data: { groups, todo } }: { data: PreorderLeadData; ctx: HomeCtx }) {
  return (
    <section id="encomendas" className="glass glass-flat scroll-mt-24 overflow-hidden rounded-[28px] pb-1.5 pt-3" aria-labelledby="encomendas-titulo">
      <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-3">
        <h2 id="encomendas-titulo" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
          Encomendas
        </h2>
        <Link href="/painel/pedidos?aba=ACCEPTED" className="flex h-11 shrink-0 items-center gap-0.5 px-2 text-[14px] font-semibold text-ink">
          Ver todas <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      {todo && (
        <div className="mx-4 mb-1 mt-1 rounded-[20px] bg-ink/[.06] px-4 py-3 sm:mx-5">
          <h3 className="text-[13px] font-medium leading-none text-fg-2">{todo.title}</h3>
          <ul className="mt-2 grid gap-1">
            {todo.lines.map((l) => (
              <li key={l.text} className="flex gap-2 text-[14.5px] leading-snug text-ink">
                <b className="min-w-[30px] shrink-0 font-bold tabular-nums">{l.qty}×</b>
                <span className="line-clamp-2 min-w-0">{l.text}</span>
              </li>
            ))}
          </ul>
          {todo.more > 0 && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">e mais {todo.more === 1 ? "1 item" : `${todo.more} itens`}</p>}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.id} id={`dia-${g.id}`} className="scroll-mt-24" aria-label={g.title}>
          {g.first > 0 && (
            <>
              <h3 className="flex items-baseline gap-2 px-5 pb-0.5 pt-3 text-[14px] font-semibold leading-tight text-ink">
                {g.title}
                <span className="font-medium tabular-nums text-fg-2">{g.total}</span>
              </h3>
              <ul>
                {g.rows.slice(0, g.first).map((r) => (
                  <Row key={r.id} row={r} />
                ))}
              </ul>
            </>
          )}
          <More group={g} />
        </section>
      ))}
    </section>
  );
}

/** O que não coube à vista abre aqui mesmo, sem sair do Início. Dia inteiro fechado: o próprio nome do dia é o toque */
function More({ group: { first, rows, total, title } }: { group: PreorderGroup }) {
  const rest = rows.slice(first);
  // depois dos sete dias, o resto fica em "Ver todas"
  if (!rest.length) return null;
  const list = (
    <>
      <ul>
        {rest.map((r) => (
          <Row key={r.id} row={r} />
        ))}
      </ul>
      {total > rows.length && <p className="px-5 pb-3 pt-1 text-[13px] leading-snug text-fg-2">E mais {total - rows.length}. Conclua as que já foram entregues para ver as outras.</p>}
    </>
  );
  if (first)
    return (
      <SeeMore n={total - first} className="pl-[76px] sm:pl-20">
        {list}
      </SeeMore>
    );
  return (
    <details className="group/more">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-5 text-[14px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
        {title}
        <span className="font-medium tabular-nums text-fg-2">{total}</span>
        <ChevronDown className="ml-auto size-4 text-fg-3 transition-transform group-open/more:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      {list}
    </details>
  );
}

function Row({ row: r }: { row: PreorderRow }) {
  const mark = MARK[r.state];
  const how = r.mode === "DELIVERY" ? "Entrega" : r.mode ? "Retirada" : null;
  return (
    <ActRow act={r.act ?? null} href={orderPanelUrl(r.id)} name={r.name} text={[r.time, how, r.items].filter(Boolean).join(" · ")} link="flex items-center gap-3.5 pl-4 transition-colors hover:bg-hover active:bg-hover sm:pl-5">
      {r.imageUrl ? (
        <ItemArt name="" imageUrl={r.imageUrl} emoji="" sizes="44px" rounded="rounded-[14px]" className="size-11" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-ink/[.07] text-[17px] font-bold text-ink" aria-hidden>
          {initials(r.name)[0]}
        </span>
      )}
      <span className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 border-line-2 py-2.5 pr-3 group-[:not(:last-child)]/item:border-b">
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
          <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{r.name}</b>
          {r.items && <span className="truncate text-[13px] leading-snug text-fg-2">{r.items}</span>}
          {(mark || r.time || how) && (
            <span className="truncate text-[13px] leading-snug text-fg-2">
              {mark && <b className={cn("font-semibold", mark.tone)}>{mark.text}</b>}
              {mark && (r.time || how) && " · "}
              {r.time && <b className="font-semibold tabular-nums text-ink">{r.time}</b>}
              {r.time && how && " · "}
              {how}
            </span>
          )}
        </span>
        {!r.act?.tap && <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />}
      </span>
    </ActRow>
  );
}
