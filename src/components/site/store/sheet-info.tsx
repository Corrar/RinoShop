"use client";

import type { ReactNode, RefObject } from "react";
import { Clock, FileText, Moon, PackageCheck, PauseCircle, ShoppingBag, type LucideIcon } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { comboSaves } from "@/lib/combo";
import { dealNote, dealRule, sameItems } from "@/lib/deal";
import { money } from "@/lib/format";
import { closedByHours, neverOpens } from "@/lib/hours";
import { daysText } from "@/lib/made-to-order";
import { shownPrice, type ShownPrice } from "@/lib/price-type";
import { saleText } from "@/lib/sale-hours";
import { cn } from "@/lib/utils";
import { isOnlySize } from "@/lib/variant-bag";
import { dealFor, dealPrice, dealRole, glue } from "./deal-view";
import { DealTag, PriceTag } from "./product-bits";
import { servesUpTo } from "./store-tag";
import type { MenuProduct } from "./types";
import { useDealBag } from "./use-deal-bag";

/* Parte de leitura da ficha: nome, descrição, preço e os avisos do item e da loja */

function Notice({ icon: Icon, tone = "plain", iconClass, children }: { icon: LucideIcon; tone?: "plain" | "coral" | "amber"; iconClass?: string; children: ReactNode }) {
  return (
    <p
      className={cn(
        "flex items-start gap-2.5 rounded-[16px] px-4 py-3.5 text-[13px] leading-snug",
        tone === "coral" ? "bg-coral-soft text-coral" : tone === "amber" ? "bg-amber-soft text-fg" : "bg-bone text-fg-2",
      )}
    >
      <Icon className={cn("mt-px size-4 shrink-0", iconClass)} strokeWidth={2.2} aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

const Strong = ({ children }: { children: ReactNode }) => <b className="font-semibold text-ink">{children}</b>;

export function ProductInfo({
  product: p,
  titleId,
  titleRef,
  timeText,
  offHours,
  inBag,
  gift = null,
  tag = true,
  units = 0,
  children,
}: {
  product: MenuProduct;
  titleId: string;
  titleRef: RefObject<HTMLHeadingElement | null>;
  /** serviço: duração, exata ou em faixa */
  timeText: string | null;
  /** loja aberta, mas fora do dia ou horário deste item */
  offHours: boolean;
  /** "Você já tem 2 na sacola" */
  inBag: string | null;
  /** compre e leve com a compra feita: o preço de quem se leva (giftPrice) */
  gift?: ShownPrice | null;
  /** a etiqueta da promoção: sai quando o quadro do que se leva junto já diz a mesma coisa logo abaixo */
  tag?: boolean;
  /** quantas unidades o cliente monta, uma por vez (0 = não monta por unidade) */
  units?: number;
  /** aviso da loja (fechada, pausada): antes das escolhas, para ninguém montar o pedido à toa */
  children?: ReactNode;
}) {
  const { store } = useStorePage();
  const { todayDeals, names } = useDealBag();
  const deal = dealFor(p, todayDeals);
  const role = deal && dealRole(p, deal);
  const special = dealPrice(p, todayDeals);
  // "adicionais à parte" só interessa em item com escolhas; em faixas, a etiqueta só diz a maior
  const other = deal?.discountType === "BUY" && !sameItems(deal);
  const note = !deal
    ? null
    : deal.discountType === "TIERS"
      ? glue([dealRule(deal, store.kind, names), dealNote(deal)].filter(Boolean).join(". "))
      : other
        ? role !== "buy" && p.options.some((g) => g.choices.some((c) => c.price > 0)) ? "Adicionais são cobrados à parte." : null
        : deal.discountType !== "PRICE" || p.options.length > 0 ? dealNote(deal) : null;
  const quote = p.priceType === "QUOTE";
  const serves = servesUpTo(p.serves);
  const saves = comboSaves(p);
  // roupa com mais de um tamanho: a soma enganaria, cada tamanho diz o seu
  const few = p.available && !p.measure && p.stock != null && p.stock <= 5 && (p.variants?.length ?? 0) <= 1;
  const only = p.options.some(isOnlySize);
  return (
    <div>
      <h2 ref={titleRef} id={titleId} className="break-words text-[20px] font-semibold leading-[1.25] text-ink sm:pr-24 sm:text-[22px]">
        {p.name}
      </h2>
      {p.description && <p className="mt-2 whitespace-pre-line break-words text-[14.5px] leading-normal text-fg-2">{p.description}</p>}
      {serves && <p className="mt-2 text-[14.5px] text-fg">{serves}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
        {quote && p.price > 0 ? (
          // o número primeiro; o que ele é, na etiqueta e na linha de baixo
          <>
            <PriceTag price={p.price} promoPrice={null} priceType="FROM" size="lg" />
            <span className="rounded-full bg-bone px-2.5 py-1 text-[12.5px] font-semibold leading-none text-fg-2">Sob orçamento</span>
          </>
        ) : (
          <PriceTag {...(gift ?? special ?? shownPrice(p))} size="lg" />
        )}
        <DealTag deal={tag && !gift ? deal : null} priced={special !== null} kind={store.kind} role={role} names={names} className="py-1!" />
        {timeText && (
          <span className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2">
            <Clock className="size-4" strokeWidth={2.2} aria-hidden /> {timeText}
          </span>
        )}
      </div>
      {/* o preço é do conjunto: logo embaixo dele, quantos vêm */}
      {units > 0 && !p.combo.length && <p className="mt-1.5 text-[14.5px] font-semibold leading-snug text-ink">Vem {units}. Você monta cada um.</p>}
      {note && <p className="mt-1.5 text-[13px] leading-snug text-fg-2">{note}</p>}
      {p.priceType !== "FIXED" && (
        <p className="mt-1.5 text-[13px] leading-snug text-fg-2">
          {quote ? (p.price > 0 ? "É uma referência: a loja confirma antes de fazer." : "A loja vê seu pedido e manda o valor antes de fazer.") : "O valor final depende do serviço. A loja confirma com você antes de fazer."}
        </p>
      )}
      {only && <p className="mt-3 text-[14px] text-fg-2">Tamanho único</p>}
      {(few || inBag) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] font-medium text-coral">
          {few && <span className="font-semibold">{p.stock === 1 ? "Última unidade" : `Últimas ${p.stock} unidades`}</span>}
          {inBag && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-coral-soft px-2.5 py-1">
              <ShoppingBag className="size-3.5 shrink-0" aria-hidden /> {inBag}
            </span>
          )}
        </p>
      )}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-3 empty:hidden">
        {children}
        {p.combo.length > 0 && (
          <div className="rounded-[16px] bg-bone px-4 py-3.5">
            <p className="text-[13px] font-semibold text-ink">Vem no combo</p>
            <ul className="mt-1.5 grid gap-1 text-[14px] leading-snug text-fg">
              {p.combo.map((c, i) => (
                <li key={i} className="break-words">
                  <b className="font-semibold tabular-nums text-ink">{c.qty}×</b> {c.name}
                </li>
              ))}
            </ul>
            {units > 0 && <p className="mt-2 text-[13px] text-fg-2">Você monta um de cada vez.</p>}
            {saves > 0 && (
              <p className="mt-2 text-[13px] text-fg-2">
                Separado: <s className="tabular-nums">{money(p.apart)}</s> · <b className="font-semibold text-mint">você economiza {money(saves)}</b>
              </p>
            )}
          </div>
        )}
        {p.available && p.windows.length > 0 && (
          <Notice icon={Clock} tone={offHours ? "coral" : "plain"}>
            <b className="font-semibold">{offHours ? "Não dá para pedir agora." : "Tem dia e hora."}</b> A loja vende só {saleText(p.windows)}.
          </Notice>
        )}
        {p.available && p.leadTimeDays != null && (
          <Notice icon={PackageCheck} iconClass="text-ink">
            <Strong>Sob encomenda · até {daysText(p.leadTimeDays)}.</Strong> A loja prepara depois que você pede e avisa quando ficar pronto.
          </Notice>
        )}
        {p.requiresPrescription && (
          <Notice icon={FileText} iconClass="text-ink">
            <Strong>Remédio com receita: não é vendido pelo app.</Strong> Fale com a farmácia pelo WhatsApp para saber se tem e combinar a entrega ou a retirada com a receita.
          </Notice>
        )}
      </div>
    </div>
  );
}

/** Loja pausada ou fechada: o que ainda dá para fazer */
export function StoreNotice({ product: p, paused, schedulable }: { product: MenuProduct; /** texto da pausa (null = recebendo) */ paused: string | null; schedulable: boolean }) {
  const { store } = useStorePage();
  if (paused)
    return (
      <Notice icon={PauseCircle} tone="amber" iconClass="text-amber-deep">
        <Strong>Pedidos pausados agora.</Strong> {paused}
      </Notice>
    );
  if (!closedByHours(store)) return null;
  const when = store.openLabel.startsWith("Abre") ? ` (${store.openLabel.toLowerCase()})` : "";
  const [title, text] =
    store.timeBooking && p.durationMin
      ? ["Loja fechada agora, mas dá para marcar.", store.autoBooking && p.priceType !== "QUOTE" ? "Escolha o dia e o horário na sacola." : "Escolha o dia e o horário na sacola e envie: a loja confirma quando abrir."]
      : p.priceType === "QUOTE"
        ? ["Loja fechada, mas o pedido de orçamento pode ir agora.", `A loja responde quando abrir${when}.`]
        : p.leadTimeDays && !neverOpens(store.openingHours)
          ? ["Loja fechada, mas encomenda pode.", `Envie agora: a loja confirma quando abrir${when}.`]
          : schedulable
            ? ["Loja fechada agora, mas dá para agendar.", `Escolha o horário na sacola: a loja confirma quando abrir${when}.`]
            : ["Loja fechada agora.", `Você pode guardar na sacola; o pedido só pode ser enviado quando ela abrir${when}.`];
  return (
    <Notice icon={Moon} iconClass="text-lavender">
      <Strong>{title}</Strong> {text}
    </Notice>
  );
}
