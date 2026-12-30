"use client";

import Link from "next/link";
import { Fragment, startTransition, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from "react";
import { Ellipsis, Loader2, Plus, Search, Shirt, X } from "lucide-react";
import { toggleProductAvailable } from "@/app/painel/produtos/actions";
import { sellPiece, undoPiece } from "@/app/painel/produtos/piece-actions";
import { useLocalStore } from "@/components/site/cart/local-store";
import { PieceArt } from "@/components/site/piece-art";
import { GlassTabs } from "@/components/ui/glass";
import type { MovesDone, NextStep } from "@/lib/piece-agent/types";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { dark, line } from "../addons/window";
import { listStore, waitingText } from "../photo/saved";
import { SURFACE } from "../surface";
import { HelperCard } from "./helper/helper-card";
import { AutoSheet, StaleSheet, type Auto } from "./helper/price-sheets";
import { SayCard, Unclear, sayAloud } from "./helper/say-card";
import { useSay } from "./helper/use-say";
import { enterDoes, type Quiet, type Start } from "./helper/view";
import { useWaiting, waitingPieces } from "./helper/waiting";
import { TABS, countTabs, filterPieces, soldNow, tapOf, uncounted, unitsOf, unitsText, type Notice, type PieceRow, type PieceTab } from "./list";
import { MoreSheet, RestockSheet, SellSheet } from "./sheets";
import { useSales } from "./use-sales";

const NEW_HREF = "/painel/produtos/pecas";
/** linhas por vez: 300 peças de uma vez travam o celular simples */
const STEP = 40;
/** uma frase com várias mudanças cabe folgada */
const MAX_TEXT = 200;

type Open = { kind: "sell" | "restock"; id: string } | { kind: "more" | "stale" | "auto" } | null;

export function PiecesList({ pieces, tab: first, start, search, toCount, notice, steps, quiet, auto: saved, full, photo, storeSlug, asks, canRead }: { pieces: PieceRow[]; tab: PieceTab; /** a folha que o endereço pediu: abre junto com a página */ start?: Start; /** busca que veio no endereço */ search: string; /** veio do aviso da revisão: só as que faltam contar */ toCount: boolean; notice: Notice | null; /** o que fazer agora, do mais importante para o menos */ steps: NextStep[]; /** as paradas, para "Baixar o preço" */ quiet: Quiet[]; auto: Auto; /** chegou ao limite do plano */ full: boolean; photo: boolean; storeSlug: string; /** produtos sob consulta: o cliente pergunta no WhatsApp */ asks: boolean; /** a leitura da frase difícil está ligada */ canRead: boolean }) {
  const [tab, setTab] = useState(first);
  const [q, setQ] = useState(search);
  const [counting, setCounting] = useState(toCount);
  const [limit, setLimit] = useState(STEP);
  const [open, setOpen] = useState<Open>(null);
  useEffect(() => {
    if (!start) return;
    // recarregar não abre de novo. A janela entra no histórico: o endereço muda antes dela
    window.history.replaceState(window.history.state, "", first === "venda" ? "/painel/produtos" : `/painel/produtos?filtro=${first}`);
    const t = requestAnimationFrame(() => setOpen(start));
    return () => cancelAnimationFrame(t);
    // só na chegada
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // ligou ou desligou aqui: vale já, sem esperar a página nova
  const [turned, setTurned] = useState<Pick<Auto, "on" | "pct"> | null>(null);
  const auto = { ...saved, ...turned };
  const { list, busy, lock, held, move, take, settle } = useSales(pieces, { sell: sellPiece, undo: undoPiece, onDone: () => setOpen(null) });
  const field = useRef<SearchField>(null);
  const cardBox = useRef<HTMLElement>(null);
  const moved = (done: MovesDone["done"]) => done.forEach((d) => move(d.id, d));
  const say = useSay({
    q,
    list,
    canRead,
    onDone: moved,
    onApplied: (text) => {
      // o cartão some e as linhas sobem: o segundo toque cairia no "Vendi" de outra peça
      settle();
      field.current?.clear(text);
    },
  });
  const card = say.said.kind === "moves" ? say.said : null;

  const counts = useMemo(() => countTabs(list), [list]);
  const missing = useMemo(() => (counting ? uncounted(list) : []), [counting, list]);
  // contou a última: a lista volta inteira
  const only = missing.length > 0 && !q.trim();
  const off = say.asking === "off";
  const shown = useMemo(() => {
    const found = only ? missing : filterPieces(list, tab, q);
    // "Use Vendi ou Repor na peça": sem ninguém com a frase no nome, a lista volta para a pessoa achar a peça
    return off && !found.length ? filterPieces(list, tab, "") : found;
  }, [only, missing, list, tab, q, off]);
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

  const goTo = (step: NextStep) => {
    if (!("open" in step.go)) return;
    if (step.go.open === "restock") return setOpen({ kind: "restock", id: step.go.id });
    if (step.go.open !== "count") return setOpen({ kind: step.go.open });
    setTab("venda");
    setLimit(STEP);
    setCounting(true);
    window.history.replaceState(window.history.state, "", "/painel/produtos?filtro=semquantidade");
  };

  const more = (
    <button type="button" aria-label="Mais opções" onClick={() => setOpen({ kind: "more" })} className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-ink shadow-float transition-transform active:scale-[.97] motion-reduce:transition-none sm:size-12">
      <Ellipsis className="size-5" />
    </button>
  );
  const sheets = (
    <>
      {open?.kind === "more" && <MoreSheet empty={!list.length} full={full} photo={photo} onAuto={auto.on ? () => setOpen({ kind: "auto" }) : undefined} onClose={() => setOpen(null)} />}
      {open?.kind === "stale" && <StaleSheet quiet={quiet} rows={list} auto={auto} onAuto={setTurned} onDone={moved} onClose={() => setOpen(null)} />}
      {open?.kind === "auto" && <AutoSheet auto={auto} rows={list} onAuto={setTurned} onClose={() => setOpen(null)} />}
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
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <SearchBox
          ref={field}
          first={search}
          onEnter={(text) => {
            // o cartão ainda é o da letra anterior
            if (text !== q) return;
            const go = enterDoes(say.said);
            // o foco sai do campo, e o teclado do celular fecha: a pessoa vê o cartão e toca em Confirmar
            if (go === "next") cardBox.current?.querySelector<HTMLElement>("[data-next]")?.focus();
            else if (go === "ask") void say.understand();
          }}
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
        {/* embaixo do campo: ele não sai do lugar quando a pessoa começa a escrever e a sugestão espera */}
        {!q.trim() && !only && (
          <div className="empty:hidden lg:order-last lg:col-span-full">
            <HelperCard notice={notice} steps={steps} rows={list} storeSlug={storeSlug} onGo={goTo} onHide={() => field.current?.rest()} />
          </div>
        )}
        {!q.trim() && !only && !card && <GlassTabs label="Mostrar" value={tab} onSelect={pickTab} fill items={TABS.map((t) => ({ ...t, count: counts[t.key] }))} />}
      </div>

      <p aria-live="polite" className="sr-only">
        {sayAloud(say.said, list, say.errors, say.notes, say.asking)}
      </p>
      {card && (
        <SayCard
          box={cardBox}
          said={card}
          rows={list}
          errors={say.errors}
          notes={say.notes}
          rest={say.rest}
          busy={say.busy}
          onConfirm={() => {
            field.current?.rest();
            void say.confirm();
          }}
          onPick={say.pick}
          onClose={() => {
            say.drop();
            field.current?.rest();
          }}
        />
      )}
      {say.said.kind === "unclear" && <Unclear now={say.asking} notes={say.notes} onCount={(id) => setOpen({ kind: "restock", id })} onAsk={() => void say.understand()} onCancel={say.cancel} />}

      {card || (say.said.kind === "unclear" && !shown.length) ? null : shown.length ? (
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
      {!card && shown.length > limit && <MoreRows key={limit} onMore={() => setLimit((n) => n + STEP)} />}
      {sheets}
    </>
  );
}

type SearchField = { /** esvazia, se ainda tiver este texto: a pessoa pode já estar escrevendo outra coisa */ clear: (text: string) => void; /** tira o foco do botão que sumiu, sem abrir o teclado */ rest: () => void };
/** O campo responde na hora, e a lista filtra logo atrás: com 300 peças, uma letra não espera a outra */
function SearchBox({ ref, first, onSearch, onEnter }: { ref: Ref<SearchField>; first: string; onSearch: (text: string) => void; onEnter: (text: string) => void }) {
  const [text, setText] = useState(first);
  const field = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const type = (v: string) => {
    setText(v);
    startTransition(() => onSearch(v));
  };
  useImperativeHandle(ref, () => ({
    clear: (was) => void (field.current?.value === was && type("")),
    rest: () => box.current?.focus({ preventScroll: true }),
  }));
  return (
    <div ref={box} role="search" tabIndex={-1} className="relative outline-none">
      <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
      <input
        ref={field}
        type="search"
        value={text}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
          // o foco vai para o Confirmar: sem isto, o mesmo Enter tocaria nele
          e.preventDefault();
          if (!e.repeat) onEnter(text);
        }}
        placeholder="Buscar ou dizer: vendi a blusa M"
        aria-label="Buscar peça ou dizer o que mudou"
        maxLength={MAX_TEXT}
        autoComplete="off"
        enterKeyHint="search"
        className="h-12 w-full rounded-full bg-card pl-11 pr-12 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 placeholder-shown:pr-4 focus:ring-[1.5px] focus:ring-ink [&::-webkit-search-cancel-button]:hidden"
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

/** Loja sem peças: um começo só, que vira "Continuar" para quem parou no meio */
function EmptyShelf({ storeSlug, asks }: { storeSlug: string; asks: boolean }) {
  const left = useWaiting(storeSlug);
  const read = waitingText(useLocalStore(listStore(storeSlug)));
  const go = left
    ? { title: waitingPieces(left), text: "Falta completar e publicar.", href: NEW_HREF, label: "Continuar" }
    : read
      ? { title: read, text: "Falta conferir e colocar na loja.", href: "/painel/produtos/foto", label: "Continuar" }
      : { title: "Coloque suas peças na loja", text: asks ? "Se quiser, mostre algumas. O cliente continua perguntando no WhatsApp." : "Escolha várias fotos de uma vez e confira cada peça antes de publicar.", href: NEW_HREF, label: "Novas peças" };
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
