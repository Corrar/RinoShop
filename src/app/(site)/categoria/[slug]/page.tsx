import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, ChevronLeft } from "lucide-react";
import { db } from "@/lib/db";
import {
  applyStoreFilters,
  getAllStoreCards,
  getCategories,
  getCategoryTop,
  popularTags,
  storeQuality,
} from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn, normalize, readableOn } from "@/lib/utils";
import { EmojiArt } from "@/components/brand/illustration";
import { CategoryGrid } from "@/components/site/category-grid";
import { FeaturedCard } from "@/components/site/featured-card";
import { SectionHeader } from "@/components/site/bits";
import { FilterBar, chipClass } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import {
  NO_FILTERS,
  activeFilterCount,
  one,
  readFilters,
  toStoreFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";

async function getCategory(slug: string) {
  return db.category.findFirst({ where: { slug, active: true } });
}

export async function generateMetadata(props: PageProps<"/categoria/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const cat = await getCategory(slug);
  if (!cat) return { title: "Categoria não encontrada" };
  return {
    title: `${cat.name} em Rinópolis`,
    description: `Encontre ${cat.name.toLowerCase()} em Rinópolis: horários, cupons, entrega e WhatsApp direto.`,
  };
}

export default async function CategoryPage(props: PageProps<"/categoria/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const cat = await getCategory(slug);
  if (!cat) notFound();

  const f = readFilters(sp);
  const tag = one(sp, "tag").slice(0, 60) || null;
  const href = (patch: Partial<DiscoveryFilters> & { tag?: string | null }) => {
    const n = { ...f, ...patch };
    const qs = writeFilters(new URLSearchParams(), n);
    const t = "tag" in patch ? patch.tag : tag;
    if (t) qs.set("tag", t);
    const s = qs.toString();
    return `/categoria/${slug}${s ? `?${s}` : ""}`;
  };

  const [all, top, categories] = await Promise.all([
    getAllStoreCards({ categoryId: cat.id }),
    getCategoryTop(cat.id),
    getCategories(),
  ]);
  const ranked = [...all].sort((a, b) => storeQuality(b) - storeQuality(a));
  const stores = applyStoreFilters(ranked, toStoreFilters(f, { tag }));
  // CATEGORY_TOP fica fixado no topo (quando passa nos filtros)
  const pinned = top.filter((t) => stores.some((s) => s.id === t.store.id));
  const pinnedIds = new Set(pinned.map((t) => t.store.id));
  const rest = stores.filter((s) => !pinnedIds.has(s.id));
  const openCount = all.filter((s) => s.open).length;
  const fg = readableOn(cat.color);
  const dark = fg === "#0B0B0B";
  const others = categories.filter((c) => c.slug !== slug && c.count > 0);
  const tags = popularTags(ranked, 12);
  const filtered = activeFilterCount(f) > 0 || Boolean(tag);
  const emoji = categoryEmoji(cat);

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      {/* faixa ilustrada da categoria */}
      <section
        className="relative isolate mt-4 overflow-hidden rounded-[28px] shadow-vivid sm:mt-6 sm:rounded-[34px]"
        style={{
          background: `radial-gradient(120% 140% at 0% 0%, color-mix(in srgb, ${cat.color} 78%, #fff) 0%, ${cat.color} 45%, color-mix(in srgb, ${cat.color} 60%, #0B0B0B) 100%)`,
          color: fg,
        }}
      >
        <div
          aria-hidden
          className="absolute inset-0 -z-10 opacity-35"
          style={{
            backgroundImage: `radial-gradient(${dark ? "rgb(0 0 0 / .22)" : "rgb(255 255 255 / .4)"} 1.2px, transparent 1.6px)`,
            backgroundSize: "18px 18px",
            maskImage: "linear-gradient(100deg, transparent 30%, #000 90%)",
          }}
        />
        <div aria-hidden className="absolute -right-16 top-1/2 -z-10 size-[260px] -translate-y-1/2 rounded-full bg-white/25 sm:-right-8 sm:size-[360px]" />
        <EmojiArt
          emoji={emoji}
          className="absolute -right-5 top-1/2 -z-10 -translate-y-1/2 rotate-[-10deg] text-[96px] sm:right-10 sm:text-[176px] lg:right-16 lg:text-[200px]"
        />
        <div className="relative max-w-[66%] px-5 pb-6 pt-4 sm:max-w-[60%] sm:px-9 sm:pb-10 sm:pt-7">
          <Link
            href="/"
            className={cn(
              "inline-flex h-8 items-center gap-0.5 rounded-full pl-1.5 pr-3 text-[13px] font-semibold transition-colors",
              dark ? "bg-black/10 hover:bg-black/15" : "bg-white/20 hover:bg-white/30",
            )}
          >
            <ChevronLeft className="size-4" /> Início
          </Link>
          <div className="mt-4 font-mono text-[10.5px] font-medium uppercase tracking-[.14em] opacity-70 sm:mt-6">Categoria</div>
          <h1 className="mt-1 font-display text-[30px] font-bold leading-[0.95] tracking-[-0.05em] [overflow-wrap:anywhere] sm:text-[56px]">
            {cat.name}
          </h1>
          <p className="mt-2 text-[13.5px] font-medium opacity-80 sm:text-[15px]">
            {all.length} {all.length === 1 ? "lugar" : "lugares"} em Rinópolis
            {openCount > 0 && ` · ${openCount} aberto${openCount > 1 ? "s" : ""} agora`}
          </p>
        </div>
      </section>

      {/* sub-filtros: tags mais comuns das lojas da categoria */}
      {tags.length > 1 && (
        <div className="no-scrollbar -mx-4 mt-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          <Link href={href({ tag: null })} scroll={false} className={chipClass(!tag)}>
            Tudo
          </Link>
          {tags.map((t) => {
            const on = Boolean(tag && normalize(tag) === normalize(t.tag));
            return (
              <Link
                key={t.tag}
                href={href({ tag: on ? null : t.tag })}
                scroll={false}
                aria-pressed={on}
                className={cn(chipClass(on), "capitalize")}
              >
                {on && <Check className="size-3.5" strokeWidth={2.6} />}
                {t.tag}
              </Link>
            );
          })}
        </div>
      )}

      <FilterBar
        className="mt-3"
        filters={f}
        hrefFor={(patch) => href(patch)}
        count={stores.length}
        clearHref={filtered ? href({ ...NO_FILTERS, tag: null }) : undefined}
      />

      {pinned.length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {pinned.map((p) => (
            <FeaturedCard key={p.promotionId} promo={p} source="CATEGORY" wide />
          ))}
        </div>
      )}

      {stores.length === 0 ? (
        <IllustratedEmpty
          emoji={emoji}
          side={["🔎", "🌙"]}
          color={cat.color}
          title={all.length ? "Nenhuma loja com esses filtros" : "Ainda não há lojas nesta categoria"}
          description={
            all.length
              ? "Tente remover algum filtro para ver mais opções."
              : "Conhece algum comércio dessa área? Convide para entrar no RinoShop."
          }
          action={
            all.length ? (
              <Link href={`/categoria/${slug}`} scroll={false} className={pillButton("light")}>
                Limpar filtros
              </Link>
            ) : (
              <Link href="/cadastro/empresa" className={pillButton("coral")}>
                Cadastrar um negócio
              </Link>
            )
          }
        />
      ) : (
        rest.length > 0 && <StoreList stores={rest} from="CATEGORY" className="mt-3" />
      )}

      {others.length > 0 && (
        <section className="mt-14">
          <SectionHeader title="Outras categorias" />
          <CategoryGrid categories={others} />
        </section>
      )}
    </div>
  );
}
