"use client";

import { Bell, Clock, FileText, PackageCheck, Plus } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import type { Deal, DealNames } from "@/lib/deal";
import { daysText } from "@/lib/made-to-order";
import { oneLine } from "@/lib/multiline";
import type { ShownPrice } from "@/lib/price-type";
import { saleText } from "@/lib/sale-hours";
import { durationRangeText } from "@/lib/service-questions";
import type { StoreKind } from "@/lib/verticals";
import { cn } from "@/lib/utils";
import { dealRole } from "./deal-view";
import { DealTag } from "./product-bits";
import type { MenuProduct } from "./types";

/* O que a linha do cardápio e o cartão de serviço mostram do mesmo jeito */

export type ItemProps = {
  p: MenuProduct;
  /** promoção do dia de que o item participa */
  deal: Deal | null;
  names: DealNames;
  /** compre e leve: a compra já está na sacola, e este item sai com vantagem */
  ready: boolean;
  /** "cada item por R$ X" valendo agora: o preço de/por no lugar do preço do item */
  special: ShownPrice | null;
  kind: StoreKind;
  qty: number;
  canAdd: boolean;
  onOpen: () => void;
  onQuickAdd?: (from: Element | null) => void;
};

/** Texto do botão para quem não vê o item apagado; null = o próprio conteúdo já diz */
export const goneLabel = (p: MenuProduct) =>
  p.available ? undefined : p.combo.length ? `${p.name} — esgotado por enquanto` : `${p.name} — indisponível. Toque para pedir aviso quando voltar`;

/** A descrição numa linha só; no combo sem descrição, o que vem nele */
export const itemDetail = (p: MenuProduct) => oneLine(p.description) || p.combo.map((c) => (c.qty > 1 ? `${c.qty} ${c.name}` : c.name)).join(" + ");

/** Selo "🔥 Mais pedido" / "2º mais pedido" nas linhas do cardápio */
export function TopBadge({ rank, className }: { rank: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 self-start rounded-[6px] bg-ember-soft px-1.5 py-[3px] text-[11px] font-semibold leading-none sm:text-[12px] text-ember-deep",
        className,
      )}
    >
      <Emoji char="🔥" className="text-[11px] sm:text-[12px]" />
      {rank === 1 ? "Mais pedido" : `${rank}º mais pedido`}
    </span>
  );
}

/**
 * "+" do cardápio. Com `onAdd` (produto simples), tocar nele põe 1 na sacola sem abrir a ficha;
 * o resto do cartão continua abrindo a ficha. Leitor de tela e teclado usam a ficha, como antes.
 */
export function AddBadge({ className, onAdd }: { className?: string; onAdd?: (from: Element | null) => void }) {
  return (
    <span
      aria-hidden
      data-quick-add={onAdd ? "" : undefined}
      onClick={
        onAdd
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              onAdd(e.currentTarget.parentElement);
            }
          : undefined
      }
      className={cn(
        "grid size-7 place-items-center rounded-full bg-card text-ink sm:size-8 shadow-[0_2px_8px_rgb(30_28_24/.16)] transition-transform duration-200 group-hover:scale-110 group-active:scale-90",
        // área de toque maior que o desenho
        onAdd && "after:absolute after:-inset-2.5 after:content-[''] active:scale-90",
        className,
      )}
    >
      <Plus className="size-[15px] sm:size-[17px]" strokeWidth={2.2} />
    </span>
  );
}

/** Promoção do dia, prazo da encomenda, dias de venda, receita e duração */
export function ItemFacts({ p, deal, special, kind, names, ready }: Pick<ItemProps, "p" | "deal" | "special" | "kind" | "names" | "ready">) {
  return (
    <>
      <DealTag deal={deal} priced={special !== null} kind={kind} role={deal && dealRole(p, deal)} names={names} ready={ready} className="mt-1.5" />
      {p.available && p.leadTimeDays != null && (
        <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
          <PackageCheck className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          Encomenda · até {daysText(p.leadTimeDays)}
        </p>
      )}
      {p.available && p.windows.length > 0 && (
        <p className={cn("mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px]", p.offHours ? "text-coral" : "text-fg-2")}>
          <Clock className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          Só {saleText(p.windows)}
        </p>
      )}
      {p.available && p.requiresPrescription && (
        <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
          <FileText className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          Com receita · consulte a farmácia
        </p>
      )}
      {p.available && p.durationMin && p.measure?.unit !== "hora" && (
        <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
          <Clock className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
          {durationRangeText(p.durationMin, p.options)}
        </p>
      )}
    </>
  );
}

/** No lugar do preço, quando o item acabou */
export function ItemGone({ p }: { p: MenuProduct }) {
  if (p.combo.length > 0) return <span className="inline-flex rounded-[4px] bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2 sm:text-[12px]">Combo esgotado por enquanto</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
    <span className="inline-flex rounded-[4px] bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2 sm:text-[12px]">Indisponível</span>
    {/* tocar abre o produto com "Avise-me quando voltar" */}
    <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-coral sm:text-[12.5px]" aria-hidden>
      <Bell className="size-3.5" /> Avise-me
    </span>
  </span>
  );
}
