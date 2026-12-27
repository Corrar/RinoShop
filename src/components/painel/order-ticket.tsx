"use client";

import type { CSSProperties, ReactNode } from "react";
import type { BoardOrder } from "@/lib/orders";
import { orderStatusLabel } from "@/lib/constants";
import { splitEmoji } from "@/lib/printer/emoji";
import { orderTickets, type Row, type RowSize, type TicketStore } from "@/lib/printer/ticket";
import { isScheduled } from "@/lib/scheduled-order";
import { cn } from "@/lib/utils";
import { useLocalStore } from "@/components/site/cart/local-store";
import { PrintButton } from "./print-button";
import { ticketFont } from "./printer/font";
import { printerStores } from "./printer/state";
import { TicketLogo } from "./printer/ticket-logo";

/** letra de cada linha em relação à do texto comum, como no papel da impressora */
const EM: Record<RowSize, number> = { xs: 0.83, sm: 1, md: 1.125, mg: 1.25, lg: 1.375, xl: 2.25 };
const PAD = { 0: "0px", 1: "var(--qt)", 2: "calc(var(--qt) + 0.75em)" } as const;

/** Letra esticada para cima, palavra por palavra (assim o nome comprido ainda quebra de linha) */
function Tall({ t }: { t: string }) {
  return t.split(" ").map((w, i) => (
    <span key={i}>
      {i > 0 && " "}
      <span className="inline-block scale-y-[1.4]">{w}</span>
    </span>
  ));
}

/** Na faixa preta, o emoji vai num quadradinho branco: o ❌ vermelho sumiria na impressora térmica */
const onBlack = (t: string): ReactNode => splitEmoji(t).map((p, i) => (p.emoji ? <span key={i} className="rounded-[2px] bg-white">{p.t}</span> : p.t));
/** as linhas seguintes alinham depois do sinal ou da quantidade (a letra tem largura fixa) */
const hanging = (n = 0, left: string = PAD[0]): CSSProperties => ({ paddingLeft: `calc(${left} + ${n}ch)`, textIndent: `-${n}ch` });

function Line({ r, logoUrl }: { r: Row; logoUrl?: string | null }) {
  if (r.k === "logo") return logoUrl ? <TicketLogo url={logoUrl} /> : null;
  if (r.k === "gap") return <div className={r.air ? "h-[0.45em]" : "h-[0.95em]"} />;
  if (r.k === "rule") return <hr className="my-[0.8em] border-0 border-t border-dashed border-black" />;
  const tall = "tall" in r && Boolean(r.tall);
  const style: CSSProperties = { fontSize: `${EM[r.s]}em`, lineHeight: tall ? 1.74 : 1.24 };
  const text = (t: string): ReactNode => (tall ? <Tall t={t} /> : t);
  if (r.k === "band")
    return (
      <p style={style} className="my-[0.12em] text-center font-extrabold uppercase">
        <span className={cn("bg-black text-white", r.fit ? "inline-block px-[0.45em]" : "block px-[0.3em] py-[0.15em]")}>{tall ? text(r.t) : onBlack(r.t)}</span>
      </p>
    );
  if (r.k === "note")
    return (
      <p style={{ ...style, paddingLeft: PAD[1] }} className="font-extrabold [overflow-wrap:anywhere]">
        <span className="bg-black box-decoration-clone px-[0.18em] py-[0.08em] text-white">{onBlack(r.t)}</span>
      </p>
    );
  if (r.k === "text")
    return (
      <p style={{ ...style, ...hanging(r.hang, PAD[r.in ?? 0]) }} className={cn("[overflow-wrap:anywhere]", r.center && "text-center", r.b && "font-extrabold")}>
        {text(r.t)}
      </p>
    );
  if (r.k === "item")
    // o valor flutua à direita: da segunda linha em diante o nome usa a largura toda
    return (
      <div style={{ ...style, paddingLeft: PAD[1] }} className="flow-root font-extrabold [overflow-wrap:anywhere]">
        {r.r && <span className="float-right ml-[1ch] max-w-[60%] text-right">{r.r}</span>}
        <span className="-ml-[var(--qt)] inline-block w-[var(--qt)]">{r.q}</span>
        {r.t}
      </div>
    );
  return (
    <div style={{ ...style, paddingLeft: PAD[r.in ?? 0] }} className={cn("flex justify-between", r.b && "font-extrabold")}>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" style={hanging(r.hang)}>
        {text(r.l)}
      </span>
      {r.r && <span className="ml-[1ch] max-w-[60%] text-right">{text(r.r)}</span>}
    </div>
  );
}

/** Item com o título da seção e os detalhes, contas, cobrança: cada bloco fica inteiro na mesma folha */
function blocksOf(rows: readonly Row[]): Row[][] {
  const out: Row[][] = [];
  rows.forEach((r, i) => {
    // o respiro pequeno fica dentro do bloco: o TOTAL não se separa das contas
    const blank = (r.k === "gap" && !r.air) || r.k === "rule";
    if (blank || !i || out[out.length - 1][0].k === "gap" || out[out.length - 1][0].k === "rule") out.push([r]);
    else out[out.length - 1].push(r);
  });
  return out;
}

/**
 * Comanda impressa pelo sistema (térmica de 58/80 mm instalada no aparelho, ou A4): painel do dono e
 * página da equipe. As linhas são as mesmas da impressora conectada (lib/printer/ticket.ts), com o que a
 * loja escolheu mostrar neste aparelho. `at`: hora da impressão, dita pelo servidor.
 */
export function OrderTicket({ o, slug, at, storeName, service, logoUrl, cnpj }: { o: BoardOrder; slug: string; at: string; storeName: string; service: boolean; logoUrl?: string | null; cnpj?: string | null }) {
  const config = useLocalStore(printerStores(slug).config);
  const logo = config.show.logo ? logoUrl : null;
  const store: TicketStore = { name: storeName, service, logoUrl: logo, cnpj };
  const { rows } = orderTickets(o, config, store, "full", new Date(at))[0];
  const qty = Math.max(...rows.map((r) => (r.k === "item" ? r.q.length : 0)));

  return (
    <div className="grid justify-items-center gap-4">
      <PrintButton logoUrl={logo} />
      <p className="text-[13px] text-fg-2 print:hidden">Status: {orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), isScheduled(o))}</p>
      {/* o navegador tira fundo preto ao imprimir: sem o -adjust, a letra branca das faixas sumiria */}
      <article className={cn(ticketFont.className, "print-area @container w-full max-w-[340px] rounded-[4px] bg-white p-5 font-medium text-black shadow-float [-webkit-print-color-adjust:exact] [print-color-adjust:exact]")}>
        <div className="text-[clamp(10.5px,4.7cqi,14px)]" style={{ "--qt": `${(qty + 1) / 2}em` } as CSSProperties}>
          {blocksOf(rows).map((b, i) => (
            <div key={i} className="break-inside-avoid">
              {b.map((r, j) => (
                <Line key={j} r={r} logoUrl={logo} />
              ))}
            </div>
          ))}
        </div>
      </article>
    </div>
  );
}
