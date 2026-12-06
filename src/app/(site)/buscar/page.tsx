import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { headers } from "next/headers";
import { Bike, Check, SearchX, Sparkles, TicketPercent, Wand2, Zap } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { getCategories } from "@/lib/queries/public";
import { logSearch, popularSearches, search, type SearchResult } from "@/lib/search";
import { cn } from "@/lib/utils";
import { CategoryIcon } from "@/components/brand/category-icon";
import { CategoryChips } from "@/components/site/category-grid";
import { StoreCard, StoreRow, storeHref } from "@/components/site/store-card";
import { Highlight, Price } from "@/components/site/bits";
import { Segmented } from "@/components/ui/segmented";

const SORTS = [
  { value: "relevancia", label: "Relevância" },
  { value: "avaliacao", label: "Avaliação" },
  { value: "nome", label: "Nome" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

type Params = { q: string; categoria: string | null; aberto: boolean; entrega: boolean; cupom: boolean; ordem: Sort };

function readParams(sp: Record<string, string | string[] | undefined>): Params {
  const one = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v) ?? "";
  };
  const ordem = one("ordem");
  return {
    q: one("q").slice(0, 120),
    categoria: one("categoria") || null,
    aberto: one("aberto") === "1",
    entrega: one("entrega") === "1",
    cupom: one("cupom") === "1",
    ordem: (SORTS.find((s) => s.value === ordem)?.value ?? "relevancia") as Sort,
  };
}

function hrefWith(p: Params, patch: Partial<Params>) {
  const n = { ...p, ...patch };
  const qs = new URLSearchParams();
  if (n.q) qs.set("q", n.q);
  if (n.categoria) qs.set("categoria", n.categoria);
  if (n.aberto) qs.set("aberto", "1");
  if (n.entrega) qs.set("entrega", "1");
  if (n.cupom) qs.set("cupom", "1");
  if (n.ordem !== "relevancia") qs.set("ordem", n.ordem);
  const s = qs.toString();
  return `/buscar${s ? `?${s}` : ""}`;
}

export async function generateMetadata(props: PageProps<"/buscar">): Promise<Metadata> {
  const { q } = readParams(await props.searchParams);
  return { title: q ? `“${q}” em Rinópolis` : "Buscar lojas e serviços" };
}

export default async function SearchPage(props: PageProps<"/buscar">) {
  const p = readParams(await props.searchParams);
  const [result, categories, popular, user, h] = await Promise.all([
    search(p.q, { category: p.categoria, open: p.aberto, delivery: p.entrega, coupon: p.cupom, sort: p.ordem }),
    getCategories(),
    popularSearches(8).catch(() => []),
    getCurrentUser(),
    headers(),
  ]);

  // registra a busca (só a busca "pura", não cada clique em filtro; ignora prefetch)
  const pure = !p.categoria && !p.aberto && !p.entrega && !p.cupom && p.ordem === "relevancia";
  if (p.q.trim() && pure && !h.get("next-router-prefetch")) {
    after(() => logSearch(p.q, result.total, user?.id));
  }

  const hasQuery = result.terms.length > 0;
  const primary = result.stores.filter((s) => !s.related);
  const related = result.stores.filter((s) => s.related);
  const intentChips = [
    result.intents.open && "aberto agora",
    result.intents.delivery && "com entrega",
    result.intents.coupon && "com cupom",
    result.intents.cheap && "preço baixo",
  ].filter(Boolean) as string[];

  const toggles = [
    { key: "aberto" as const, label: "Aberto agora", icon: Zap, on: p.aberto || result.intents.open },
    { key: "entrega" as const, label: "Com entrega", icon: Bike, on: p.entrega || result.intents.delivery },
    { key: "cupom" as const, label: "Cupom ativo", icon: TicketPercent, on: p.cupom || result.intents.coupon },
  ];

  return (
    <div className="mx-auto max-w-[1240px] px-4 pb-10 pt-6 sm:px-6 sm:pt-10 lg:px-8">
      {/* título */}
      <header className="animate-fade-up">
        <div className="eyebrow mb-2 !text-fg-3">{hasQuery ? "Resultados da busca" : "Explorar Rinópolis"}</div>
        <h1 className="font-display text-[30px] font-bold leading-[1] tracking-[-0.045em] sm:text-[44px]">
          {p.q ? (
            <>
              <span className="text-fg-3">“</span>
              {result.correctedFrom ? result.query : p.q}
              <span className="text-fg-3">”</span>
            </>
          ) : (
            "Todas as lojas e serviços"
          )}
        </h1>
        <p className="mt-2 text-[14px] text-fg-3">
          {result.total === 1 ? "1 loja encontrada" : `${result.total} lojas encontradas`}
          {hasQuery && result.products.length > 0 && ` · ${result.products.length} produtos`}
          {hasQuery && <span className="font-mono text-[11.5px]"> · {String(result.tookMs).replace(".", ",")} ms</span>}
          {intentChips.length > 0 && (
            <>
              {" · entendi: "}
              {intentChips.map((c) => (
                <span key={c} className="ml-1 inline-flex items-center gap-1 rounded-full bg-lavender/15 px-2 py-0.5 text-[12px] font-medium text-lavender">
                  <Wand2 className="size-3" />
                  {c}
                </span>
              ))}
            </>
          )}
        </p>

        {result.correctedFrom && (
          <p className="mt-4 rounded-2xl border-[.5px] border-line-2 bg-card px-4 py-3 text-[14px] text-fg-2">
            Mostrando resultados para <b className="text-fg">{result.query}</b>. Nenhum resultado para{" "}
            <Link href={hrefWith(p, {})} className="text-fg-3 line-through">
              {result.correctedFrom}
            </Link>
            .
          </p>
        )}
        {result.didYouMean && (
          <p className="mt-4 text-[15px] text-fg-2">
            Você quis dizer{" "}
            <Link
              href={hrefWith(p, { q: result.didYouMean })}
              className="font-semibold text-coral underline decoration-coral/40 underline-offset-4 hover:decoration-coral"
            >
              {result.didYouMean}
            </Link>
            ?
          </p>
        )}
      </header>

      {/* filtros */}
      <div className="sticky top-16 z-30 -mx-4 mt-6 border-b-[.5px] border-line bg-bg/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {toggles.map((t) => (
              <Link
                key={t.key}
                href={hrefWith(p, { [t.key]: !t.on })}
                scroll={false}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                  t.on ? "border-transparent bg-fg text-ink" : "border-line-2 text-fg-2 hover:bg-hover hover:text-fg",
                )}
                aria-pressed={t.on}
              >
                {t.on ? <Check className="size-3.5" /> : <t.icon className="size-3.5" />}
                {t.label}
              </Link>
            ))}
          </div>
          <Segmented
            size="sm"
            className="bg-sunken"
            items={SORTS.map((s) => ({ label: s.label, href: hrefWith(p, { ordem: s.value }), active: p.ordem === s.value }))}
          />
        </div>
        <CategoryChips
          className="mt-2.5"
          categories={categories.filter((c) => c.count > 0)}
          active={p.categoria}
          hrefFor={(slug) => hrefWith(p, { categoria: slug })}
          allLabel="Todas as categorias"
          wrap={false}
        />
      </div>

      {/* categorias que casaram com a busca */}
      {hasQuery && result.categories.length > 0 && !p.categoria && (
        <div className="mt-6 flex flex-wrap gap-2">
          {result.categories.map((c) => (
            <Link
              key={c.slug}
              href={`/categoria/${c.slug}`}
              className="group inline-flex items-center gap-2.5 rounded-2xl border-[.5px] border-line-2 bg-card py-2 pl-2 pr-4 transition-colors hover:bg-raised"
            >
              <span
                className="grid size-8 place-items-center rounded-xl"
                style={{ background: `color-mix(in srgb, ${c.color} 20%, transparent)`, color: c.color }}
              >
                <CategoryIcon name={c.icon} className="size-4" />
              </span>
              <span className="grid leading-tight">
                <b className="text-[13.5px] font-semibold">{c.name}</b>
                <span className="text-[11.5px] text-fg-3">{c.count === 1 ? "Ver a loja da categoria" : `Ver as ${c.count} lojas da categoria`}</span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {result.stores.length === 0 ? (
        <EmptyResults result={result} params={p} popular={popular} categories={categories} />
      ) : hasQuery ? (
        <div className="mt-6 grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
          <div className="min-w-0">
            <div className="grid grid-cols-1 gap-3">
              {primary.map((s) => (
                <StoreRow key={s.id} hit={s} />
              ))}
            </div>
            {related.length > 0 && (
              <div className="mt-10">
                <h2 className="mb-3 font-display text-[20px] font-bold tracking-[-0.035em]">Também pode te interessar</h2>
                <div className="grid grid-cols-1 gap-3">
                  {related.map((s) => (
                    <StoreRow key={s.id} hit={s} />
                  ))}
                </div>
              </div>
            )}
          </div>
          {result.products.length > 0 && (
            <aside className="min-w-0 lg:sticky lg:top-[200px] lg:self-start">
              <h2 className="mb-3 flex items-center gap-2 font-display text-[20px] font-bold tracking-[-0.035em]">
                <Sparkles className="size-4 text-amber" />
                Produtos e serviços
              </h2>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
                {result.products.slice(0, 8).map((prod) => (
                  <Link
                    key={prod.id}
                    href={storeHref(prod.store.slug, "SEARCH", `p-${prod.id}`)}
                    className="flex items-center gap-3 rounded-2xl border-[.5px] border-line bg-card p-2.5 pr-3.5 transition-colors hover:border-line-2 hover:bg-raised"
                  >
                    <span
                      className="grid size-11 shrink-0 place-items-center rounded-xl font-display text-[16px] font-bold"
                      style={{
                        background: `color-mix(in srgb, ${prod.store.brandColor} 22%, transparent)`,
                        color: prod.store.brandColor,
                      }}
                    >
                      {prod.name.slice(0, 1)}
                    </span>
                    <span className="grid min-w-0 flex-1 leading-tight">
                      <Highlight parts={prod.parts} className="truncate text-[13.5px] font-medium" />
                      <span className="truncate text-[12px] text-fg-3">{prod.store.name}</span>
                    </span>
                    <Price price={prod.price} promoPrice={prod.promoPrice} className="shrink-0 flex-col items-end text-[13px]" />
                  </Link>
                ))}
              </div>
            </aside>
          )}
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {result.stores.map((s) => (
            <StoreCard key={s.id} store={s} from="SEARCH" />
          ))}
        </div>
      )}
    </div>
  );
}

function EmptyResults({
  result,
  params,
  popular,
  categories,
}: {
  result: SearchResult;
  params: Params;
  popular: { query: string; normalized: string }[];
  categories: Awaited<ReturnType<typeof getCategories>>;
}) {
  const filtered = params.aberto || params.entrega || params.cupom || params.categoria;
  return (
    <div className="mt-8 grid gap-8">
      <div className="grid justify-items-center gap-3 rounded-[28px] border-[.5px] border-dashed border-line-2 px-6 py-12 text-center">
        <span className="grid size-14 place-items-center rounded-2xl bg-sunken text-fg-2">
          <SearchX className="size-6" />
        </span>
        <p className="font-display text-[22px] font-bold tracking-[-0.035em]">
          {result.terms.length ? "Não achamos nada com esse nome" : "Nenhuma loja com esses filtros"}
        </p>
        <p className="max-w-md text-[14px] text-fg-3">
          {filtered
            ? "Tente remover alguns filtros — pode ser que a loja esteja fechada agora ou não faça entrega."
            : "Confira a grafia ou tente uma palavra mais simples, como “pizza”, “farmácia” ou “roupa”."}
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-2">
          {filtered && (
            <Link
              href={hrefWith(params, { aberto: false, entrega: false, cupom: false, categoria: null })}
              className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-[14px] font-semibold text-ink shadow-key"
            >
              Limpar filtros
            </Link>
          )}
          {result.didYouMean && (
            <Link
              href={hrefWith(params, { q: result.didYouMean })}
              className="inline-flex h-10 items-center rounded-full bg-coral px-5 text-[14px] font-semibold text-white"
            >
              Buscar “{result.didYouMean}”
            </Link>
          )}
        </div>
      </div>

      {popular.length > 0 && (
        <div>
          <h2 className="mb-3 font-display text-[20px] font-bold tracking-[-0.035em]">O que a cidade está buscando</h2>
          <div className="flex flex-wrap gap-2">
            {popular.map((s) => (
              <Link
                key={s.normalized}
                href={`/buscar?q=${encodeURIComponent(s.query)}`}
                className="rounded-full border-[.5px] border-line-2 bg-card px-4 py-2 text-[13.5px] text-fg-2 transition-colors hover:bg-raised hover:text-fg"
              >
                {s.query}
              </Link>
            ))}
          </div>
        </div>
      )}

      <div>
        <h2 className="mb-3 font-display text-[20px] font-bold tracking-[-0.035em]">Ou navegue por categoria</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {categories
            .filter((c) => c.count > 0)
            .map((c) => (
              <Link
                key={c.slug}
                href={`/categoria/${c.slug}`}
                className="flex items-center gap-2.5 rounded-2xl border-[.5px] border-line bg-card p-2.5 text-[13px] font-medium transition-colors hover:bg-raised"
              >
                <span
                  className="grid size-8 shrink-0 place-items-center rounded-xl"
                  style={{ background: `color-mix(in srgb, ${c.color} 20%, transparent)`, color: c.color }}
                >
                  <CategoryIcon name={c.icon} className="size-4" />
                </span>
                <span className="truncate">{c.name}</span>
              </Link>
            ))}
        </div>
      </div>
    </div>
  );
}
