import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { BadgeCheck, ChevronLeft, Clock, Info, MapPin, MessageSquareText, Package, ShoppingBag, Star, TicketPercent } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { WEEKDAYS } from "@/lib/constants";
import { date, relative } from "@/lib/format";
import { openState, parseHours } from "@/lib/hours";
import {
  getFavoriteIds,
  getSimilarStores,
  getStorePage,
  parseSource,
  recordStoreView,
  type CouponCardData,
  type StorePageData,
} from "@/lib/queries/public";
import { cn, mapsLink, onlyDigits, slugify, splitTags, whatsappLink } from "@/lib/utils";
import { StoreCover, StoreLogo } from "@/components/brand/store-visuals";
import { CategoryIcon } from "@/components/brand/category-icon";
import { CouponCard } from "@/components/site/coupon-card";
import { DeliveryInfo, OpenPill, Price, Rail, ratingText } from "@/components/site/bits";
import { FavoriteButton } from "@/components/site/favorite-button";
import { ReviewForm } from "@/components/site/review-form";
import { SectionTabs } from "@/components/site/section-tabs";
import { StoreActions } from "@/components/site/store-actions";
import { StoreCard } from "@/components/site/store-card";

export async function generateMetadata(props: PageProps<"/loja/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const store = await getStorePage(slug);
  if (!store) return { title: "Loja não encontrada" };
  const description = (store.tagline ? `${store.tagline}. ` : "") + (store.description || `${store.category.name} em Rinópolis.`);
  return {
    title: `${store.name} — ${store.category.name} em Rinópolis`,
    description: description.slice(0, 160),
    openGraph: {
      title: store.name,
      description: description.slice(0, 160),
      images: store.coverUrl ? [store.coverUrl] : store.logoUrl ? [store.logoUrl] : undefined,
    },
  };
}

function instagramUrl(handle: string | null) {
  if (!handle) return null;
  if (/^https?:\/\//.test(handle)) return handle;
  return `https://instagram.com/${handle.replace(/^@/, "").trim()}`;
}

function groupProducts(products: StorePageData["products"]) {
  const groups = new Map<string, StorePageData["products"]>();
  const featured = products.filter((p) => p.featured);
  for (const p of products) {
    const key = p.section?.trim() || "Outros";
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  const list = [...groups.entries()].map(([label, items]) => ({ id: `sec-${slugify(label)}`, label, items }));
  // "Destaques" só quando há seções diferentes e itens marcados
  if (featured.length && list.length > 1 && !groups.has("Destaques")) {
    list.unshift({ id: "sec-destaques", label: "Destaques", items: featured });
  }
  return list;
}

export default async function StorePage(props: PageProps<"/loja/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const store = await getStorePage(slug);
  if (!store) notFound();

  const source = parseSource(Array.isArray(sp.from) ? sp.from[0] : sp.from);
  const [user, h, similar] = await Promise.all([getCurrentUser(), headers(), getSimilarStores(store.id, store.category.slug)]);
  const favorites = await getFavoriteIds(user?.id);

  // VIEW registrado no servidor, uma vez por visita
  const viewer = {
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local",
    ua: h.get("user-agent") ?? "",
    prefetch: Boolean(h.get("next-router-prefetch")) || h.get("purpose") === "prefetch",
    visitor: user?.id ?? null,
  };
  after(() => recordStoreView(store.id, source, viewer));

  const state = openState(store.openingHours);
  const hours = parseHours(store.openingHours);
  const today = new Date().toLocaleDateString("en-US", { timeZone: "America/Sao_Paulo", weekday: "short" });
  const todayIdx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(today);
  const tags = splitTags(store.tags);
  const sections = groupProducts(store.products);
  const myReview = user ? store.reviews.find((r) => r.userId === user.id) : undefined;
  const dist = [5, 4, 3, 2, 1].map((n) => ({ n, count: store.reviews.filter((r) => r.rating === n).length }));
  const maxDist = Math.max(1, ...dist.map((d) => d.count));
  const wa = whatsappLink(store.whatsapp, `Olá! Encontrei a ${store.name} no RinoShop e gostaria de mais informações.`);
  const tel = store.phone ? `tel:+55${onlyDigits(store.phone).replace(/^55/, "")}` : null;
  const maps = store.address ? mapsLink(store.address, store.city, store.state) : null;
  const coupons: CouponCardData[] = store.coupons.map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    discountType: c.discountType,
    discountValue: c.discountValue,
    minOrder: c.minOrder,
    endsAt: c.endsAt,
    store: {
      id: store.id,
      slug: store.slug,
      name: store.name,
      logoUrl: store.logoUrl,
      brandColor: store.brandColor,
      category: store.category,
    },
  }));
  const loginHref = `/entrar?next=${encodeURIComponent(`/loja/${store.slug}`)}`;

  return (
    <div className="mx-auto max-w-[1240px] px-4 pb-6 pt-3 sm:px-6 sm:pt-5 lg:px-8">
      {/* CAPA */}
      <StoreCover
        coverUrl={store.coverUrl}
        color={store.brandColor}
        className="-mx-4 h-[170px] sm:mx-0 sm:h-[240px] sm:rounded-[30px] lg:h-[280px]"
      >
        <div className="absolute inset-x-0 top-0 flex items-center justify-between p-3 sm:p-4">
          <Link
            href="/"
            className="inline-flex h-10 items-center gap-1 rounded-full bg-black/45 pl-2.5 pr-3.5 text-[13px] font-medium text-white backdrop-blur-md transition-colors hover:bg-black/60"
          >
            <ChevronLeft className="size-4" /> Voltar
          </Link>
          <FavoriteButton storeId={store.id} initial={favorites.has(store.id)} source={source} />
        </div>
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent" />
      </StoreCover>

      {/* CABEÇALHO */}
      <header className="relative -mt-12 px-1 sm:-mt-14 sm:px-6">
        <StoreLogo
          name={store.name}
          logoUrl={store.logoUrl}
          color={store.brandColor}
          size={96}
          className="ring-4 ring-bg max-sm:!size-[84px] max-sm:!text-[30px]"
        />
        <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0 animate-fade-up">
            <div className="flex flex-wrap items-center gap-2">
              <OpenPill open={state.open} label={state.label} />
              <Link
                href={`/categoria/${store.category.slug}?from=CATEGORY`}
                className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-2.5 py-1 text-[11.5px] font-semibold transition-colors hover:bg-raised"
                style={{ color: store.category.color }}
              >
                <CategoryIcon name={store.category.icon} className="size-3.5" />
                {store.category.name}
              </Link>
            </div>
            <h1 className="mt-3 flex flex-wrap items-center gap-x-2 font-display text-[34px] font-bold leading-[0.98] tracking-[-0.05em] sm:text-[50px]">
              {store.name}
              {store.verified && (
                <span title="Loja verificada pelo RinoShop" className="inline-flex">
                  <BadgeCheck className="size-7 text-sky sm:size-9" aria-label="Loja verificada" />
                </span>
              )}
            </h1>
            {store.tagline && <p className="mt-2 text-[15.5px] text-fg-2 sm:text-[17px]">{store.tagline}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13.5px] text-fg-2">
              <a href="#avaliacoes" className="inline-flex items-center gap-1 hover:text-fg">
                <Star className="size-4 fill-amber text-amber" />
                {store.ratingCount ? (
                  <>
                    <b className="font-semibold text-fg">{ratingText(store.ratingAvg)}</b>
                    <span className="text-fg-3">
                      ({store.ratingCount} {store.ratingCount === 1 ? "avaliação" : "avaliações"})
                    </span>
                  </>
                ) : (
                  <span className="text-fg-3">Sem avaliações ainda</span>
                )}
              </a>
              <span className="text-fg-3">·</span>
              <span className="inline-flex items-center gap-1">
                <MapPin className="size-3.5 text-fg-3" /> {store.neighborhood}
              </span>
              <span className="text-fg-3">·</span>
              <DeliveryInfo store={store} />
              <span className="text-fg-3">·</span>
              <span title="Faixa de preço" className="font-mono text-[12.5px] tracking-wider">
                {"$".repeat(store.priceLevel)}
                <span className="text-fg-3">{"$".repeat(Math.max(0, 4 - store.priceLevel))}</span>
              </span>
            </div>
          </div>
          <StoreActions
            storeId={store.id}
            source={source}
            whatsapp={wa}
            phone={tel}
            maps={maps}
            instagram={instagramUrl(store.instagram)}
            website={store.website}
            className="lg:max-w-[560px] lg:justify-end"
          />
        </div>
        {tags.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {tags.slice(0, 10).map((t) => (
              <Link
                key={t}
                href={`/buscar?q=${encodeURIComponent(t)}`}
                className="rounded-full border-[.5px] border-line-2 px-3 py-1 text-[12.5px] text-fg-2 transition-colors hover:bg-hover hover:text-fg"
              >
                #{t}
              </Link>
            ))}
          </div>
        )}
      </header>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-8">
        <div className="min-w-0">
          {/* CUPONS */}
          {coupons.length > 0 && (
            <section className="mb-12">
              <h2 className="mb-4 flex items-center gap-2 font-display text-[24px] font-bold tracking-[-0.04em]">
                <TicketPercent className="size-5 text-coral" /> Cupons desta loja
              </h2>
              <Rail className="pt-1">
                {coupons.map((c, i) => (
                  <CouponCard key={c.id} coupon={c} index={i} source={source} className="w-[270px] shrink-0 snap-start" />
                ))}
              </Rail>
            </section>
          )}

          {/* CATÁLOGO */}
          <section aria-labelledby="catalogo">
            <h2 id="catalogo" className="mb-4 flex items-center gap-2 font-display text-[24px] font-bold tracking-[-0.04em]">
              <ShoppingBag className="size-5 text-amber" /> Catálogo
            </h2>
            {sections.length === 0 ? (
              <div className="grid justify-items-center gap-2 rounded-[24px] border-[.5px] border-dashed border-line-2 px-6 py-10 text-center">
                <Package className="size-6 text-fg-3" />
                <p className="font-medium">Catálogo em breve</p>
                <p className="max-w-sm text-[13.5px] text-fg-3">
                  Chame no WhatsApp para saber o que tem disponível hoje.
                </p>
              </div>
            ) : (
              <>
                <SectionTabs sections={sections.map((s) => ({ id: s.id, label: s.label, count: s.items.length }))} />
                <div className="mt-5 grid gap-9">
                  {sections.map((sec) => (
                    <div key={sec.id} id={sec.id} className="scroll-mt-[136px]">
                      <h3 className="mb-3 font-display text-[19px] font-bold tracking-[-0.03em]">{sec.label}</h3>
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {sec.items.map((p) => (
                          <ProductCard
                            key={`${sec.id}-${p.id}`}
                            product={p}
                            color={store.brandColor}
                            anchor={sec.id !== "sec-destaques"}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {/* AVALIAÇÕES */}
          <section id="avaliacoes" className="mt-14 scroll-mt-24">
            <h2 className="mb-4 flex items-center gap-2 font-display text-[24px] font-bold tracking-[-0.04em]">
              <MessageSquareText className="size-5 text-lavender" /> Avaliações
            </h2>
            <div className="grid gap-4 sm:grid-cols-[200px_1fr]">
              <div className="rounded-[24px] bg-amber p-5 text-ink shadow-vivid">
                <div className="font-mono text-[11px] uppercase tracking-[.12em] opacity-75">Nota geral</div>
                <div className="mt-3 font-display text-[52px] font-bold leading-none tracking-[-0.05em]">
                  {store.ratingCount ? ratingText(store.ratingAvg) : "—"}
                </div>
                <div className="mt-2 flex gap-0.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star
                      key={n}
                      className={cn("size-4", n <= Math.round(store.ratingAvg) ? "fill-ink text-ink" : "text-ink/30")}
                    />
                  ))}
                </div>
                <div className="mt-1 text-[12.5px] opacity-70">
                  {store.ratingCount} {store.ratingCount === 1 ? "avaliação" : "avaliações"}
                </div>
              </div>
              <div className="grid content-center gap-1.5 rounded-[24px] border-[.5px] border-line-2 bg-card p-5">
                {dist.map((d) => (
                  <div key={d.n} className="flex items-center gap-3 text-[12.5px]">
                    <span className="w-3 font-mono text-fg-3">{d.n}</span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-sunken">
                      <div className="h-full rounded-full bg-amber" style={{ width: `${(d.count / maxDist) * 100}%` }} />
                    </div>
                    <span className="w-6 text-right font-mono text-fg-3">{d.count}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <ReviewForm
                key={myReview ? `${myReview.rating}-${myReview.comment}` : "new"}
                storeId={store.id}
                existing={myReview ? { rating: myReview.rating, comment: myReview.comment } : null}
                loggedIn={Boolean(user)}
                isOwner={user?.id === store.ownerId}
                loginHref={loginHref}
              />
            </div>

            {store.reviews.length > 0 && (
              <ul className="mt-4 grid gap-2.5">
                {store.reviews.map((r) => (
                  <li key={r.id} className="rounded-[22px] border-[.5px] border-line bg-card p-4">
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken font-display text-[14px] font-bold">
                        {r.user.name.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="grid min-w-0 flex-1 leading-tight">
                        <b className="truncate text-[14px] font-semibold">
                          {r.user.name.split(" ")[0]}
                          {r.userId === user?.id && <span className="ml-1.5 text-[11.5px] font-medium text-fg-3">(você)</span>}
                        </b>
                        <span className="text-[12px] text-fg-3">{relative(r.createdAt)}</span>
                      </div>
                      <span className="inline-flex gap-0.5" aria-label={`${r.rating} de 5 estrelas`}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star key={n} className={cn("size-3.5", n <= r.rating ? "fill-amber text-amber" : "text-fg-3/40")} />
                        ))}
                      </span>
                    </div>
                    {r.comment && <p className="mt-3 text-[14px] leading-relaxed text-fg-2">{r.comment}</p>}
                    {r.reply && (
                      <div className="mt-3 rounded-2xl bg-sunken p-3 text-[13px]">
                        <div className="eyebrow mb-1 !text-[10px]">Resposta da loja</div>
                        <p className="text-fg-2">{r.reply}</p>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* LATERAL: informações */}
        <aside className="grid content-start gap-4 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-[26px] border-[.5px] border-line-2 bg-card p-5 shadow-mat">
            <div className="flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 font-display text-[18px] font-bold tracking-[-0.03em]">
                <Clock className="size-4 text-fg-3" /> Horários
              </h2>
              <OpenPill open={state.open} />
            </div>
            <dl className="mt-4 grid gap-0.5 text-[13.5px]">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const slots = hours[String(d)] ?? [];
                const isToday = d === todayIdx;
                return (
                  <div
                    key={d}
                    className={cn(
                      "flex items-center justify-between gap-3 rounded-xl px-3 py-1.5",
                      isToday && "bg-sunken font-semibold text-fg",
                    )}
                  >
                    <dt className={cn(isToday ? "text-fg" : "text-fg-2")}>
                      {WEEKDAYS[d]}
                      {isToday && <span className="ml-1.5 text-[11px] font-medium text-coral">hoje</span>}
                    </dt>
                    <dd className={cn("font-mono text-[12.5px]", slots.length ? "text-fg" : "text-fg-3")}>
                      {slots.length ? slots.map(([a, b]) => `${a}–${b}`).join(" · ") : "Fechado"}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </div>

          <div className="rounded-[26px] border-[.5px] border-line-2 bg-card p-5 shadow-mat">
            <h2 className="flex items-center gap-2 font-display text-[18px] font-bold tracking-[-0.03em]">
              <Info className="size-4 text-fg-3" /> Sobre
            </h2>
            {store.description && <p className="mt-3 text-[14px] leading-relaxed text-fg-2">{store.description}</p>}
            <dl className="mt-4 grid gap-3 text-[13.5px]">
              {store.address && (
                <div>
                  <dt className="eyebrow !text-[10px] !text-fg-3">Endereço</dt>
                  <dd className="mt-0.5">
                    {store.address} — {store.neighborhood}, {store.city}/{store.state}
                  </dd>
                </div>
              )}
              <div>
                <dt className="eyebrow !text-[10px] !text-fg-3">Atendimento</dt>
                <dd className="mt-0.5 flex flex-wrap gap-1.5">
                  {store.deliveryAvailable && (
                    <span className="rounded-full bg-mint/15 px-2.5 py-0.5 text-[12px] font-semibold text-mint">Entrega</span>
                  )}
                  {store.pickupAvailable && (
                    <span className="rounded-full bg-sky/15 px-2.5 py-0.5 text-[12px] font-semibold text-sky">Retirada</span>
                  )}
                  {!store.deliveryAvailable && !store.pickupAvailable && <span className="text-fg-3">No local</span>}
                </dd>
              </div>
              {store.deliveryAvailable && (
                <div>
                  <dt className="eyebrow !text-[10px] !text-fg-3">Entrega</dt>
                  <dd className="mt-0.5">
                    <DeliveryInfo store={store} />
                  </dd>
                </div>
              )}
              {store.phone && (
                <div>
                  <dt className="eyebrow !text-[10px] !text-fg-3">Telefone</dt>
                  <dd className="mt-0.5 font-mono text-[13px]">{store.phone}</dd>
                </div>
              )}
              <div>
                <dt className="eyebrow !text-[10px] !text-fg-3">No RinoShop desde</dt>
                <dd className="mt-0.5">{date(store.createdAt, { month: "long", year: "numeric" })}</dd>
              </div>
            </dl>
          </div>
        </aside>
      </div>

      {similar.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-4 font-display text-[24px] font-bold tracking-[-0.04em]">Parecidos com {store.name}</h2>
          <Rail>
            {similar.map((s) => (
              <StoreCard key={s.id} store={s} from="CATEGORY" className="w-[264px] shrink-0 snap-start sm:w-[280px]" />
            ))}
          </Rail>
        </section>
      )}
    </div>
  );
}

function ProductCard({
  product: p,
  color,
  anchor,
}: {
  product: StorePageData["products"][number];
  color: string;
  anchor: boolean;
}) {
  const promo = p.promoPrice != null && p.promoPrice < p.price;
  const off = promo ? Math.round((1 - p.promoPrice! / p.price) * 100) : 0;
  return (
    <article
      id={anchor ? `p-${p.id}` : undefined}
      className="group flex scroll-mt-[150px] gap-3 rounded-[22px] border-[.5px] border-line bg-card p-3 transition-colors hover:border-line-2 target:border-amber target:ring-2 target:ring-amber/40"
    >
      {p.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={p.imageUrl} alt={p.name} className="size-[84px] shrink-0 rounded-2xl object-cover" />
      ) : (
        <span
          className="relative grid size-[84px] shrink-0 place-items-center overflow-hidden rounded-2xl font-display text-[30px] font-bold"
          style={{ background: `color-mix(in srgb, ${color} 20%, var(--color-sunken))`, color }}
          aria-hidden
        >
          {p.name.slice(0, 1)}
          <i
            className="absolute inset-0 opacity-40"
            style={{
              backgroundImage: `radial-gradient(color-mix(in srgb, ${color} 60%, transparent) 1px, transparent 1.4px)`,
              backgroundSize: "10px 10px",
              maskImage: "linear-gradient(135deg, transparent 40%, #000)",
            }}
          />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h4 className="text-[14.5px] font-semibold leading-snug">{p.name}</h4>
          {off > 0 && (
            <span className="shrink-0 rounded-full bg-mint/15 px-2 py-0.5 text-[11px] font-bold text-mint">-{off}%</span>
          )}
        </div>
        {p.description && <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-fg-3">{p.description}</p>}
        <div className="mt-auto pt-2 text-[14px]">
          {p.price === 0 && !promo ? <span className="font-semibold text-mint">Grátis</span> : <Price price={p.price} promoPrice={p.promoPrice} />}
        </div>
      </div>
    </article>
  );
}
