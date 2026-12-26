"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ArrowUpLeft, CircleX, Clock, Search, TrendingUp } from "lucide-react";
import { announceSearch } from "@/lib/search-pending";
import { holdWindow } from "@/lib/sheet-history";
import { cn } from "@/lib/utils";
import { startNavProgress } from "@/components/ui/nav-progress";
import { keepPlace, stayPut } from "./keep-place";
import { itemHref, storeHref } from "./item-href";
import { ItemArt } from "./item-art";
import { RECENT_KEY, readRecent, rememberSearch, SuggestionRow, type Item } from "./search-box";
import { track } from "./track";
import { useSuggestions } from "./use-suggestions";

/*
 * Busca do Início em vidro, no desenho da GlassSearch (liquidglass.onemorethink.dev/docs/search):
 * a barra é uma peça só, que cresce até as buscas em alta e os resultados e se fecha de volta.
 * Feita com CSS (a original usa WebGL, pesado num celular simples); as classes .gs-* ficam em globals.css.
 */

export type GlassCoupon = { id: string; value: string; rule: string | null; store: string; slug: string; imageUrl: string | null };
type Row = Item | { kind: "coupon"; data: GlassCoupon };
type LayerKey = "itens" | "lojas" | "cupons" | "categorias";
const LAYERS: { key: LayerKey; label: string; kind: Row["kind"] }[] = [
  { key: "itens", label: "Itens", kind: "product" },
  { key: "lojas", label: "Lojas", kind: "store" },
  { key: "cupons", label: "Cupons", kind: "coupon" },
  { key: "categorias", label: "Categorias", kind: "category" },
];

/** letra por letra, sem acento e do mesmo tamanho: "Açaí" casa com "aca" e o corte cai no lugar certo */
const fold = (s: string) => [...s].map((c) => c.normalize("NFD")[0].toLowerCase()).join("");
const hrefOf = (kind: "s" | "c", slug: string) => (kind === "s" ? storeHref(slug, "SEARCH") : `/categoria/${slug}`);

export function GlassSearch({ placeholder, coupons, className }: { placeholder: string; coupons: GlassCoupon[]; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState("");
  const [focus, setFocus] = useState(false);
  const [layer, setLayer] = useState<LayerKey | null>(null);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);
  const [height, setHeight] = useState(0);
  const { data, loading, failed, city } = useSuggestions(value, focus);
  const q = value.trim();

  // outra página: a busca volta a ser só a barra
  const [seen, setSeen] = useState(pathname);
  if (seen !== pathname) {
    setSeen(pathname);
    setFocus(false);
    setLayer(null);
    setValue("");
  }

  const fresh = data.query.trim().toLowerCase() === q.toLowerCase();

  const found = useMemo(() => {
    const by: Record<LayerKey, Row[]> = { itens: [], lojas: [], cupons: [], categorias: [] };
    if (!q) return by;
    const f = fold(q);
    if (f.length >= 3) {
      by.cupons = coupons
        .filter((c) => fold(c.store).startsWith(f) || fold(`cupom cupons desconto ${c.store} ${c.value}`).split(/\s+/).some((w) => w.startsWith(f)))
        .map((d) => ({ kind: "coupon", data: d }));
    }
    // enquanto o texto novo não responde, ficam os resultados do anterior: a barra não encolhe a cada letra
    if (failed === value) return by;
    by.itens = data.products.map((d) => ({ kind: "product", data: d }));
    by.lojas = data.stores.map((d) => ({ kind: "store", data: d }));
    by.categorias = data.categories.map((c) => ({ kind: "category", slug: c.slug, label: c.name, icon: c.icon, color: c.color, count: c.count }));
    return by;
  }, [q, value, data, failed, coupons]);

  const popular = data.query ? [] : data.queries.filter((p) => !recent.some((r) => r.toLowerCase() === p.label.toLowerCase())).slice(0, 6);
  // nas primeiras letras, até chegar a primeira resposta, ficam as buscas em alta: a barra não encolhe para depois crescer
  const hints = !q || (!data.query && !found.cupons.length && failed !== value && recent.length + popular.length > 0);

  const answered = LAYERS.filter((l) => found[l.key].length > 0);
  const hits = layer ? found[layer] : [...found.itens.slice(0, 3), ...found.lojas.slice(0, 2), ...found.cupons.slice(0, 1), ...found.categorias.slice(0, 1)];
  const tried: Row[] = recent.slice(0, 4).map((label) => ({ kind: "recent", label }));
  const trending: Row[] = popular.map((p) => ({ kind: "popular", label: p.label }));
  // buscas parecidas que outras pessoas fizeram
  const similar: Row[] = layer || failed === value || !data.query ? [] : data.queries.filter((p) => fold(p.label) !== fold(q)).slice(0, 2).map((p) => ({ kind: "popular", label: p.label }));
  const rows: Row[] = hints ? [...tried, ...trending] : [...hits, ...similar, { kind: "search", label: q }];
  const nothing = !hints && hits.length + similar.length === 0;
  const open = focus && (!hints || rows.length > 0);
  // completa com o melhor resultado que começa igual ao que foi digitado
  const names = hits.map((r) => (r.kind === "product" || r.kind === "store" ? r.data.name : r.kind === "category" ? r.label : ""));
  const ghost = open && !hints && value === value.trimStart() ? (names.find((n) => n.length > value.length && fold(n).startsWith(fold(value))) ?? "").slice(value.length) : "";

  // a barra cresce até a altura do conteúdo
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || !open) return;
    const list = el.querySelector<HTMLElement>(".gs-list")!;
    const vv = window.visualViewport;
    const set = () => {
      // com o teclado aberto, a lista termina acima dele
      const covered = vv && vv.scale < 1.05 && window.innerHeight - vv.height > 80;
      if (covered) list.style.setProperty("--livre", `${Math.max(100, vv.offsetTop + vv.height - list.getBoundingClientRect().top - 14)}px`);
      else list.style.removeProperty("--livre");
      setHeight(el.offsetHeight);
    };
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    vv?.addEventListener("resize", set);
    return () => {
      ro.disconnect();
      vv?.removeEventListener("resize", set);
    };
  }, [open]);

  useEffect(() => {
    if (!focus) return;
    const away = (e: Event) => {
      if (!root.current?.contains(e.target as Node)) dismiss();
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [focus]);

  // em uso, a busca tem uma entrada no histórico: o Voltar do Android fecha a busca em vez de sair do Início
  const leaving = useRef(false);
  useEffect(() => {
    if (!focus) return;
    leaving.current = false;
    const release = holdWindow(() => {
      stayPut();
      close();
    });
    // resultado tocado: a página nova fica no lugar da busca
    return () => release({ navigating: leaving.current });
  }, [focus]);

  function close() {
    setFocus(false);
    setActive(-1);
    setLayer(null);
    input.current?.blur();
  }
  /** fechou sem ser pelo Voltar nem por um resultado: a pessoa segue na página, e o toque dela vale */
  function dismiss() {
    close();
    keepPlace();
  }
  /** troca o texto; sem texto, a busca volta a olhar tudo */
  function type(text: string) {
    setValue(text);
    setActive(-1);
    if (!text.trim()) setLayer(null);
  }
  function go(row?: Row) {
    // no lugar da entrada da busca: o Voltar da página nova cai direto no Início
    const visit = focus ? router.replace : router.push;
    if (!row || row.kind === "search" || row.kind === "recent" || row.kind === "popular") {
      const term = row ? row.label : q;
      if (!term) return;
      leaving.current = true;
      close();
      rememberSearch(term);
      const to = `/buscar?q=${encodeURIComponent(term)}`;
      if (announceSearch(to)) startNavProgress();
      return visit(to);
    }
    leaving.current = true;
    close();
    if (q) rememberSearch(q);
    if (row.kind === "category") return visit(hrefOf("c", row.slug));
    if (row.kind === "coupon") return visit(storeHref(row.data.slug, "COUPONS"));
    if (row.kind === "product") return visit(itemHref(row.data.store.slug, "SEARCH", row.data));
    const s = row.data;
    if (s.sponsored && s.promotionId) track({ storeId: s.id, type: "AD_CLICK", source: "SEARCH", refId: s.promotionId });
    visit(s.sponsored ? storeHref(s.slug, "AD") : hrefOf("s", s.slug));
  }
  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    const end = e.currentTarget.selectionStart === value.length;
    if ((e.key === "Tab" || e.key === "ArrowRight") && ghost && end && !e.shiftKey) {
      e.preventDefault();
      type(value + ghost);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!open) return;
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i < 0 && step < 0 ? rows.length - 1 : (i + step + rows.length) % rows.length));
    } else if (e.key === "Escape") {
      e.preventDefault();
      if (value) type("");
      else dismiss();
    }
  }

  const chosen = LAYERS.find((l) => l.key === layer);
  const option = (i: number) => ({
    id: `${listId}-${i}`,
    type: "button" as const,
    role: "option",
    "aria-selected": i === active,
    tabIndex: -1,
    onMouseDown: (e: MouseEvent) => e.preventDefault(),
    onMouseEnter: () => setActive(i),
    onClick: () => go(rows[i]),
  });
  const terms = (list: Row[], from: number, label: string, Icon: typeof Clock) => (
    <div role="group" aria-label={label} className="relative z-[1] flex flex-wrap gap-1.5 px-1.5 pb-2.5">
      {list.map((t, i) => (
        <button key={i} {...option(from + i)} className={cn("press inline-flex h-9 max-w-full items-center gap-1.5 rounded-full bg-[var(--glass-pill)] px-3 text-[13px] font-medium text-ink", from + i === active && "ring-[1.5px] ring-inset ring-ink")}>
          <Icon className="size-[14px] shrink-0 text-fg-2" strokeWidth={2.1} aria-hidden /> <span className="truncate">{"label" in t && t.label}</span>
        </button>
      ))}
    </div>
  );
  return (
    <div
      ref={root}
      className={cn("gs", className)}
      data-open={open || undefined}
      data-focus={focus || undefined}
      style={{ "--h": `${height}px` } as CSSProperties}
      onBlur={(e) => {
        // o Tab levou o foco para fora: fecha
        if (focus && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          setFocus(false);
          setActive(-1);
          keepPlace();
        }
      }}
      onPointerDown={shine}
      onPointerMove={shine}
    >
      <form
        role="search"
        className="gs-field"
        onSubmit={(e) => {
          e.preventDefault();
          go(active >= 0 ? rows[active] : undefined);
        }}
        onClick={() => input.current?.focus()}
      >
        <Search aria-hidden className="size-[19px] shrink-0 text-ink" strokeWidth={2.1} />
        <span className="relative h-full min-w-0 flex-1">
          <input
            ref={input}
            value={value}
            onChange={(e) => {
              type(e.target.value);
              setFocus(true);
            }}
            onFocus={() => {
              setRecent(readRecent());
              setFocus(true);
            }}
            onKeyDown={onKey}
            type="search"
            placeholder={placeholder}
            name="q"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Buscar no Vitraa"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && active >= 0 ? option(active).id : undefined}
            className="absolute inset-0 size-full bg-transparent text-[16px] text-ink outline-none placeholder:text-[14px] placeholder:text-fg-2 [&::-webkit-search-cancel-button]:hidden"
          />
          {ghost && (
            <span className="pointer-events-none absolute inset-0 flex items-center overflow-hidden whitespace-pre text-[16px]">
              <span aria-hidden className="invisible shrink-0">
                {value}
              </span>
              {/* no celular não há Tab: tocar no texto cinza completa */}
              <button type="button" tabIndex={-1} aria-label={`Completar: ${value}${ghost}`} onMouseDown={(e) => e.preventDefault()} onClick={() => type(value + ghost)} className="pointer-events-auto h-full min-w-0 overflow-hidden text-ellipsis whitespace-pre text-left text-fg-3">
                {ghost}
              </button>
            </span>
          )}
        </span>
        {value && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              type("");
              input.current?.focus();
            }}
            className="gs-in hit relative grid size-7 shrink-0 place-items-center rounded-full"
            aria-label="Limpar busca"
          >
            <CircleX className="size-[19px] fill-fg-3/80 text-card" strokeWidth={2} />
          </button>
        )}
      </form>

      {/* o vidro: parado é a barra; em uso, cresce até o que ela mostra */}
      <div className="gs-body">
        {open && (
          <div ref={panel} className="gs-panel">
            {hints && tried.length > 0 && (
              <div className="flex items-center justify-between px-4 pb-1.5 pt-1 text-[12.5px] font-semibold text-ink">
                Buscas recentes
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    localStorage.removeItem(RECENT_KEY);
                    setRecent([]);
                  }}
                  className="hit relative font-medium text-fg-2"
                >
                  Limpar
                </button>
              </div>
            )}
            {!hints && (answered.length > 1 || layer) && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 pb-1.5 pt-0.5" role="group" aria-label="Mostrar só">
                {LAYERS.filter((l) => l.key === layer || found[l.key].length > 0).map((l) => {
                  const on = l.key === layer;
                  return (
                    <button
                      key={l.key}
                      type="button"
                      aria-pressed={on}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setLayer(on ? null : l.key);
                        setActive(-1);
                      }}
                      className={cn("hit-y press relative h-8 shrink-0 rounded-full px-3.5 text-[12.5px] font-semibold", on ? "bg-ink text-on-ink" : "bg-[var(--glass-pill)] text-ink")}
                    >
                      {l.label}
                    </button>
                  );
                })}
              </div>
            )}
            <div id={listId} role="listbox" aria-label="Resultados" className="gs-list">
              {hints ? (
                <>
                  {tried.length > 0 && terms(tried, 0, "Buscas recentes", Clock)}
                  {trending.length > 0 && (
                    <div aria-hidden className="px-2.5 pb-1.5 pt-1 text-[12.5px] font-semibold text-ink">
                      Em alta em {city.name}
                    </div>
                  )}
                  {trending.length > 0 && terms(trending, tried.length, `Em alta em ${city.name}`, TrendingUp)}
                </>
              ) : (
                rows.map((r, i) => (
                  <button
                    key={"data" in r ? `${r.kind}${r.data.id}` : r.kind === "search" ? r.kind : `${r.kind}${r.label}`}
                    {...option(i)}
                    className={cn("gs-row flex min-h-[50px] w-full items-center gap-2.5 rounded-[15px] px-2 py-1.5 text-left text-[14px] text-fg", i === active && "bg-[var(--glass-pill)]")}
                    style={{ "--i": Math.min(i, 6) } as CSSProperties}
                  >
                    {r.kind === "coupon" ? <CouponRow c={r.data} /> : <SuggestionRow item={r} />}
                  </button>
                ))
              )}
            </div>
            {nothing && loading && [0, 1].map((k) => <span key={k} className="mx-3.5 my-1.5 block h-9 animate-pulse rounded-[12px] bg-[var(--glass-pill)]" />)}
            {nothing && fresh && <p className="px-4 pb-2 text-[12.5px] text-fg-2">Nada com esse nome{chosen ? ` em ${chosen.label.toLowerCase()}` : ""}. Toque acima para procurar em todo o Vitraa.</p>}
          </div>
        )}
      </div>
      <p role="status" className="sr-only">
        {!open ? "" : hints ? `${rows.length} buscas sugeridas` : nothing ? (fresh ? "Nenhum resultado" : "") : `${rows.length - 1} ${rows.length === 2 ? "resultado" : "resultados"}`}
      </p>
    </div>
  );
}

/** a luz da borda vai para onde a pessoa toca */
function shine(e: PointerEvent<HTMLDivElement>) {
  e.currentTarget.style.setProperty("--mx", `${e.clientX - e.currentTarget.getBoundingClientRect().left}px`);
}

function CouponRow({ c }: { c: GlassCoupon }) {
  return (
    <>
      <ItemArt name="" imageUrl={c.imageUrl} emoji="🎟️" className="size-8 md:size-9" rounded="rounded-[10px]" sizes="40px" />
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="truncate font-semibold text-ink">{c.value}</span>
        <span className="truncate text-[11.5px] text-fg-2 md:text-[12px]">
          {c.store}
          {c.rule ? ` · ${c.rule}` : ""}
        </span>
      </span>
      <ArrowUpLeft className="size-4 text-fg-3" aria-hidden />
    </>
  );
}
