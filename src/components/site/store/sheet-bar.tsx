"use client";

import type { ReactNode } from "react";
import { MessageCircle } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { WhatsAppIcon } from "@/components/site/icons";
import { track } from "@/components/site/track";
import { ITEM_ASK_REF } from "@/lib/constants";
import { itemAskText, itemPath } from "@/lib/item-ask";
import { rxContactText } from "@/lib/rx";
import { cn, whatsappLink } from "@/lib/utils";
import { onePiece } from "@/lib/variant-bag";
import { QtyStepper } from "./product-bits";
import { StockAlertButton } from "./stock-alert-button";
import type { MenuProduct } from "./types";

/* Barra de baixo da ficha: cartão que flutua sobre a tela, com a quantidade e o botão. No fim do conteúdo, a pergunta pelo WhatsApp */

/** botão principal dentro do cartão: os cantos acompanham os dele. O aperto (@max) segue a largura da barra, que no tablet também é estreita */
export const MAIN = "press flex h-12 w-full min-w-0 items-center justify-center gap-2 rounded-[14px] bg-coral px-4 text-[15px] font-semibold text-white transition-[filter,transform] hover:brightness-95";
export const NOTE = "grid min-h-12 place-items-center rounded-[14px] bg-bone px-4 py-2 text-center text-[13.5px] font-medium leading-snug text-fg-2";

export function SheetBar({
  product: p,
  offHours,
  stepper,
  label,
  value,
  note = null,
  onAdd,
}: {
  product: MenuProduct;
  /** loja aberta, mas fora do dia ou horário deste item */
  offHours: boolean;
  /** null = sem seletor (serviço, por medida, sabor com quantidade) */
  stepper: { value: number; max: number; onChange: (v: number) => void } | null;
  label: ReactNode;
  /** à direita, no botão (null = orçamento, sem valor) */
  value: string | null;
  /** acima dos botões: "Vão 2 iguais…" */
  note?: string | null;
  onAdd: () => void;
}) {
  const { store, enabled, openInfo, toast } = useStorePage();
  let content: ReactNode;
  if (!p.available && p.combo.length > 0) content = <p className={NOTE}>Combo esgotado por enquanto: falta um dos itens.</p>;
  else if (!p.available && onePiece(store.kind, p)) content = <p className={NOTE}>Vendida</p>;
  else if (!p.available) content = <StockAlertButton productId={p.id} toast={toast} />;
  else if (p.requiresPrescription)
    content = store.whatsapp ? (
      <a href={whatsappLink(store.whatsapp, rxContactText(p.name, store.name)) ?? undefined} target="_blank" rel="noopener noreferrer" data-autofocus className={MAIN}>
        <MessageCircle className="size-[18px] shrink-0" aria-hidden /> Falar com a farmácia
      </a>
    ) : (
      <button type="button" data-autofocus onClick={openInfo} className={MAIN}>
        Ver contatos da farmácia
      </button>
    );
  else if (!enabled)
    content = (
      <div className="flex items-center gap-3">
        <p className="min-w-0 flex-1 pl-2 text-[13px] leading-snug text-fg-2">Esta loja ainda não recebe pedidos pelo app.</p>
        <button type="button" onClick={openInfo} className={cn(MAIN, "w-auto! shrink-0")}>
          Ver contatos
        </button>
      </div>
    );
  else if (offHours) content = <p className={NOTE}>Volte no horário de venda para pedir</p>;
  else
    content = (
      <>
        {/* perto do contador, que é quem causa: no meio da ficha ninguém via */}
        <p role="status" className="text-balance px-2 pb-2.5 pt-0.5 text-center text-[13px] leading-snug text-fg-2 empty:hidden">
          {note}
        </p>
        <div className="flex items-center gap-2.5 @max-[380px]:gap-2">
          {stepper && <QtyStepper look="box" {...stepper} />}
          <button type="button" data-autofocus onClick={onAdd} className={cn(MAIN, "flex-1 @max-[380px]:px-3 @max-[380px]:text-[14px]", value && "flex-wrap justify-between! gap-y-0! leading-[1.2] @min-[381px]:px-5!")}>
            {/* não coube numa linha: o preço desce, a palavra nunca é cortada */}
            <span className="max-w-full truncate">{label}</span>
            {value && <span className="max-w-full truncate tabular-nums">{value}</span>}
          </button>
        </div>
      </>
    );
  return <BarCard>{content}</BarCard>;
}

/** O cartão que flutua no pé da ficha */
export function BarCard({ children }: { children: ReactNode }) {
  return (
    // o fundo some aos poucos: o que passa por baixo da barra não aparece cortado em volta dela
    <div className="@container pointer-events-none sticky bottom-0 z-20 bg-linear-to-t from-card from-55% to-transparent">
      <div className="px-4 pb-[max(16px,calc(env(safe-area-inset-bottom)+8px))] pt-2 sm:px-5 sm:pb-5 @max-[380px]:px-3!">
        <div className="pointer-events-auto rounded-[24px] bg-card p-2.5 shadow-[var(--shadow-pop),0_3px_12px_rgb(0_0_0/.1)]">{children}</div>
      </div>
    </div>
  );
}

/** "Perguntar sobre este item": abre o WhatsApp da loja com o item e o link dele. Vale também quando não dá para pedir */
export function AskAboutItem({ product: p, label = "Perguntar sobre este item" }: { product: MenuProduct; label?: string }) {
  const { store } = useStorePage();
  // com receita, a barra já tem "Falar com a farmácia"; esgotado, não tem
  if (p.requiresPrescription && p.available) return null;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const href = whatsappLink(store.whatsapp, itemAskText(p.name, store.name, `${origin}${itemPath(store.slug, p.id)}`));
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => track({ storeId: store.id, type: "WHATSAPP_CLICK", source: store.source, refId: ITEM_ASK_REF })}
      className="press inline-flex h-11 items-center gap-2 justify-self-start rounded-full border-[1.5px] border-line-2 px-4 text-[14px] font-semibold text-ink transition-colors hover:border-ink"
    >
      <WhatsAppIcon className="size-[18px] shrink-0 text-[#25D366]" /> {label}
    </a>
  );
}
