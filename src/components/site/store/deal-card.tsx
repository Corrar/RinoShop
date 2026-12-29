"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BadgePercent, Check, ChevronDown, ChevronRight, Plus } from "lucide-react";
import { unitPrice } from "@/lib/cart";
import { dealNames, dealNote, dealRule, type Deal, type DealAsk, type DealHint as Hint, type DealLine } from "@/lib/deal";
import { dealPicks, MAX_PICKS, pickPrice, priceNow } from "@/lib/deal-picks";
import { dealEnds } from "@/lib/deal-today";
import { money } from "@/lib/format";
import { UNIT } from "@/lib/measure";
import { cleanMultiline } from "@/lib/multiline";
import { shownPrice } from "@/lib/price-type";
import { quickAdd } from "@/lib/quick-add";
import { cn } from "@/lib/utils";
import { useStorePage } from "@/components/site/cart/cart-context";
import { cartLanded, reducedMotion } from "@/components/site/cart/fly-to-cart";
import { atServer } from "@/components/site/cart/server-clock";
import { useNow } from "@/components/site/cart/use-now";
import { ItemArt } from "@/components/site/item-art";
import { Rail } from "@/components/site/rail";
import { buttonClass } from "@/components/ui/button";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { amanha, bagGap, bagHint, buyItems, dealPrice, dealProgress, dealStands, giftItems, giftStep, glue, hoje, oneTap, slotNote, tierBar, wholeStore } from "./deal-view";
import { groupMenu } from "./menu";
import { PhotoGallery } from "./photo-gallery";
import { DealTile } from "./product-bits";
import { Sheet, SheetClose } from "./sheet";
import { CATALOG_ANCHOR, type MenuProduct } from "./types";
import { useDealBag } from "./use-deal-bag";

/* ==========================================================================
   Promoção do dia para o cliente: o cartão na página da loja, a etiqueta dos
   itens que participam e os avisos da sacola. O desconto entra sozinho: quem
   faz a conta é computeTotals (lib/cart.ts).
   ========================================================================== */

/** a janela da arte fecha (e devolve a rolagem da página) antes de rolar */
const SHEET_GONE_MS = 320;
/** arte pronta de rede social costuma ser quase quadrada; a de verdade entra quando a foto carrega */
const ART_RATIO = 1200 / 1312;

/** Rola até o primeiro item da promoção: a seção, o produto ou, na loja toda, o começo do cardápio. `gift`: até o que se leva, em "compre e leve" */
function goToItems(d: Deal, products: MenuProduct[], gift = false) {
  const mine = new Set(gift ? giftItems(d, products).map((g) => g.product) : buyItems(d, products));
  const section = groupMenu(products).sections.find((s) => s.items.some((p) => mine.has(p)));
  const first = section?.items.find((p) => mine.has(p));
  const item = Boolean(first && (gift ? d.getProductIds : d.productIds).includes(first.id));
  const whole = wholeStore(d) && !gift;
  const el = document.getElementById(whole || !section ? CATALOG_ANCHOR : item ? `p-${first!.id}` : section.id) ?? document.getElementById(CATALOG_ANCHOR);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: item ? "center" : "start" });
  if (item) {
    el.dataset.flash = "false";
    void el.offsetWidth; // reinicia a animação
    el.dataset.flash = "true";
  }
  // teclado e leitor de tela seguem de onde a página parou
  if (!whole) (item ? el : el.querySelector("li"))?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}

export function DealCards({ className }: { className?: string }) {
  const { todayDeals, laterDeals = [], tomorrowDeals = [], products, store } = useStorePage();
  const now = useNow();
  const later = (d: Deal) => laterDeals.some((x) => x.id === d.id);
  const next = (d: Deal) => tomorrowDeals.some((x) => x.id === d.id);
  /** acaba hoje, com hora: "22:00" */
  const ends = (d: Deal) => (later(d) || next(d) ? null : dealEnds(d, new Date(atServer(now, store.renderedAt)), store.tz));
  const titleId = useId();
  // a promoção fica guardada ao fechar: a janela some com animação ainda mostrando a arte
  const [view, setView] = useState<Deal | null>(null);
  const [open, setOpen] = useState(false);
  const deals = [...todayDeals, ...laterDeals, ...tomorrowDeals].filter((d) => dealStands(d, products));
  if (!deals.length) return null;
  const rail = deals.length > 1;
  const ahead = deals.filter(next).length;
  const title = !ahead ? `Promoç${rail ? "ões" : "ão"} do dia` : ahead < deals.length ? "Promoções" : `Promoç${rail ? "ões" : "ão"} de amanhã`;
  const card = (d: Deal) => (
    <DealCard
      key={d.id}
      deal={d}
      later={later(d)}
      tomorrow={next(d)}
      ends={ends(d)}
      rail={rail}
      onItems={(gift) => goToItems(d, products, gift)}
      onArt={() => {
        setView(d);
        setOpen(true);
      }}
    />
  );
  return (
    <section aria-labelledby={titleId} className={className}>
      <h2 id={titleId} className="mb-2 text-[16px] font-semibold text-ink sm:mb-2.5 sm:text-[18px]">
        {title}
      </h2>
      {rail ? (
        <Rail className="gap-2.5 pb-3 pt-0.5 [&>*]:w-[90%] [&>*]:max-w-[380px] [&>*]:shrink-0 [&>*]:snap-start">{deals.map(card)}</Rail>
      ) : (
        <div className="max-w-[520px]">{card(deals[0])}</div>
      )}
      <Sheet open={open && view !== null} onClose={() => setOpen(false)} label={view?.title} size="md" showHandle={false}>
        {view && (
          <DealArtView
            deal={view}
            later={later(view)}
            tomorrow={next(view)}
            ends={ends(view)}
            onClose={() => setOpen(false)}
            onItems={() => {
              setOpen(false);
              window.setTimeout(() => goToItems(view, products), SHEET_GONE_MS);
            }}
          />
        )}
      </Sheet>
    </section>
  );
}

const NOT_YET: ReturnType<typeof dealProgress> = { state: "idle", text: "", have: 0, need: 0, bar: null, next: null, gift: false };

function DealCard({ deal: d, later, tomorrow, ends, rail, onItems, onArt }: { deal: Deal; /** ainda começa hoje: não acompanha a sacola */ later: boolean; /** só vale amanhã: também não */ tomorrow: boolean; /** acaba hoje, a esta hora */ ends: string | null; /** ao lado de outras: todas com a mesma forma */ rail: boolean; onItems: (gift: boolean) => void; onArt: () => void }) {
  const { store } = useStorePage();
  const { lines, totals, names, buying } = useDealBag();
  const { box, ratio, broken } = useArt(d.imageUrl);
  const progress = later || tomorrow ? NOT_YET : dealProgress(d, lines, totals, buying);
  const { badge, when } = tomorrow ? amanha(d) : hoje(d, later, ends);
  const art = d.imageUrl && !broken ? d.imageUrl : null;
  // faixa deitada ocupa a largura toda, com o texto embaixo; a em pé fica ao lado do texto
  const wide = Boolean(art) && !rail && ratio > 1.55;
  const terms = art ? "" : [dealNote(d), cleanMultiline(d.description)].filter(Boolean).join(" ");
  return (
    <article
      className={cn(
        "flex gap-3 rounded-[20px] bg-card p-2.5 shadow-float sm:gap-4 sm:p-3",
        wide && "flex-col",
        progress.state === "applied" && "shadow-[0_0_0_1.5px_var(--color-mint),var(--shadow-float)]",
      )}
    >
      {art ? (
        <button
          ref={box}
          type="button"
          onClick={onArt}
          aria-haspopup="dialog"
          aria-label={`Ver a arte de ${d.title}`}
          style={{ aspectRatio: rail ? ART_RATIO : ratio }}
          className={cn("press relative block shrink-0 self-start overflow-hidden rounded-[14px] bg-sunken", wide ? "max-h-[240px] w-full" : "max-h-[260px] w-[46%] max-w-[210px]")}
        >
          {/* no trilho a moldura é igual para todas: a própria arte, desfocada, completa o que sobra */}
          {rail && <UploadedImage src={art} alt="" sizes="60vw" className="scale-125 object-cover opacity-70 blur-xl" />}
          <UploadedImage src={art} alt="" sizes={wide ? "(min-width: 640px) 520px, 100vw" : "60vw"} className="object-contain" />
        </button>
      ) : (
        <DealTile deal={d} kind={store.kind} className="w-[92px] shrink-0 self-stretch rounded-[14px] py-4 sm:w-[112px]" />
      )}
      <div className={cn("flex min-w-0 flex-1 flex-col items-start", wide ? "px-1 pb-0.5" : "py-0.5 pr-1")}>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-tight text-fg-2 sm:text-[12.5px]">
          <span className={cn("inline-flex h-5 items-center rounded-full px-2 text-[11.5px] font-semibold", tomorrow ? "bg-ink text-on-ink" : "bg-coral-soft text-coral-deep")}>{badge}</span>
          {when}
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-[15.5px] font-semibold leading-[1.2] text-ink [overflow-wrap:anywhere] sm:text-[17px]">{d.title}</h3>
        <p className="mt-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:text-[13.5px]">{glue(dealRule(d, store.kind, names))}</p>
        {terms && <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug text-fg-3 [overflow-wrap:anywhere]">{terms}</p>}
        <Progress {...progress} />
        <span aria-hidden className="min-h-2 flex-1" />
        <button type="button" onClick={() => onItems(progress.gift)} aria-label={`Ver itens de ${d.title}`} className={buttonClass(progress.state === "applied" ? "secondary" : "ink", "sm", "hit relative")}>
          Ver itens <ChevronDown className="-mr-1 size-4" aria-hidden />
        </button>
      </div>
    </article>
  );
}

/** Faixas: o caminho até a próxima */
function TierBar({ part, className }: { part: number; className?: string }) {
  return (
    <span aria-hidden className={cn("block h-1.5 overflow-hidden rounded-full bg-mint/20", className)}>
      <i className="block h-full rounded-full bg-mint transition-[width] duration-500 ease-out motion-reduce:transition-none" style={{ width: `${Math.round(part * 100)}%` }} />
    </span>
  );
}

/** Quanto falta (um risco por item, até 6, ou a barra das faixas) ou o aviso de que o desconto entrou, com o que ainda dá para ganhar */
function Progress({ state, text, have, need, bar, next }: ReturnType<typeof dealProgress>) {
  return (
    <div role="status" className="w-full">
      {state !== "idle" && (
        <p className={cn("mt-2 flex items-start gap-1.5 text-[12.5px] font-semibold leading-snug sm:text-[13px]", state === "applied" ? "text-mint" : state === "missing" ? "text-ink" : "font-medium text-fg-2")}>
          {state === "applied" && (
            <span className="mt-px grid size-4 shrink-0 place-items-center rounded-full bg-mint text-white">
              <Check className="size-2.5" strokeWidth={4} aria-hidden />
            </span>
          )}
          {glue(text)}
        </p>
      )}
      {next && <p className="mt-1 text-[12.5px] font-medium leading-snug text-fg-2 sm:text-[13px]">{glue(next)}</p>}
      {bar !== null && <TierBar part={bar} className="mt-1.5 max-w-[180px]" />}
      {state === "missing" && bar === null && need > 1 && need <= 6 && (
        <span aria-hidden className="mt-1.5 flex w-full max-w-[180px] gap-1">
          {Array.from({ length: need }, (_, i) => (
            <i key={i} className={cn("h-1 flex-1 rounded-full transition-colors", i < have ? "bg-mint" : "bg-raised")} />
          ))}
        </span>
      )}
    </div>
  );
}

function DealArtView({ deal: d, later, tomorrow, ends, onClose, onItems }: { deal: Deal; later: boolean; tomorrow: boolean; ends: string | null; onClose: () => void; onItems: () => void }) {
  const { store, products } = useStorePage();
  const { box, ratio } = useArt(d.imageUrl);
  const { badge, when } = tomorrow ? amanha(d) : hoje(d, later, ends);
  const note = dealNote(d);
  const terms = cleanMultiline(d.description);
  return (
    <div className="overflow-y-auto overscroll-contain">
      <div ref={box} className="relative bg-black">
        <div style={{ aspectRatio: ratio }} className="mx-auto max-h-[68dvh] max-w-full">
          <PhotoGallery images={d.imageUrl ? [d.imageUrl] : []} title={d.title} className="size-full" />
        </div>
        <SheetClose onClick={onClose} tone="glass" className="hit absolute! right-3 top-3" />
      </div>
      <div className="p-4 sm:p-5">
        <h3 className="text-[17px] font-semibold leading-tight text-ink [overflow-wrap:anywhere] sm:text-[19px]">{d.title}</h3>
        <p className="mt-1 text-[14px] leading-snug text-fg">{glue(dealRule(d, store.kind, dealNames(products)))}</p>
        {note && <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{note}</p>}
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{later || tomorrow || ends || !when ? [badge, when].filter(Boolean).join(" · ") : when}</p>
        {terms && <p className="mt-2 whitespace-pre-line text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{terms}</p>}
        <button type="button" onClick={onItems} className={buttonClass("ink", "md", "mt-3.5 w-full")}>
          Ver itens
        </button>
      </div>
    </div>
  );
}

/** A proporção de verdade da arte, para ela caber inteira sem faixa em volta, e se o arquivo não abriu */
function useArt(src: string | null) {
  const box = useRef<HTMLElement & HTMLButtonElement & HTMLDivElement>(null);
  const [art, setArt] = useState<{ ratio: number; broken: boolean }>({ ratio: ART_RATIO, broken: false });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const read = (img: EventTarget | null) => {
      if (!(img instanceof HTMLImageElement) || !img.complete) return;
      const ratio = img.naturalHeight ? Math.min(3, Math.max(0.5, img.naturalWidth / img.naturalHeight)) : 0;
      setArt((a) => (!ratio ? { ...a, broken: true } : Math.abs(a.ratio - ratio) < 0.01 ? a : { ratio, broken: false }));
    };
    // load e error não sobem: escuta na descida
    const on = (e: Event) => read(e.target);
    el.addEventListener("load", on, true);
    el.addEventListener("error", on, true);
    read(el.querySelector("img"));
    return () => {
      el.removeEventListener("load", on, true);
      el.removeEventListener("error", on, true);
    };
  }, [src]);
  return { box, ...art };
}

const Phrase = ({ icon: Icon, bold = false, children }: { icon: typeof Check; bold?: boolean; children: string }) => (
  <span className="flex min-w-0 flex-1 items-center gap-2 text-[13px] font-medium leading-snug text-ink">
    <Icon className="size-[18px] shrink-0 text-mint" strokeWidth={bold ? 2.6 : 2} aria-hidden />
    <span className="min-w-0 text-pretty [overflow-wrap:anywhere]">{glue(children)}</span>
  </span>
);

/**
 * Sacola: "Falta 1 de Pizza para ganhar R$ 5 OFF" e, embaixo, os itens que completam, para pôr com um toque.
 * `confirm`: depois que entra, o mesmo lugar diz quanto a pessoa economiza, e o que ainda dá para ganhar.
 */
export function DealHint({ confirm = false, className }: { confirm?: boolean; className?: string }) {
  const { store, qtyByProduct, add, openProduct } = useStorePage();
  const { deals, lines, totals, products, buying } = useDealBag();
  const won = totals.deal;
  const text = bagHint(deals, lines, totals, buying);
  if (!text && !(confirm && won)) return null;
  const gap = text ? bagGap(deals, lines, totals, buying) : null;
  // com um desconto já valendo, só o que se leva com vantagem ganha fotos: a próxima faixa é um aviso
  const items = gap && (!won || gap.gift > 0) ? dealPicks(gap, products, lines, { kind: store.kind }) : [];
  const bar = gap ? tierBar(gap.deal, lines) : null;
  const ask = text && !gap ? totals.dealAsk : null;
  return (
    <div className={cn("rounded-[14px] bg-mint-soft", className)}>
      <div role="status" className="grid grid-cols-[minmax(0,1fr)] gap-1.5 px-3 py-2.5">
        {confirm && won && (
          <Phrase icon={Check} bold>{`Você economiza ${money(won.discount)} com ${won.title}`}</Phrase>
        )}
        {text && (
          <div className="flex items-center gap-2">
            <Phrase icon={BadgePercent}>{text}</Phrase>
            {ask && <UseAsk ask={ask} />}
          </div>
        )}
        {bar !== null && <TierBar part={bar} className="ml-[26px]" />}
      </div>
      {items.length > 0 && (
        <Picks
          items={items}
          hint={gap!}
          bag={lines}
          act={(p) => {
            // com desconto de levar junto, só a escolha obrigatória abre a ficha
            const direct = gap!.gift > 0 ? oneTap(p) : quickAdd({ ...p, options: p.options.filter((g) => !g.fixed) }, { storeKind: store.kind, inCart: qtyByProduct.get(p.id) ?? 0 }) === "add";
            return {
              label: direct ? `Pôr ${p.name} na sacola` : `Escolher ${p.name}`,
              onTap: () => {
                if (!direct) return openProduct(p.id);
                // a sacola já está na tela: nada voa, ela só atualiza
                if (add(p.id, 1, "", [], undefined, true)) cartLanded();
              },
            };
          }}
        />
      )}
    </div>
  );
}

const PAY_ACT = { PIX: "Pagar no Pix", CARD: "Pagar no cartão", CASH: "Pagar em dinheiro" } as const;
/** A promoção só depende de como a pessoa paga ou recebe: um toque escolhe. Com mais de uma forma valendo, quem escolhe é ela, no pagamento */
function UseAsk({ ask }: { ask: DealAsk }) {
  const { store, setMode, setCustomer } = useStorePage();
  const pays = ask.asks.includes("payment") ? ask.deal.payWith.filter((p) => store.payments.includes(p)) : [];
  if (pays.length > 1) return null;
  const receive = ask.asks.includes("receive") ? ask.deal.receive : "";
  const label = [receive && (receive === "PICKUP" ? (store.kind === "service" ? "Atendimento no local" : "Retirar na loja") : store.kind === "service" ? "Atendimento no meu endereço" : "Pedir para entregar"), pays[0] && PAY_ACT[pays[0]]].filter(Boolean).join(" e ");
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        if (receive) setMode(receive);
        if (pays[0]) setCustomer({ payment: pays[0] });
      }}
      className={buttonClass("ink", "sm", "hit relative shrink-0")}
    >
      Usar
    </button>
  );
}

type PickAct = { label: string; onTap: () => void; /** na ficha: já escolhido para ir junto */ on?: boolean };
/** Os itens que completam a promoção, em cartões pequenos: até 3 lado a lado, mais que isso num trilho. A foto e o nome abrem a ficha (ou escolhem, em `whole`) */
export function Picks({ items, hint, bag, act, whole = false }: { items: MenuProduct[]; hint: Hint; /** a sacola (na ficha, já com o item dela): é a conta que diz por quanto cada um sai */ bag: readonly DealLine[]; act: (p: MenuProduct) => PickAct; /** o cartão inteiro é o botão de escolher */ whole?: boolean }) {
  const { deals, openProduct } = useStorePage();
  const cards = items.map((p) => {
    const price = dealPrice(p, deals) ?? shownPrice(p);
    const was = priceNow(p);
    const now = hint.gift > 0 ? pickPrice(hint, p, bag) : was;
    const { label, onTap, on } = act(p);
    return (
      <li key={p.id} className={cn("relative flex min-w-0 flex-col rounded-[10px] bg-card p-1.5 transition-shadow", on && "shadow-[0_0_0_1.5px_var(--color-mint)]")}>
        {/* a foto e o nome são um botão só, por baixo do "+" */}
        <button type="button" onClick={whole ? onTap : () => openProduct(p.id)} tabIndex={whole ? -1 : undefined} className="press flex min-w-0 flex-1 flex-col text-left">
          <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} rounded="rounded-[7px]" sizes="140px" className="h-[70px] w-full" />
          <span className="mt-1.5 line-clamp-3 text-[12px] leading-[1.25] text-ink [overflow-wrap:anywhere] sm:text-[12.5px]">{glue(p.name)}</span>
          <span className="mt-auto pt-0.5 text-[12px] leading-[1.25] text-fg-2 sm:text-[12.5px]">
            {(price.priceType === "FROM" || price.max) && <span className="block text-[11px]">a partir de</span>}
            {now < was ? (
              <>
                <span className="sr-only">{price.priceType === "FROM" ? "" : "de "}</span>
                <s className="block text-[11px] tabular-nums text-fg-2">{money(was)}</s>
                <span className="sr-only">por </span>
                <b className="font-semibold tabular-nums text-mint">{now > 0 ? money(now) : "Grátis"}</b>
              </>
            ) : (
              <b className="font-semibold tabular-nums text-ink">{money(unitPrice(price))}</b>
            )}
            {price.unit && ` ${UNIT[price.unit].price}`}
          </span>
        </button>
        <button type="button" onClick={onTap} aria-label={label} aria-pressed={on} className="absolute right-0 top-[39px] grid size-11 place-items-center">
          <span className={cn("grid size-7 place-items-center rounded-full shadow-[0_2px_8px_rgb(30_28_24/.16)] transition-[transform,background-color] active:scale-90", on ? "bg-mint text-white" : "bg-ink text-on-ink")}>
            {on ? <Check className="size-4" strokeWidth={3} aria-hidden /> : <Plus className="size-4" strokeWidth={2.4} aria-hidden />}
          </span>
        </button>
      </li>
    );
  });
  if (items.length <= MAX_PICKS) return <ul className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-1.5 px-1.5 pb-1.5">{cards}</ul>;
  return (
    <div data-picks>
      <Rail className="mx-0! scroll-px-1.5! gap-1.5 -mt-0.5 rounded-b-[14px] px-1.5! pb-1.5 pt-0.5 [&>ul]:flex [&>ul]:gap-1.5 [&_li]:snap-start">
        <ul className="[&>li]:w-[97px] [&>li]:shrink-0 sm:[&>li]:w-[112px]">{cards}</ul>
      </Rail>
    </div>
  );
}

/** Ficha do item da compra: o que dá para levar junto. Escolher aqui já põe os dois na sacola; com escolha obrigatória, a ficha dele abre em seguida */
export function GiftBlock({ step, items, bag, on, onToggle, className }: { step: Hint; items: MenuProduct[]; bag: readonly DealLine[]; on: string[]; onToggle: (id: string) => void; className?: string }) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={cn("rounded-[14px] bg-mint-soft", className)}>
      <h3 id={titleId} className="flex px-3 py-2.5">
        <Phrase icon={BadgePercent}>{step.text}</Phrase>
      </h3>
      <Picks items={items} hint={step} bag={bag} whole act={(p) => ({ label: `Levar ${p.name} junto`, on: on.includes(p.id), onTap: () => onToggle(p.id) })} />
    </section>
  );
}

/** Em cima da barra "Ver sacola": a compra está feita, falta escolher o que se leva. O toque abre a sacola, com as opções */
export function GiftBar() {
  // a barra existe em toda loja: sem promoção valendo, nem olha a sacola
  return useStorePage().deals?.length ? <GiftNudge /> : null;
}
function GiftNudge() {
  const { openCart } = useStorePage();
  const { deals, lines, totals, products, buying } = useDealBag();
  const step = giftStep(deals, lines, totals, buying);
  if (!step || !dealPicks(step, products, lines, { kind: buying.kind }).length) return null;
  return (
    <button
      type="button"
      data-bag-gift
      onClick={openCart}
      className="press mx-auto mb-2 flex min-h-11 w-full max-w-[560px] items-center gap-2 rounded-[14px] bg-mint-soft px-3 py-1.5 text-left text-[13px] font-semibold leading-snug text-ink md:shadow-pop"
    >
      <BadgePercent className="size-[18px] shrink-0 text-mint" aria-hidden />
      <span className="line-clamp-2 min-w-0 flex-1 [overflow-wrap:anywhere]">{glue(step.text)}</span>
      <ChevronRight className="size-4 shrink-0 text-mint" strokeWidth={2.4} aria-hidden />
    </button>
  );
}

/** Sacola, perto do dia e da hora: o pedido marcado para quando a promoção não vale */
export function DealSlotNote() {
  const { todayDeals, deals, lines, totals } = useStorePage();
  const text = slotNote(todayDeals, deals, lines, totals.dealFee);
  if (!text) return null;
  return (
    <p role="status" className="mt-3 flex items-start gap-2 rounded-[14px] bg-amber-soft px-3 py-2.5 text-[13px] leading-snug text-fg">
      <BadgePercent className="mt-px size-4 shrink-0 text-amber-deep" strokeWidth={2.2} aria-hidden />
      {text}
    </p>
  );
}
