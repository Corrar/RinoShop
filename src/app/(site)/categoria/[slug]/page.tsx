import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bike, Check, ChevronLeft, Store, TicketPercent, Zap } from "lucide-react";
import { db } from "@/lib/db";
import { applyStoreFilters, getAllStoreCards, getCategories, getCategoryTop, storeQuality } from "@/lib/queries/public";
import { cn, normalize, readableOn, splitTags } from "@/lib/utils";
import { CategoryIcon } from "@/components/brand/category-icon";
import { FeaturedCard } from "@/components/site/featured-card";
import { StoreCard } from "@/components/site/store-card";
import { Segmented } from "@/components/ui/segmented";
import { EmptyState } from "@/components/ui/misc";

const SORTS = [
  { value: "relevancia", label: "Destaques" },
  { value: "avaliacao", label: "Avaliação" },
  { value: "nome", label: "A–Z" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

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

  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]) ?? "";
  const f = {
    aberto: one("aberto") === "1",
    entrega: one("entrega") === "1",
    cupom: one("cupom") === "1",
    ordem: (SORTS.find((s) => s.value === one("ordem"))?.value ?? "relevancia") as Sort,
  };
  const href = (patch: Partial<typeof f>) => {
    const n = { ...f, ...patch };
    const qs = new URLSearchParams();
    if (n.aberto) qs.set("aberto", "1");
    if (n.entrega) qs.set("entrega", "1");
    if (n.cupom) qs.set("cupom", "1");
    if (n.ordem !== "relevancia") qs.set("ordem", n.ordem);
    const s = qs.toString();
    return `/categoria/${slug}${s ? `?${s}` : ""}`;
  };

  const [all, top, categories] = await Promise.all([
    getAllStoreCards({ categoryId: cat.id }),
    getCategoryTop(cat.id),
    getCategories(),
  ]);
  const ranked = f.ordem === "relevancia" ? [...all].sort((a, b) => storeQuality(b) - storeQuality(a)) : all;
  const stores = applyStoreFilters(ranked, { open: f.aberto, delivery: f.entrega, coupon: f.cupom, sort: f.ordem });
  const topIds = new Set(top.map((t) => t.store.id));
  const pinned = top.filter((t) => stores.some((s) => s.id === t.store.id));
  const rest = stores.filter((s) => !topIds.has(s.id) || !pinned.length);
  const openCount = all.filter((s) => s.open).length;
  const fg = readableOn(cat.color);
  const others = categories.filter((c) => c.slug !== slug && c.count > 0);

  const toggles = [
    { key: "aberto" as const, label: "Aberto agora", icon: Zap },
    { key: "entrega" as const, label: "Com entrega", icon: Bike },
    { key: "cupom" as const, label: "Cupom ativo", icon: TicketPercent },
  ];

  return (
    <>
      {/* cabeçalho colorido */}
      <section className="relative overflow-hidden border-b-[.5px] border-line">
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(90% 120% at 0% 0%, color-mix(in srgb, ${cat.color} 55%, transparent), transparent 60%), radial-gradient(60% 100% at 100% 0%, color-mix(in srgb, ${cat.color} 22%, transparent), transparent 70%)`,
          }}
        />
        <div className="dots" />
        <div className="relative mx-auto max-w-[1240px] px-4 pb-8 pt-6 sm:px-6 sm:pb-12 sm:pt-10 lg:px-8">
          <Link href="/" className="inline-flex items-center gap-1 text-[13px] text-fg-2 hover:text-fg">
            <ChevronLeft className="size-4" /> Início
          </Link>
          <div className="mt-5 flex items-center gap-4 sm:gap-6 animate-fade-up">
            <span
              className="grid size-16 shrink-0 place-items-center rounded-[22px] shadow-vivid sm:size-24 sm:rounded-[30px]"
              style={{ background: cat.color, color: fg }}
            >
              <CategoryIcon name={cat.icon} className="size-8 sm:size-11" />
            </span>
            <div className="min-w-0">
              <div className="eyebrow mb-1.5">Categoria</div>
              <h1 className="font-display text-[34px] font-bold leading-[0.95] tracking-[-0.05em] sm:text-[56px]">{cat.name}</h1>
              <p className="mt-2 text-[14px] text-fg-2">
                {all.length} {all.length === 1 ? "lugar" : "lugares"} em Rinópolis
                {openCount > 0 && (
                  <>
                    {" · "}
                    <span className="text-mint">{openCount} aberto{openCount > 1 ? "s" : ""} agora</span>
                  </>
                )}
              </p>
            </div>
          </div>
          {cat.keywords && (
            <div className="mt-5 flex flex-wrap gap-1.5">
              {splitTags(cat.keywords)
                .filter((k, i, arr) => arr.findIndex((x) => normalize(x) === normalize(k)) === i)
                .slice(0, 8)
                .map((k) => (
                  <Link
                    key={k}
                    href={`/buscar?q=${encodeURIComponent(k)}`}
                    className="rounded-full bg-black/25 px-3 py-1 text-[12.5px] text-fg-2 backdrop-blur transition-colors hover:bg-black/40 hover:text-fg"
                  >
                    {k}
                  </Link>
                ))}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        {/* filtros */}
        <div className="sticky top-16 z-30 -mx-4 flex flex-wrap items-center justify-between gap-2 border-b-[.5px] border-line bg-bg/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8">
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
            {toggles.map((t) => {
              const on = f[t.key];
              return (
                <Link
                  key={t.key}
                  href={href({ [t.key]: !on })}
                  scroll={false}
                  aria-pressed={on}
                  className={cn(
                    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors",
                    on ? "border-transparent bg-fg text-ink" : "border-line-2 text-fg-2 hover:bg-hover hover:text-fg",
                  )}
                >
                  {on ? <Check className="size-3.5" /> : <t.icon className="size-3.5" />}
                  {t.label}
                </Link>
              );
            })}
          </div>
          <Segmented
            size="sm"
            className="bg-sunken"
            items={SORTS.map((s) => ({ label: s.label, href: href({ ordem: s.value }), active: f.ordem === s.value }))}
          />
        </div>

        {pinned.length > 0 && (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {pinned.map((p) => (
              <FeaturedCard key={p.promotionId} promo={p} source="CATEGORY" wide />
            ))}
          </div>
        )}

        {stores.length === 0 ? (
          <EmptyState
            className="mt-8"
            icon={<Store />}
            title={all.length ? "Nenhuma loja com esses filtros" : "Ainda não há lojas nesta categoria"}
            description={
              all.length
                ? "Tente remover algum filtro para ver mais opções."
                : "Conhece algum comércio dessa área? Convide para entrar no RinoShop."
            }
            action={
              all.length ? (
                <Link href={`/categoria/${slug}`} className="font-semibold text-coral">
                  Limpar filtros
                </Link>
              ) : (
                <Link href="/cadastro/empresa" className="font-semibold text-coral">
                  Cadastrar um negócio
                </Link>
              )
            }
          />
        ) : (
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {rest.map((s) => (
              <StoreCard key={s.id} store={s} from="CATEGORY" />
            ))}
          </div>
        )}

        {others.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-3 font-display text-[22px] font-bold tracking-[-0.04em]">Outras categorias</h2>
            <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
              {others.map((c) => (
                <Link
                  key={c.slug}
                  href={`/categoria/${c.slug}`}
                  className="inline-flex shrink-0 items-center gap-2 rounded-full border-[.5px] border-line-2 bg-card py-1.5 pl-1.5 pr-4 text-[13px] font-medium text-fg-2 transition-colors hover:bg-raised hover:text-fg"
                >
                  <span
                    className="grid size-7 place-items-center rounded-full"
                    style={{ background: `color-mix(in srgb, ${c.color} 22%, transparent)`, color: c.color }}
                  >
                    <CategoryIcon name={c.icon} className="size-3.5" />
                  </span>
                  {c.name}
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </>
  );
}
