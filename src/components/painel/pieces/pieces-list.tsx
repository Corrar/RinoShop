"use client";

import Link from "next/link";
import { Fragment, startTransition, useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Ellipsis, Loader2, Plus, Search, Shirt, X } from "lucide-react";
import { toggleProductAvailable } from "@/app/painel/produtos/actions";
import { sellPiece, undoPiece } from "@/app/painel/produtos/piece-actions";
import { useLocalStore } from "@/components/site/cart/local-store";
import { PieceArt } from "@/components/site/piece-art";
import { GlassTabs } from "@/components/ui/glass";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, line } from "../addons/window";
import { piecesWaiting, storeOf } from "../pecas/saved";
import { listStore, waitingText } from "../photo/saved";
import { SURFACE } from "../surface";
import { TABS, countTabs, filterPieces, soldNow, tapOf, uncounted, unitsOf, unitsText, type Notice, type PieceRow, type PieceTab } from "./list";
import { MoreSheet, RestockSheet, SellSheet } from "./sheets";
import { useSales } from "./use-sales";

const NEW_HREF = "/painel/produtos/pecas";
/** linhas por vez: 300 peças de uma vez travam o celular simples */
const STEP = 40;

type Open = { kind: "sell" | "restock"; id: string } | { kind: "more" } | null;

export function PiecesList({ pieces, tab: first, search, toCount, notice, full, photo, storeSlug, asks }: { pieces: PieceRow[]; tab: PieceTab; /** busca que veio no endereço */ search: string; /** veio do aviso da revisão: só as que faltam contar */ toCount: boolean; notice: Notice | null; /** chegou ao limite do plano */ full: boolean; photo: boolean; storeSlug: string; /** produtos sob consulta: o cliente pergunta no WhatsApp */ asks: boolean }) {
  const [tab, setTab] = useState(first);
  const [q, setQ] = useState(search);
  const [counting, setCounting] = useState(toCount);
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<Open>(null);
  const { list, busy, lock, held, move, take } = useSales(pieces, { sell: sellPiece, undo: undoPiece, onDone: () => setOpen(null) });

  const counts = useMemo(() => countTabs(list), [list]);
  const missing = useMemo(() => (counting ? uncounted(list) : []), [counting, list]);
  // contou a última: a lista volta inteira
  const only = missing.length > 0 && !q.trim();
  const shown = useMemo(() => (only ? missing : filterPieces(list, tab, q)), [only, missing, list, tab, q]);
  const piece = open && "id" in open ? list.find((p) => p.id === open.id) : undefined;

  const tapSell = (p: PieceRow) => {
    if (held(p.id)) return;
    const t = tapOf(p);
    if (t.go === "sell") void take(p, t.key);
    else setOpen({ kind: t.go === "ask" ? "restock" : "sell", id: p.id });
  };
  const back = async (p: PieceRow) => {
    if (held(p.id)) return;
    lock(p.id, true);
    await runAction(() => toggleProductAvailable(p.id, true));
    lock(p.id, false);
  };
  const pickTab = (t: string) => {
    setTab(t as PieceTab);
    setLimit(STEP);
    // abrir uma peça e voltar cai na mesma aba
    window.history.replaceState(window.history.state, "", t === "venda" ? "/painel/produtos" : `/painel/produtos?filtro=${t}`);
  };

  const showAll = () => {
    setCounting(false);
    window.history.replaceState(window.history.state, "", "/painel/produtos");
  };

  const more = (
    <button type="button" aria-label="Mais opções" onClick={() => setOpen({ kind: "more" })} className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-[.97] motion-reduce:transition-none sm:size-12">
      <Ellipsis className="size-5" />
    </button>
  );
  const sheets = (
    <>
      {open?.kind === "more" && <MoreSheet empty={!list.length} full={full} photo={photo} onClose={() => setOpen(null)} />}
      {open?.kind === "sell" && piece && <SellSheet piece={piece} busy={busy.has(piece.id)} onPick={(key) => void take(piece, key)} onCount={() => setOpen({ kind: "restock", id: piece.id })} onClose={() => setOpen(null)} />}
      {open?.kind === "restock" && piece && (
        <RestockSheet
          key={piece.id}
          piece={piece}
          onClose={() => setOpen(null)}
          onDone={(now) => {
            move(piece.id, now);
            setOpen(null);
          }}
        />
      )}
    </>
  );

  if (!pieces.length)
    return (
      <>
        <Header>{more}</Header>
        <EmptyShelf storeSlug={storeSlug} asks={asks} />
        {sheets}
      </>
    );

  return (
    <>
      <Header>
        {more}
        {!full && (
          <Link href={NEW_HREF} className={cn(dark, "max-sm:h-11 max-sm:px-4")}>
            <Plus /> Novas peças
          </Link>
        )}
      </Header>
      {!only && <OneNotice notice={notice} storeSlug={storeSlug} />}
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <SearchBox
          first={search}
          onSearch={(text) => {
            setQ(text);
            setLimit(STEP);
          }}
        />
        {only && (
          <button type="button" onClick={showAll} className="inline-flex h-11 items-center gap-2 justify-self-start rounded-full bg-sunken px-4 text-[14.5px] font-semibold text-ink [&_svg]:size-4">
            Sem quantidade {missing.length} <X aria-label="Mostrar todas" />
          </button>
        )}
        {!q.trim() && !only && <GlassTabs label="Mostrar" value={tab} onSelect={pickTab} fill items={TABS.map((t) => ({ ...t, count: counts[t.key] }))} />}
      </div>

      {shown.length ? (
        <ul className={cn(SURFACE, "divide-y divide-line px-3 sm:px-5")}>
          {shown.slice(0, limit).map((p, i) => (
            <Row key={p.id} piece={p} first={i < 6} busy={busy.has(p.id)} count={only} onSell={() => tapSell(p)} onRestock={() => setOpen({ kind: "restock", id: p.id })} onBack={() => void back(p)} />
          ))}
        </ul>
      ) : (
        <p className={cn(SURFACE, "px-6 py-10 text-center text-[15px] text-fg-2")}>
          {q.trim() ? `Nenhuma peça com “${q.trim()}”.` : tab === "venda" ? "Nenhuma peça à venda agora." : tab === "acabando" ? "Nenhuma peça na última unidade." : "Nenhuma peça vendida por inteiro."}
        </p>
      )}
      {shown.length > limit && <MoreRows key={limit} onMore={() => setLimit((n) => n + STEP)} />}
      {sheets}
    </>
  );
}

/** O campo responde na hora, e a lista filtra logo atrás: com 300 peças, uma letra não espera a outra */
function SearchBox({ first, onSearch }: { first: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(first);
  const field = useRef<HTMLInputElement>(null);
  const type = (v: string) => {
    setText(v);
    startTransition(() => onSearch(v));
  };
  return (
    <div role="search" className="relative">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
      <input
        ref={field}
        type="search"
        value={text}
        onChange={(e) => type(e.target.value)}
        placeholder="Buscar peça"
        aria-label="Buscar peça"
        autoComplete="off"
        enterKeyHint="search"
        className="h-12 w-full rounded-full bg-card pl-11 pr-12 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button type="button" onClick={() => (type(""), field.current?.focus())} aria-label="Limpar busca" className="absolute right-0.5 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-2 hover:text-ink">
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}

const Header = ({ children }: { children?: React.ReactNode }) => (
  <header className="flex items-center gap-2.5">
    <h1 className="min-w-0 flex-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Peças</h1>
    {children}
  </header>
);

const waitingPieces = (n: number) => (n === 1 ? "1 peça esperando você" : `${n} peças esperando você`);
/** peças escolhidas em "Novas peças" que ainda não foram para a loja (ficam no aparelho) */
const useWaiting = (storeSlug: string) => (useLocalStore(storeOf(storeSlug)) ? piecesWaiting(storeSlug) : 0);

/** Loja sem peças: um começo só, que vira "Continuar" para quem parou no meio */
function EmptyShelf({ storeSlug, asks }: { storeSlug: string; asks: boolean }) {
  const left = useWaiting(storeSlug);
  const read = waitingText(useLocalStore(listStore(storeSlug)));
  const go = left
    ? { title: waitingPieces(left), text: "Falta completar e publicar.", href: NEW_HREF, label: "Continuar" }
    : read
      ? { title: read, text: "Falta conferir e colocar na loja.", href: "/painel/produtos/foto", label: "Continuar" }
      : { title: "Coloque suas peças na loja", text: asks ? "Se quiser, mostre algumas. O cliente continua perguntando no WhatsApp." : "Escolha várias fotos de uma vez. Cada foto vira uma peça.", href: NEW_HREF, label: "Novas peças" };
  return (
    <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
      <span className="grid size-14 place-items-center rounded-full bg-sunken text-ink">
        <Shirt className="size-6" aria-hidden />
      </span>
      <h2 className="mt-3 text-balance text-[22px] font-semibold tracking-[-0.02em] text-ink">{go.title}</h2>
      <p className="max-w-sm text-balance text-[14.5px] leading-snug text-fg-2">{go.text}</p>
      <Link href={go.href} className={cn(dark, "mt-4")}>
        {!left && !read && <Plus />} {go.label}
      </Link>
    </section>
  );
}

/** Um aviso só. O que ficou pela metade no aparelho (lista lida da foto, peças novas) passa na frente, menos do que trava a venda */
function OneNotice({ notice, storeSlug }: { notice: Notice | null; storeSlug: string }) {
  const waiting = waitingText(useLocalStore(listStore(storeSlug)));
  const left = useWaiting(storeSlug);
  const mine = waiting
    ? { title: waiting, text: "Falta conferir e colocar na loja.", href: "/painel/produtos/foto" }
    : left
      ? { title: waitingPieces(left), text: "Falta completar e publicar.", href: NEW_HREF }
      : null;
  const n = notice?.key === "stuck" ? notice : (mine ?? notice);
  if (!n) return null;
  const inside = (
    <>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
        <b className="text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{n.title}</b>
        <span className="text-[13px] text-fg-2">{n.text}</span>
      </span>
      {n.href && <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />}
    </>
  );
  const box = cn(SURFACE, "flex min-h-14 items-center gap-3 px-5 py-3.5");
  return n.href ? (
    <Link href={n.href} className={cn(box, "transition-transform active:scale-[.99] motion-reduce:transition-none")}>
      {inside}
    </Link>
  ) : (
    <div className={box}>{inside}</div>
  );
}

const pill = "inline-flex h-11 shrink-0 items-center justify-center rounded-full px-4 text-[14px] font-semibold transition-transform active:scale-[.97] disabled:opacity-60 motion-reduce:transition-none";
function Row({ piece: p, first, busy, count, onSell, onRestock, onBack }: { piece: PieceRow; first: boolean; busy: boolean; /** falta dizer quantas tem */ count: boolean; onSell: () => void; onRestock: () => void; onBack: () => void }) {
  const out = soldNow(p);
  const units = unitsOf(p);
  const one = units.length ? "" : unitsText(p);
  // fora de venda por escolha da loja, ainda com unidade
  const paused = out && (p.stock === null || p.stock > 0);
  const act = out ? (paused ? { text: "Voltar à venda", run: onBack } : { text: "Repor", run: onRestock }) : p.kind === "none" ? null : { text: count ? "Contar" : "Vendi", run: onSell };
  return (
    <li className="flex items-center gap-3 py-3">
      <Link href={`/painel/produtos/${p.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <PieceArt add name="" imageUrl={p.imageUrl} emoji={p.emoji} dim={out} priority={first} sizes="60px" rounded="rounded-[14px]" className="h-[76px] w-[60px] shrink-0" />
        <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
          <b className="line-clamp-2 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{p.name}</b>
          <span className="text-[14px] tabular-nums text-fg">
            {p.price}
            {p.old && <s className="ml-1.5 text-[12.5px] text-fg-3">{p.old}</s>}
          </span>
          {(units.length > 0 || one) && (
            <span className="line-clamp-2 text-[13px] tabular-nums text-fg-2">
              {one}
              {units.map((u, i) => (
                <Fragment key={u.name}>
                  {i > 0 && " · "}
                  <span className="whitespace-nowrap">
                    <b className="font-semibold text-ink">{u.name}</b>
                    {u.n > 1 && ` (${u.n})`}
                  </span>
                </Fragment>
              ))}
            </span>
          )}
        </span>
      </Link>
      {act && (
        <button type="button" onClick={act.run} disabled={busy} aria-label={`${act.text}: ${p.name}`} className={cn(pill, out ? "border-[1.5px] border-line-2 text-ink" : "min-w-[76px] bg-sunken text-ink")}>
          {busy ? <Loader2 className="size-[18px] animate-spin" aria-hidden /> : act.text}
        </button>
      )}
    </li>
  );
}

/** Chegando ao fim, entram mais. O botão serve para quem navega pelo teclado */
function MoreRows({ onMore }: { onMore: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((list) => list.some((e) => e.isIntersecting) && onMore(), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
    // uma vez por leva: a chave troca com o limite
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <button ref={ref} type="button" onClick={onMore} className={cn(line, "justify-self-center")}>
      Mostrar mais
    </button>
  );
}
