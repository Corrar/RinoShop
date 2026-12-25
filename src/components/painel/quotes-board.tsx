"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { QUOTE_STATUS_STORE, type BoardQuote, type QuoteStatus } from "@/lib/quote";
import type { QuoteButtonOff } from "@/lib/queries/quote-desk";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { raiseQuotes } from "./quotes-alert";
import { QuoteCard } from "./quotes-card";

const GROUPS: { title: string; statuses: QuoteStatus[]; tone: string }[] = [
  { title: QUOTE_STATUS_STORE.NEW, statuses: ["NEW"], tone: "bg-coral" },
  { title: QUOTE_STATUS_STORE.ANSWERED, statuses: ["ANSWERED"], tone: "bg-amber" },
  { title: "Aceitos", statuses: ["ACCEPTED"], tone: "bg-mint" },
  { title: "Encerrados", statuses: ["DECLINED", "REFUSED", "CANCELLED"], tone: "bg-fg-3" },
];
/** encerrados à mostra; o resto abre com um toque */
const CLOSED_SHOWN = 5;

/**
 * Orçamentos da loja (dono e atendente). A lista vem sempre do servidor: OrderAlert, que roda em
 * volta desta página, a atualiza quando chega ou muda um orçamento.
 */
export function QuotesBoard({
  quotes,
  slug,
  storeName,
  origin,
  tz,
  renderedAt,
  buttonOff = null,
  openId = null,
  canDelete = false,
}: {
  quotes: BoardQuote[];
  slug: string;
  storeName: string;
  /** endereço do site, para a mensagem ao cliente */
  origin: string;
  tz: StoreZone;
  /** relógio do servidor: "há 3 min" sai igual no HTML e no navegador */
  renderedAt: number;
  /** por que o botão não aparece na página da loja (null = aparece) */
  buttonOff?: QuoteButtonOff | null;
  /** orçamento a destacar (veio do toque no aviso) */
  openId?: string | null;
  /** só o dono apaga */
  canDelete?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [now, setNow] = useState(renderedAt);
  // guardado aqui porque o endereço é limpo logo depois de abrir
  const [target, setTarget] = useState(openId);
  if (openId && openId !== target) setTarget(openId);
  const closed = quotes.filter((q) => GROUPS[3].statuses.includes(q.status));
  const [allClosed, setAllClosed] = useState(() => closed.findIndex((q) => q.id === openId) >= CLOSED_SHOWN);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // o que esta tela mostrou não toca de novo nas outras
  useEffect(() => raiseQuotes(slug, quotes), [slug, quotes]);

  // recarregar não destaca de novo. Pelo roteador: é ele que guarda o endereço usado depois de cada ação
  useEffect(() => {
    if (openId) router.replace(pathname, { scroll: false });
  }, [openId, pathname, router]);

  return (
    // títulos e cartões na mesma lista: o cartão que muda de grupo continua o mesmo, com o texto que estava sendo digitado
    <div className="grid w-full max-w-[720px] grid-cols-[minmax(0,1fr)] gap-3">
      {target && !quotes.some((q) => q.id === target) && (
        <p key="sumiu" role="status" className="rounded-[20px] bg-card px-4 py-3.5 text-[14.5px] leading-snug text-fg ring-1 ring-line">
          O orçamento do aviso não está mais na lista.
        </p>
      )}
      {!quotes.length && <Empty off={buttonOff} />}
      {GROUPS.flatMap((g, i) => {
        const list = quotes.filter((q) => g.statuses.includes(q.status));
        const shown = i === 3 && !allClosed ? list.slice(0, CLOSED_SHOWN) : list;
        if (!list.length) return [];
        return [
          <h2 key={g.title} className="flex items-center gap-2 px-1 pt-3 text-[18px] font-semibold tracking-[-0.01em] text-ink first:pt-0">
            <span className={cn("size-2 shrink-0 rounded-full", g.tone)} aria-hidden />
            {g.title}
            <span className="text-[14px] font-medium tabular-nums text-fg-3">{list.length}</span>
          </h2>,
          ...shown.map((q) => (
            <QuoteCard key={q.id} q={q} now={now} tz={tz} storeName={storeName} origin={origin} highlight={q.id === target} canDelete={canDelete} />
          )),
          shown.length < list.length && (
            <button
              key="mais"
              type="button"
              onClick={() => setAllClosed(true)}
              className="h-11 justify-self-center rounded-full border-[1.5px] border-line-2 px-5 text-[14px] font-semibold text-ink transition-colors hover:border-ink"
            >
              Mostrar mais {list.length - shown.length}
            </button>
          ),
        ];
      })}
    </div>
  );
}

/** O motivo e o que muda isso */
const OFF_TEXT: Record<QuoteButtonOff, string> = {
  health: "Saúde e farmácia não têm este pedido, para o cliente não mandar receita nem dado de saúde pelo app.",
  onRequest: "“Produtos sob consulta” está ligado em Minha loja, e o cliente já pergunta direto pelo WhatsApp. Com essa opção desligada, o botão aparece em quem presta serviço e em loja sem produtos cadastrados.",
  vehicles: "Na garagem, o cliente negocia cada veículo pelo WhatsApp. Se você também presta serviço, ligue “Minha loja presta serviços” em Minha loja e cadastre os serviços.",
  products: "Ele aparece em quem presta serviço e em loja sem produtos cadastrados. Se você presta serviço, ligue “Minha loja presta serviços” em Minha loja.",
  fixedPrices: "Seus serviços têm preço fixo, e o cliente já escolhe e marca direto. Para o botão aparecer, deixe pelo menos um serviço como “A partir de” ou “Sob orçamento” em Produtos.",
  paused: "Os pedidos estão pausados agora. Ele volta quando a loja voltar a receber pedidos.",
};

function Empty({ off }: { off: QuoteButtonOff | null }) {
  return (
    <section className="grid justify-items-center gap-1.5 rounded-[20px] bg-card px-6 py-12 text-center ring-1 ring-line">
      <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
        <ClipboardList className="size-5" aria-hidden />
      </span>
      <h2 className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">Nenhum pedido de orçamento ainda</h2>
      <p className="max-w-[440px] text-[14.5px] leading-relaxed text-fg-2">
        {off
          ? "O botão “Pedir orçamento” não aparece na página da sua loja."
          : "Serve para o que não tem preço fixo. Na página da sua loja, o cliente conta o que precisa e pode mandar fotos. Você responde aqui com preço e prazo, e ele aceita ou recusa pelo app."}
      </p>
      <p className="mt-1 max-w-[440px] text-[13.5px] leading-relaxed text-fg-2">
        {off ? OFF_TEXT[off] : "O botão “Pedir orçamento” aparece em quem presta serviço e em loja sem produtos cadastrados."}
      </p>
    </section>
  );
}
