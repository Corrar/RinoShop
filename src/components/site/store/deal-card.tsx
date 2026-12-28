"use client";

import { useEffect, useId, useRef, useState } from "react";
import { BadgePercent, Check, ChevronDown, Plus } from "lucide-react";
import { unitPrice } from "@/lib/cart";
import { dealNote, dealRule, type Deal } from "@/lib/deal";
import { dealPicks } from "@/lib/deal-picks";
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
import { bagGap, bagHint, dealFor, dealPrice, dealProgress, glue, hoje, slotNote, wholeStore } from "./deal-view";
import { groupMenu } from "./menu";
import { PhotoGallery } from "./photo-gallery";
import { DealTile } from "./product-bits";
import { Sheet, SheetClose } from "./sheet";
import { CATALOG_ANCHOR, type MenuProduct } from "./types";

/* ==========================================================================
   Promoção do dia para o cliente: o cartão na página da loja, a etiqueta dos
   itens que participam e os avisos da sacola. O desconto entra sozinho: quem
   faz a conta é computeTotals (lib/cart.ts).
   ========================================================================== */

/** a janela da arte fecha (e devolve a rolagem da página) antes de rolar */
const SHEET_GONE_MS = 320;
/** arte pronta de rede social costuma ser quase quadrada; a de verdade entra quando a foto carrega */
const ART_RATIO = 1200 / 1312;

/** Rola até o primeiro item da promoção: a seção, o produto ou, na loja toda, o começo do cardápio */
function goToItems(d: Deal, products: MenuProduct[]) {
  const section = groupMenu(products).sections.find((s) => s.items.some((p) => dealFor(p, [d])));
  const first = section?.items.find((p) => dealFor(p, [d]));
  const item = Boolean(first && d.productIds.includes(first.id));
  const el = document.getElementById(wholeStore(d) || !section ? CATALOG_ANCHOR : item ? `p-${first!.id}` : section.id) ?? document.getElementById(CATALOG_ANCHOR);
  if (!el) return;
  el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: item ? "center" : "start" });
  if (item) {
    el.dataset.flash = "false";
    void el.offsetWidth; // reinicia a animação
    el.dataset.flash = "true";
  }
  // teclado e leitor de tela seguem de onde a página parou
  if (!wholeStore(d)) (item ? el : el.querySelector("li"))?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
}

export function DealCards({ className }: { className?: string }) {
  const { todayDeals, laterDeals = [], products, store } = useStorePage();
  const now = useNow();
  const later = (d: Deal) => laterDeals.some((x) => x.id === d.id);
  /** acaba hoje, com hora: "22:00" */
  const ends = (d: Deal) => (later(d) ? null : dealEnds(d, new Date(atServer(now, store.renderedAt)), store.tz));
  const titleId = useId();
  // a promoção fica guardada ao fechar: a janela some com animação ainda mostrando a arte
  const [view, setView] = useState<Deal | null>(null);
  const [open, setOpen] = useState(false);
  const deals = [...todayDeals, ...laterDeals].filter((d) => products.some((p) => dealFor(p, [d])));
  if (!deals.length) return null;
  const rail = deals.length > 1;
  const card = (d: Deal) => (
    <DealCard
      key={d.id}
      deal={d}
      later={later(d)}
      ends={ends(d)}
      rail={rail}
      onItems={() => goToItems(d, products)}
      onArt={() => {
        setView(d);
        setOpen(true);
      }}
    />
  );
  return (
    <section aria-labelledby={titleId} className={className}>
      <h2 id={titleId} className="mb-2 text-[16px] font-semibold text-ink sm:mb-2.5 sm:text-[18px]">
        {rail ? "Promoções do dia" : "Promoção do dia"}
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

const NOT_YET: ReturnType<typeof dealProgress> = { state: "idle", text: "", have: 0, need: 0 };

function DealCard({ deal: d, later, ends, rail, onItems, onArt }: { deal: Deal; /** ainda começa hoje: não acompanha a sacola */ later: boolean; /** acaba hoje, a esta hora */ ends: string | null; /** ao lado de outras: todas com a mesma forma */ rail: boolean; onItems: () => void; onArt: () => void }) {
  const { lines, totals, mode, store } = useStorePage();
  const { box, ratio, broken } = useArt(d.imageUrl);
  const progress = later ? NOT_YET : dealProgress(d, lines, totals, { mode, kind: store.kind });
  const { badge, when } = hoje(d, later, ends);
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
          <span className="inline-flex h-5 items-center rounded-full bg-coral-soft px-2 text-[11.5px] font-semibold text-coral-deep">{badge}</span>
          {when}
        </p>
        <h3 className="mt-1.5 line-clamp-2 text-[15.5px] font-semibold leading-[1.2] text-ink [overflow-wrap:anywhere] sm:text-[17px]">{d.title}</h3>
        <p className="mt-1 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere] sm:text-[13.5px]">{glue(dealRule(d, store.kind))}</p>
        {terms && <p className="mt-1 line-clamp-3 text-[12.5px] leading-snug text-fg-3 [overflow-wrap:anywhere]">{terms}</p>}
        <Progress {...progress} />
        <span aria-hidden className="min-h-2 flex-1" />
        <button type="button" onClick={onItems} aria-label={`Ver itens de ${d.title}`} className={buttonClass(progress.state === "applied" ? "secondary" : "ink", "sm", "hit relative")}>
          Ver itens <ChevronDown className="-mr-1 size-4" aria-hidden />
        </button>
      </div>
    </article>
  );
}

/** Quanto falta (um risco por item, até 6) ou o aviso de que o desconto entrou */
function Progress({ state, text, have, need }: ReturnType<typeof dealProgress>) {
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
      {state === "missing" && need <= 6 && (
        <span aria-hidden className="mt-1.5 flex w-full max-w-[180px] gap-1">
          {Array.from({ length: need }, (_, i) => (
            <i key={i} className={cn("h-1 flex-1 rounded-full transition-colors", i < have ? "bg-mint" : "bg-raised")} />
          ))}
        </span>
      )}
    </div>
  );
}

function DealArtView({ deal: d, later, ends, onClose, onItems }: { deal: Deal; later: boolean; ends: string | null; onClose: () => void; onItems: () => void }) {
  const { store } = useStorePage();
  const { box, ratio } = useArt(d.imageUrl);
  const { badge, when } = hoje(d, later, ends);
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
        <p className="mt-1 text-[14px] leading-snug text-fg">{glue(dealRule(d, store.kind))}</p>
        {note && <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{note}</p>}
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">{later || ends || !when ? [badge, when].filter(Boolean).join(" · ") : when}</p>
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

/**
 * Sacola: "Falta 1 de Pizza para ganhar R$ 5 OFF" e, embaixo, até 3 itens que completam, para pôr com um toque.
 * `confirm`: depois que entra, o mesmo lugar diz quanto a pessoa economiza. `picks`: false = só a frase
 */
export function DealHint({ confirm = false, picks = true, className }: { confirm?: boolean; picks?: boolean; className?: string }) {
  const { deals, lines, totals, mode, store, products } = useStorePage();
  const buying = { mode, kind: store.kind };
  const won = confirm ? totals.deal : null;
  const text = won ? `Você economiza ${money(won.discount)} com ${won.title}` : bagHint(deals, lines, totals, buying);
  if (!text) return null;
  const gap = won || !picks ? null : bagGap(deals, lines, totals, buying);
  const items = gap ? dealPicks(gap, products, lines, { kind: store.kind }) : [];
  const Icon = won ? Check : BadgePercent;
  return (
    <div className={cn("rounded-[14px] bg-mint-soft", className)}>
      <p role="status" className="flex items-center gap-2 px-3 py-2.5 text-[13px] font-medium leading-snug text-ink">
        <Icon className="size-[18px] shrink-0 text-mint" strokeWidth={won ? 2.6 : 2} aria-hidden />
        <span className="min-w-0 text-pretty [overflow-wrap:anywhere]">{glue(text)}</span>
      </p>
      {items.length > 0 && <Picks items={items} />}
    </div>
  );
}

/** Os itens que completam a promoção: tocar na foto abre a ficha, o "+" põe 1 na sacola (com escolha a fazer, abre a ficha) */
function Picks({ items }: { items: MenuProduct[] }) {
  const { deals, store, qtyByProduct, add, openProduct } = useStorePage();
  return (
    <ul className="grid grid-cols-[repeat(3,minmax(0,1fr))] gap-1.5 px-1.5 pb-1.5">
      {items.map((p) => {
        const price = dealPrice(p, deals) ?? shownPrice(p);
        const direct = quickAdd({ ...p, options: p.options.filter((g) => !g.fixed) }, { storeKind: store.kind, inCart: qtyByProduct.get(p.id) ?? 0 }) === "add";
        const put = () => {
          if (!direct) return openProduct(p.id);
          // a sacola já está na tela: nada voa, ela só atualiza
          if (add(p.id, 1, "", [], undefined, true)) cartLanded();
        };
        return (
          <li key={p.id} className="relative flex min-w-0 flex-col rounded-[10px] bg-card p-1.5">
            {/* a foto e o nome são um botão só, por baixo do "+" */}
            <button type="button" onClick={() => openProduct(p.id)} className="press flex min-w-0 flex-1 flex-col text-left">
              <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} rounded="rounded-[7px]" sizes="140px" className="h-[70px] w-full" />
              <span className="mt-1.5 line-clamp-2 text-[12px] leading-[1.25] text-ink [overflow-wrap:anywhere] sm:text-[12.5px]">{p.name}</span>
              <span className="mt-auto pt-0.5 text-[12px] leading-[1.25] text-fg-2 sm:text-[12.5px]">
                {(price.priceType === "FROM" || price.max) && <span className="block text-[11px]">a partir de</span>}
                <b className="font-semibold tabular-nums text-ink">{money(unitPrice(price))}</b>
                {price.unit && ` ${UNIT[price.unit].price}`}
              </span>
            </button>
            <button
              type="button"
              onClick={put}
              aria-label={direct ? `Pôr ${p.name} na sacola` : `Escolher ${p.name}`}
              className="absolute right-0 top-[39px] grid size-11 place-items-center"
            >
              <span className="grid size-7 place-items-center rounded-full bg-ink text-on-ink shadow-[0_2px_8px_rgb(30_28_24/.16)] transition-transform active:scale-90">
                <Plus className="size-4" strokeWidth={2.4} aria-hidden />
              </span>
            </button>
          </li>
        );
      })}
    </ul>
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
