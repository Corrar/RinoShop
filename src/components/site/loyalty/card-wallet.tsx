"use client";

import Link from "next/link";
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from "react";
import { ChevronLeft, ChevronRight, Gift, X } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { MoreOffers, OfferRows } from "@/components/site/loyalty/card-offers";
import { GoogleWalletButton } from "@/components/site/loyalty/google-wallet-button";
import { NearbyHint } from "@/components/site/loyalty/nearby-hint";
import { LoyaltyCardFace } from "@/components/site/loyalty/stamp-card";
import { Sheet } from "@/components/site/store/sheet";
import { buttonClass } from "@/components/ui/button";
import { accentOnLight } from "@/lib/loyalty-look";
import { cardPile, STAMP_RULE, type CardOffer, type WalletCard } from "@/lib/loyalty-wallet";
import { cn } from "@/lib/utils";

/* Carteira de cartões fidelidade: no Perfil os cartões ficam empilhados (só o da frente inteiro) e o toque
   abre todos, com o escolhido grande no meio, os vizinhos aparecendo dos lados e a lista embaixo. */

const Face = ({ card, animate, className }: { card: WalletCard; animate?: boolean; className?: string }) => (
  <LoyaltyCardFace look={card.look} storeName={card.name} logoUrl={card.logoUrl} coverUrl={card.coverUrl} goal={card.goal} stamps={card.stamps} rewardReady={card.ready} rewardLabel={card.label} animate={animate} className={className} />
);

type Offers = { list: CardOffer[]; city: string };

export function CardWallet({ cards, google, offers }: { cards: WalletCard[]; /** a pessoa pode usar a Carteira do Google */ google: boolean; /** lojas da cidade com cartão que ela ainda não tem */ offers: Offers }) {
  const [open, setOpen] = useState(false);
  const { pile, hidden } = cardPile(cards);
  const front = cards[0];
  const [start, setStart] = useState(0);
  const faces = useRef<HTMLDivElement>(null);
  /** o cartão tocado na pilha (o último é o da frente); pelo teclado, ou fora dela, o da frente */
  const touched = (e: MouseEvent) => {
    const boxes = [...(faces.current?.children ?? [])].map((f) => f.getBoundingClientRect());
    const hit = e.detail ? boxes.findLastIndex((b) => e.clientX >= b.left && e.clientX <= b.right && e.clientY >= b.top && e.clientY <= b.bottom) : -1;
    return hit < 0 ? 0 : boxes.length - 1 - hit;
  };
  return (
    <>
      <div className="@container">
        <div className="group/pile relative grid gap-3.5 rounded-[20px] @[520px]:grid-cols-[minmax(0,340px)_minmax(0,1fr)] @[520px]:items-center @[520px]:gap-7">
          <div ref={faces} aria-hidden className="cw-pile mx-auto w-full min-w-0 max-w-[380px] transition-transform duration-200 group-active/pile:scale-[.985] motion-reduce:transition-none">
            {pile.map((c) => (
              <Face key={c.id} card={c} />
            ))}
          </div>
          <div className="flex min-w-0 items-center gap-3 @[520px]:flex-col @[520px]:items-start @[520px]:gap-4">
            <p className="min-w-0 flex-1 px-0.5 leading-snug">
              <b className="hidden text-[16px] font-semibold text-ink @[520px]:block">{front.name}</b>
              <span className={cn("block text-[13px] @[520px]:text-[14px]", front.ready ? "font-semibold text-coral" : "text-fg-2")}>{front.progress}</span>
            </p>
            {/* o toque vale no cartão inteiro */}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={cards.length === 1 ? "Abrir meu cartão fidelidade" : `Abrir meus ${cards.length} cartões fidelidade`}
              onClick={(e) => {
                setStart(touched(e));
                setOpen(true);
              }}
              className="inline-flex h-10 shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-sunken pl-4 pr-3 text-[13.5px] font-semibold text-ink after:absolute after:inset-0 after:rounded-[20px] focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-4 focus-visible:after:outline-ink"
            >
              {cards.length === 1 ? "Abrir" : hidden ? `Ver os ${cards.length}` : "Ver todos"}
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
      {offers.list.length > 0 && <MoreOffers offers={offers.list} city={offers.city} />}
      <Sheet open={open} onClose={() => setOpen(false)} full label={cards.length > 1 ? "Cartões fidelidade" : "Cartão fidelidade"} className="!bg-bg sm:!rounded-[28px]">
        <Wallet cards={cards} start={start} google={google} offers={offers} onClose={() => setOpen(false)} />
      </Sheet>
    </>
  );
}

function Wallet({ cards, start, google, offers, onClose }: { cards: WalletCard[]; /** o que abre no meio */ start: number; google: boolean; offers: Offers; onClose: () => void }) {
  const [picked, setAt] = useState(start);
  // a lista pode encolher com a janela aberta (a página se atualiza sozinha)
  const at = Math.min(picked, cards.length - 1);
  /** onde a rolagem de um toque vai parar: os cartões do caminho não contam */
  const going = useRef<number | null>(null);
  const rail = useRef<HTMLUListElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const id = useId();
  const many = cards.length > 1;

  const middle = (el: HTMLElement, i: number) => {
    const s = el.children[i] as HTMLElement;
    return s.offsetLeft - (el.clientWidth - s.offsetWidth) / 2;
  };
  // abre já no cartão tocado, sem rolar na frente da pessoa
  useLayoutEffect(() => {
    if (rail.current) rail.current.scrollLeft = middle(rail.current, start);
  }, [start]);

  const show = (i: number) => {
    const el = rail.current;
    if (!el) return;
    const left = middle(el, i);
    going.current = Math.abs(el.scrollLeft - left) > 2 ? left : null;
    setAt(i);
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    el.scrollTo({ left, behavior });
    scroller.current?.scrollTo({ top: 0, behavior });
  };
  const track = () => {
    const el = rail.current;
    if (!el) return;
    if (going.current !== null && Math.abs(el.scrollLeft - going.current) > 2) return;
    going.current = null;
    const center = el.scrollLeft + el.clientWidth / 2;
    let best = 0;
    let near = Infinity;
    [...el.children].forEach((c, i) => {
      const s = c as HTMLElement;
      const d = Math.abs(s.offsetLeft + s.offsetWidth / 2 - center);
      if (d < near) [best, near] = [i, d];
    });
    setAt(best);
  };
  /** o dedo, a roda do mouse ou o fim da rolagem: volta a valer o cartão que está no meio */
  const free = () => {
    going.current = null;
  };
  const onKey = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    show(Math.min(cards.length - 1, Math.max(0, at + step)));
  };

  return (
    <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(28px,env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-20 flex items-center gap-3 px-3 pb-2 pt-[calc(10px+env(safe-area-inset-top))] sm:px-5 sm:pt-5">
        <button type="button" data-autofocus onClick={onClose} aria-label="Fechar" className="glass grid size-11 shrink-0 place-items-center rounded-full text-ink transition-transform active:scale-95">
          <ChevronLeft className="size-5 sm:hidden" aria-hidden />
          <X className="size-5 max-sm:hidden" aria-hidden />
        </button>
        <h2 className="glass min-w-0 truncate rounded-full px-4 py-2.5 text-[14.5px] font-semibold leading-6 text-ink">
          {many ? "Cartões fidelidade " : "Cartão fidelidade"}
          {many && <span className="ml-0.5 font-medium tabular-nums text-fg-2">{cards.length}</span>}
        </h2>
      </header>
      {many && (
        <p className="sr-only" aria-live="polite">
          {`${cards[at].name}, cartão ${at + 1} de ${cards.length}. ${cards[at].progress}`}
        </p>
      )}

      <ul
        ref={rail}
        onScroll={many ? track : undefined}
        onScrollEnd={many ? () => (free(), track()) : undefined}
        onPointerDown={free}
        onWheel={free}
        onKeyDown={many ? onKey : undefined}
        tabIndex={many ? 0 : undefined}
        aria-label={many ? "Seus cartões" : undefined}
        className={cn("cw-rail", many && "cw-rail-many")}
      >
        {cards.map((c, i) => (
          <li key={c.id} aria-hidden={i !== at} onClick={i !== at ? () => show(i) : undefined} className={i !== at ? "cursor-pointer" : undefined}>
            <Face card={c} animate={i === start} className={i === at ? "drop-shadow-[0_16px_22px_rgb(0_0_0/.2)]" : undefined} />
          </li>
        ))}
      </ul>
      {many && cards.length <= 10 && (
        <div aria-hidden className="mx-auto flex w-fit gap-1.5">
          {cards.map((c, i) => (
            <i key={c.id} className={cn("h-1.5 rounded-full transition-[width,background-color] duration-300 motion-reduce:transition-none", i === at ? "w-5 bg-ink" : "w-1.5 bg-ink/20")} />
          ))}
        </div>
      )}
      {cards.length > 10 && (
        <p aria-hidden className="text-center text-[12.5px] font-semibold leading-none tabular-nums text-fg-2">
          {at + 1} de {cards.length}
        </p>
      )}

      <div className="mx-auto grid max-w-[480px] grid-cols-[minmax(0,1fr)] gap-6 px-4 pt-5">
        {/* todos montados, um em cima do outro: trocar de cartão não pergunta de novo ao Google se ele está
            salvo, e a lista embaixo não sobe nem desce */}
        <div className="grid grid-cols-[minmax(0,1fr)]">
          {cards.map((c, i) => (
            <section key={c.id} aria-labelledby={`${id}-${i}`} className={cn("col-start-1 row-start-1 grid content-start gap-4", i === at ? "cw-in" : "invisible")}>
              <div className="px-1 text-center">
                <h3 id={`${id}-${i}`} className="text-[18px] font-bold leading-tight tracking-[-0.02em] text-ink [text-wrap:balance]">
                  {c.progress}
                </h3>
                <p className="mt-1.5 text-[13.5px] leading-snug text-fg-2 [text-wrap:balance]">{c.note}</p>
              </div>
              <Link href={c.href} className={buttonClass("ink", "lg", "h-13! w-full rounded-full! text-[15.5px]! font-semibold")}>
                {c.go}
              </Link>
              {c.google && <GoogleWalletButton storeId={c.id} asked={c.google.asked} saved={c.google.saved} />}
            </section>
          ))}
        </div>

        {many && (
          <section aria-label="Todos os cartões">
            <h3 className="mb-2.5 px-1 text-[15px] font-bold tracking-[-0.01em] text-ink">Todos os cartões</h3>
            <ul className="grid gap-2">
              {cards.map((c, i) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => {
                      show(i);
                      // a janela sobe até o cartão: o foco vai junto
                      rail.current?.focus({ preventScroll: true });
                    }}
                    aria-current={i === at || undefined}
                    className="cw-row flex min-h-[68px] w-full items-center gap-3.5 rounded-[22px] px-3.5 py-2.5 text-left transition-transform active:scale-[.985]"
                    style={{ "--cw": c.look.color } as CSSProperties}
                  >
                    <span aria-hidden className="shrink-0">
                      <StoreLogo name={c.name} logoUrl={c.logoUrl} color={c.look.color} size={42} />
                    </span>
                    <span className="grid min-w-0 flex-1 leading-tight">
                      <b className="line-clamp-2 text-[15px] [overflow-wrap:anywhere] font-semibold text-ink">{c.name}</b>
                      <span className={cn("mt-0.5 line-clamp-2 text-[13px] [overflow-wrap:anywhere]", c.ready ? "font-semibold text-ink" : "text-fg-2")}>
                        {c.ready ? (c.rewards === 1 ? "Prêmio liberado: " : `${c.rewards} prêmios liberados: `) : "Prêmio: "}
                        {c.label}
                      </span>
                    </span>
                    <Ring card={c} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {google && <NearbyHint />}
        {offers.list.length > 0 && (
          <section aria-labelledby={`${id}-mais`}>
            <h3 id={`${id}-mais`} className="px-1 text-[15px] font-bold tracking-[-0.01em] text-ink">
              Mais cartões em {offers.city}
            </h3>
            <p className="mb-2.5 mt-0.5 px-1 text-[13px] leading-snug text-fg-2">{STAMP_RULE}</p>
            <OfferRows offers={offers.list} />
          </section>
        )}
      </div>
    </div>
  );
}

/** Quanto falta, num anel: o número de selos no meio, ou o presente quando há prêmio */
function Ring({ card }: { card: WalletCard }) {
  const accent = accentOnLight(card.look);
  const r = 19;
  const c = 2 * Math.PI * r;
  const part = card.ready ? 1 : card.stamps / card.goal;
  return (
    <span className="relative grid size-12 shrink-0 place-items-center">
      {!card.ready && <span className="sr-only">{card.short}</span>}
      <svg aria-hidden viewBox="0 0 44 44" className="absolute inset-0 -rotate-90">
        <circle cx="22" cy="22" r={r} fill={card.ready ? accent.fill : "var(--color-card)"} stroke="var(--color-line-2)" strokeWidth="3" />
        {part > 0 && <circle cx="22" cy="22" r={r} fill="none" stroke={accent.fill} strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${part * c} ${c}`} />}
      </svg>
      <span aria-hidden className="relative text-[11.5px] font-bold tracking-[-0.03em] tabular-nums text-ink">
        {card.ready ? <Gift className="size-[18px]" style={{ color: accent.glyph }} strokeWidth={2.3} /> : `${card.stamps}/${card.goal}`}
      </span>
    </span>
  );
}
