"use client";

import type { ReactNode } from "react";
import { MessageCircle } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { rxContactText } from "@/lib/rx";
import { cn, whatsappLink } from "@/lib/utils";
import { QtyStepper } from "./product-bits";
import { StockAlertButton } from "./stock-alert-button";
import type { MenuProduct } from "./types";

/* Barra de baixo da ficha: cartão que flutua sobre a tela, com a quantidade e o botão */

/** botão principal dentro do cartão: os cantos acompanham os dele. O aperto (@max) segue a largura da barra, que no tablet também é estreita */
const MAIN = "press flex h-12 w-full min-w-0 items-center justify-center gap-2 rounded-[14px] bg-coral px-4 text-[15px] font-semibold text-white transition-[filter,transform] hover:brightness-95";
const NOTE = "grid min-h-12 place-items-center rounded-[14px] bg-bone px-4 py-2 text-center text-[13.5px] font-medium leading-snug text-fg-2";

export function SheetBar({
  product: p,
  offHours,
  stepper,
  label,
  value,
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
  onAdd: () => void;
}) {
  const { store, enabled, openInfo, toast } = useStorePage();
  let content: ReactNode;
  if (!p.available && p.combo.length > 0) content = <p className={NOTE}>Combo esgotado por enquanto: falta um dos itens.</p>;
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
      <div className="flex items-center gap-2.5 @max-[380px]:gap-2">
        {stepper && <QtyStepper look="box" {...stepper} />}
        <button type="button" data-autofocus onClick={onAdd} className={cn(MAIN, "flex-1 @max-[380px]:px-3 @max-[380px]:text-[14px]", value && "flex-wrap justify-between! gap-y-0! leading-[1.2] @min-[381px]:px-5!")}>
          {/* não coube numa linha: o preço desce, a palavra nunca é cortada */}
          <span className="max-w-full truncate">{label}</span>
          {value && <span className="max-w-full truncate tabular-nums">{value}</span>}
        </button>
      </div>
    );
  return (
    <div className="@container pointer-events-none sticky bottom-0 z-20">
      <div className="px-4 pb-[max(16px,calc(env(safe-area-inset-bottom)+8px))] pt-2 sm:px-5 sm:pb-5 @max-[380px]:px-3!">
        <div className="pointer-events-auto rounded-[24px] bg-card p-2.5 shadow-[var(--shadow-pop),0_3px_12px_rgb(0_0_0/.1)]">{content}</div>
      </div>
    </div>
  );
}
