import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Pencil, Plus, Search, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { cn, normalize } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";
import { Emoji } from "@/components/brand/emoji";
import { ItemArt } from "@/components/site/item-art";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/misc";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { toggleProductAvailable } from "./actions";

export const metadata: Metadata = { title: "Produtos" };

const SAVED: Record<string, string> = {
  novo: "Produto cadastrado! Ele já aparece na sua página.",
  editado: "Produto atualizado.",
  removido: "Produto excluído.",
};

type Product = Awaited<ReturnType<typeof db.product.findMany>>[number];

const FILTERS = [
  { key: "todos", emoji: "🛍️", label: "Todos", test: () => true },
  { key: "venda", emoji: "✅", label: "À venda", test: (p: Product) => p.available },
  { key: "esgotados", emoji: "⏳", label: "Esgotados", test: (p: Product) => !p.available },
  { key: "promo", emoji: "🔥", label: "Em promoção", test: (p: Product) => p.promoPrice != null && p.promoPrice < p.price },
  { key: "destaques", emoji: "⭐", label: "Destaques", test: (p: Product) => p.featured },
] as const;

export default async function ProdutosPage({ searchParams }: PageProps<"/painel/produtos">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [products, limits] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ section: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    getStoreLimits(store.id),
  ]);
  const reached = limits.maxProducts != null && products.length >= limits.maxProducts;

  const filterKey = FILTERS.some((f) => f.key === sp.filtro) ? String(sp.filtro) : "todos";
  const filter = FILTERS.find((f) => f.key === filterKey)!;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const nq = normalize(q);
  const shown = products.filter(
    (p) => filter.test(p) && (!nq || normalize(`${p.name} ${p.section} ${p.tags}`).includes(nq)),
  );

  const sections = new Map<string, Product[]>();
  for (const p of shown) sections.set(p.section, [...(sections.get(p.section) ?? []), p]);
  const noPhoto = products.filter((p) => !p.imageUrl);

  const href = (filtro: string, busca = q) => {
    const u = new URLSearchParams();
    if (filtro !== "todos") u.set("filtro", filtro);
    if (busca) u.set("q", busca);
    const s = u.toString();
    return s ? `/painel/produtos?${s}` : "/painel/produtos";
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader
        eyebrow="Catálogo"
        emoji="🛍️"
        title="Produtos e serviços"
        description="O que você vende, com preço e foto. Organize por seções — como num cardápio."
        actions={
          reached ? (
            <ButtonLink href="/painel/plano" variant="coral">
              Aumentar limite
            </ButtonLink>
          ) : (
            <ButtonLink href="/painel/produtos/novo" size="lg">
              <Plus className="size-4" /> Novo produto
            </ButtonLink>
          )
        }
      />
      <SavedToast message={SAVED[String(sp.salvo)]} />
      <LimitMeter used={products.length} max={limits.maxProducts} noun="produtos" />

      {products.length === 0 ? (
        <EmptyCatalog />
      ) : (
        <>
          {/* filtros com contagem + busca */}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-center">
            <nav aria-label="Filtrar produtos" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
              {FILTERS.map((f) => {
                const n = products.filter(f.test).length;
                const active = f.key === filterKey;
                if (n === 0 && f.key !== "todos" && !active) return null;
                return (
                  <Link
                    key={f.key}
                    href={href(f.key)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border pl-2 pr-3 text-[13px] font-semibold transition-colors",
                      active ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-white text-fg hover:border-fg-3/40",
                    )}
                  >
                    <Emoji char={f.emoji} className="text-[18px]" />
                    {f.label}
                    <span
                      className={cn(
                        "min-w-5 rounded-full px-1.5 text-center text-[11.5px] tabular-nums",
                        active ? "bg-coral text-white" : "bg-sunken text-fg-2",
                      )}
                    >
                      {n}
                    </span>
                  </Link>
                );
              })}
            </nav>
            <form action="/painel/produtos" className="relative" role="search">
              {filterKey !== "todos" && <input type="hidden" name="filtro" value={filterKey} />}
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-3" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Buscar no catálogo"
                aria-label="Buscar produto"
                className="h-10 w-full rounded-full border border-line-2 bg-white pl-10 pr-10 text-[14px] text-ink outline-none placeholder:text-fg-3 focus:border-coral/60 focus:ring-2 focus:ring-coral/10"
              />
              {q && (
                <Link
                  href={href(filterKey, "")}
                  aria-label="Limpar busca"
                  className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
                >
                  <X className="size-4" />
                </Link>
              )}
            </form>
          </div>

          {/* fotos faltando: produtos com foto chamam mais atenção */}
          {noPhoto.length > 0 && filterKey === "todos" && !q && (
            <Link
              href={`/painel/produtos/${noPhoto[0].id}`}
              className="group flex items-center gap-3.5 rounded-2xl border border-amber/40 bg-[#FFF8E6] p-3.5 pr-4 transition-colors hover:bg-[#FFF2D1]"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white">
                <Emoji char="✨" className="text-[24px]" />
              </span>
              <span className="grid min-w-0 flex-1 leading-snug">
                <b className="text-[14px] font-semibold text-ink">
                  {noPhoto.length === products.length
                    ? "Nenhum produto tem foto ainda"
                    : `${noPhoto.length} ${noPhoto.length === 1 ? "produto está" : "produtos estão"} sem foto`}
                </b>
                <span className="text-[12.5px] text-fg-2">
                  Enquanto isso mostramos uma ilustração — mas foto de verdade dá água na boca.
                </span>
              </span>
              <span className="hidden shrink-0 items-center gap-0.5 text-[13px] font-semibold text-coral sm:inline-flex">
                Adicionar foto <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
              <ChevronRight className="size-5 shrink-0 text-coral sm:hidden" />
            </Link>
          )}

          {/* atalhos para as seções */}
          {sections.size > 1 && (
            <nav aria-label="Seções do catálogo" className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:px-0">
              {[...sections.entries()].map(([section, items]) => (
                <a
                  key={section}
                  href={`#secao-${slugify(section)}`}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-[12.5px] font-medium text-fg-2 ring-1 ring-line transition-colors hover:text-coral hover:ring-coral/40"
                >
                  {section}
                  <span className="tabular-nums text-fg-3">{items.length}</span>
                </a>
              ))}
            </nav>
          )}

          {shown.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-2xl border border-dashed border-line-2 bg-white px-6 py-10 text-center">
              <Emoji char="🔍" className="text-[44px]" />
              <p className="mt-1 text-[16px] font-semibold text-ink">Nada por aqui</p>
              <p className="max-w-sm text-[13.5px] text-fg-2">
                {q ? `Nenhum produto com “${q}”` : "Nenhum produto neste filtro"}. Tente outro filtro ou busca.
              </p>
              <ButtonLink href="/painel/produtos" variant="outline" className="mt-2">
                Ver todos
              </ButtonLink>
            </div>
          ) : (
            [...sections.entries()].map(([section, items]) => (
              <section key={section} id={`secao-${slugify(section)}`} className="grid scroll-mt-20 gap-3">
                <h2 className="flex items-center gap-2 text-[17px] font-bold tracking-[-0.01em] text-ink">
                  <Emoji char={productEmoji(items[0], store.category)} className="text-[22px]" />
                  {section}
                  <span className="rounded-full bg-white px-2 py-px text-xs font-semibold text-fg-2 ring-1 ring-line tabular-nums">
                    {items.length}
                  </span>
                </h2>
                <ul className="grid gap-3 md:grid-cols-2">
                  {items.map((p) => (
                    <ProductCard key={p.id} product={p} emoji={productEmoji(p, store.category)} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

function ProductCard({ product: p, emoji }: { product: Product; emoji: string }) {
  const promo = p.promoPrice != null && p.promoPrice < p.price;
  const off = promo ? Math.round((1 - p.promoPrice! / p.price) * 100) : 0;
  return (
    <li
      className={cn(
        "grid overflow-hidden rounded-2xl border bg-white transition-shadow hover:shadow-mat",
        p.available ? "border-line" : "border-dashed border-line-2",
      )}
    >
      <Link href={`/painel/produtos/${p.id}`} className="flex gap-3.5 p-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {p.featured && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF4D6] px-1.5 py-px text-[11px] font-semibold text-[#8a5a00]">
                <Emoji char="⭐" className="text-[11px]" /> Destaque
              </span>
            )}
            {!p.available && (
              <span className="rounded-full bg-sunken px-1.5 py-px text-[11px] font-semibold text-fg-2">Esgotado</span>
            )}
          </div>
          <p className={cn("mt-0.5 line-clamp-2 text-[15px] font-semibold leading-snug", p.available ? "text-ink" : "text-fg-2")}>
            {p.name}
          </p>
          {p.description && <p className="mt-0.5 line-clamp-1 text-[12.5px] text-fg-2">{p.description}</p>}
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[14px]">
            {promo ? (
              <>
                <b className="font-semibold text-[#2e7d4f]">{money(p.promoPrice!)}</b>
                <s className="text-[12px] text-fg-3">{money(p.price)}</s>
                <span className="rounded bg-mint px-1 py-px text-[10.5px] font-bold text-white">-{off}%</span>
              </>
            ) : (
              <b className="font-semibold text-ink">{money(p.price)}</b>
            )}
          </p>
        </div>
        <ItemArt
          name={p.name}
          imageUrl={p.imageUrl}
          emoji={emoji}
          dim={!p.available}
          rounded="rounded-xl"
          className="size-[88px]"
        />
      </Link>
      <div className="flex items-center justify-between gap-2 border-t border-line px-2 py-1.5">
        <AvailabilityToggle available={p.available} action={toggleProductAvailable.bind(null, p.id)} name={p.name} />
        <Link
          href={`/painel/produtos/${p.id}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-coral transition-colors hover:bg-coral-soft"
        >
          <Pencil className="size-3.5" /> Editar
        </Link>
      </div>
    </li>
  );
}

function EmptyCatalog() {
  return (
    <section className="grid justify-items-center gap-2 rounded-2xl border border-line bg-white px-6 py-12 text-center">
      <span className="grid size-24 place-items-center rounded-full bg-sunken">
        <Emoji char="🛍️" className="text-[56px]" />
      </span>
      <p className="mt-2 text-[20px] font-bold text-ink">Monte seu cardápio</p>
      <p className="max-w-sm text-[14px] text-fg-2">
        Cadastre seus produtos mais vendidos com foto e preço. Lojas com produtos recebem bem mais contatos.
      </p>
      <ButtonLink href="/painel/produtos/novo" size="lg" className="mt-3">
        <Plus className="size-4" /> Cadastrar o primeiro
      </ButtonLink>
    </section>
  );
}

function slugify(s: string) {
  return normalize(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "secao";
}
