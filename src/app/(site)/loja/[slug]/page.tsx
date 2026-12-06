import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { after } from "next/server";
import { MessageCircle, Package } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { date } from "@/lib/format";
import { openState, parseHours, TIMEZONE } from "@/lib/hours";
import { getFavoriteIds, getSimilarStores, getStorePage, parseSource, recordStoreView } from "@/lib/queries/public";
import { getRatingDistribution, getStoreMenu } from "@/lib/queries/store-page";
import { cn, mapsLink, onlyDigits, splitTags, whatsappLink } from "@/lib/utils";
import { categoryEmoji, productEmoji } from "@/lib/visuals";
import { Rail } from "@/components/site/bits";
import { StoreActions } from "@/components/site/store-actions";
import { StoreCard } from "@/components/site/store-card";
import { CartPanel } from "@/components/site/cart/cart-panel";
import { CouponStrip } from "@/components/site/store/coupon-strip";
import { StoreMenu } from "@/components/site/store/menu";
import { StoreReviews } from "@/components/site/store/reviews";
import { StoreHeader } from "@/components/site/store/store-header";
import { StoreShell } from "@/components/site/store/store-shell";
import type { MenuProduct, StoreBasics, StoreContacts, StoreCoupon, StoreInfoData } from "@/components/site/store/types";

const FOOD = new Set(["restaurantes", "lanches", "pizzarias", "acai-e-doces", "padarias"]);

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

export default async function StorePage(props: PageProps<"/loja/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const store = await getStorePage(slug);
  if (!store) notFound();

  const source = parseSource(Array.isArray(sp.from) ? sp.from[0] : sp.from);
  const [user, h, similar, menu, dist] = await Promise.all([
    getCurrentUser(),
    headers(),
    getSimilarStores(store.id, store.category.slug),
    getStoreMenu(store.id),
    getRatingDistribution(store.id),
  ]);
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
  const weekday = new Date().toLocaleDateString("en-US", { timeZone: TIMEZONE, weekday: "short" });
  const todayIdx = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(weekday);
  const waPhone = onlyDigits(store.whatsapp) ? store.whatsapp : null;

  const basics: StoreBasics = {
    id: store.id,
    slug: store.slug,
    name: store.name,
    brandColor: store.brandColor,
    source,
    whatsapp: waPhone,
    address: store.address || null,
    neighborhood: store.neighborhood,
    open: state.open,
    openLabel: state.label,
    deliveryAvailable: store.deliveryAvailable,
    pickupAvailable: store.pickupAvailable,
    deliveryFee: store.deliveryFee,
    deliveryTimeMin: store.deliveryTimeMin,
    deliveryTimeMax: store.deliveryTimeMax,
  };

  const contacts: StoreContacts = {
    whatsapp: whatsappLink(store.whatsapp, `Olá! Encontrei a ${store.name} no RinoShop e gostaria de mais informações.`),
    phone: store.phone ? `tel:+55${onlyDigits(store.phone).replace(/^55/, "")}` : null,
    phoneLabel: store.phone,
    maps: store.address ? mapsLink(store.address, store.city, store.state) : null,
    instagram: instagramUrl(store.instagram),
    website: store.website,
  };

  const info: StoreInfoData = {
    address: store.address ? `${store.address} — ${store.neighborhood}, ${store.city}/${store.state}` : null,
    description: store.description,
    todayIdx,
    hours: parseHours(store.openingHours),
    since: date(store.createdAt, { month: "long", year: "numeric" }),
    priceLevel: store.priceLevel,
    contacts,
  };

  const products: MenuProduct[] = menu.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    price: p.price,
    promoPrice: p.promoPrice,
    imageUrl: p.imageUrl,
    section: p.section,
    available: p.available,
    featured: p.featured,
    emoji: productEmoji(p, store.category),
  }));

  const coupons: StoreCoupon[] = store.coupons.map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    description: c.description,
    discountType: c.discountType,
    discountValue: c.discountValue,
    minOrder: c.minOrder,
    endsAt: c.endsAt ? c.endsAt.toISOString() : null,
  }));

  const coverEmoji = categoryEmoji(store.category);
  const extraEmojis = [...new Set(products.map((p) => p.emoji))].filter((e) => e !== coverEmoji).slice(0, 2);

  const menuTitle = FOOD.has(store.category.slug) ? "Cardápio" : "Catálogo";
  const loginHref = `/entrar?next=${encodeURIComponent(`/loja/${store.slug}`)}`;

  const contactCard = (
    <div className="sticky top-[calc(var(--rs-header,64px)+16px)] rounded-[26px] border-[.5px] border-line-2 bg-card p-5 shadow-mat">
      <span className="grid size-11 place-items-center rounded-2xl bg-sunken text-fg-2">
        <MessageCircle className="size-5" />
      </span>
      <h2 className="mt-3 font-display text-[19px] font-bold tracking-[-0.035em]">Pedidos direto com a loja</h2>
      <p className="mt-1 text-[13.5px] text-fg-3">Esta loja ainda não recebe pedidos pela sacola. Fale com ela por aqui:</p>
      <StoreActions
        storeId={store.id}
        source={source}
        phone={contacts.phone}
        maps={contacts.maps}
        instagram={contacts.instagram}
        website={contacts.website}
        layout="grid"
        className="mt-4 !grid-cols-1"
      />
    </div>
  );

  return (
    <StoreShell store={basics} products={products} coupons={coupons} info={info} tags={splitTags(store.tags)}>
      <div className="mx-auto max-w-[1240px] px-4 pb-8 pt-0 sm:px-6 sm:pt-5 lg:px-8">
        <StoreHeader
          store={store}
          emoji={coverEmoji}
          extraEmojis={extraEmojis}
          favorite={favorites.has(store.id)}
          source={source}
          contacts={contacts}
        />

        <div className={cn("xl:grid xl:grid-cols-[minmax(0,1fr)_340px] xl:gap-10")}>
          <div className="min-w-0">
            {!waPhone && (
              <p className="mt-6 rounded-[20px] border-[.5px] border-line-2 bg-sunken p-4 text-[13.5px] text-fg-2 xl:hidden">
                Esta loja ainda não recebe pedidos pela sacola do RinoShop — use os botões de contato acima.
              </p>
            )}

            <CouponStrip />

            {products.length === 0 ? (
              <section className="mt-10">
                <h2 className="mb-4 font-display text-[26px] font-bold tracking-[-0.045em]">{menuTitle}</h2>
                <div className="grid justify-items-center gap-2 rounded-[26px] border-[.5px] border-dashed border-line-2 px-6 py-12 text-center">
                  <Package className="size-6 text-fg-3" />
                  <p className="font-medium">{menuTitle} em breve</p>
                  <p className="max-w-sm text-[13.5px] text-fg-3">Chame a loja no WhatsApp para saber o que tem disponível hoje.</p>
                </div>
              </section>
            ) : (
              <StoreMenu title={menuTitle} />
            )}

            <StoreReviews
              storeId={store.id}
              ratingAvg={store.ratingAvg}
              ratingCount={store.ratingCount}
              dist={dist}
              reviews={store.reviews}
              userId={user?.id ?? null}
              isOwner={user?.id === store.ownerId}
              loginHref={loginHref}
            />
          </div>

          <aside className="hidden pt-8 xl:block" aria-label="Sua sacola">
            <CartPanel fallback={contactCard} />
          </aside>
        </div>

        {similar.length > 0 && (
          <section className="mt-16">
            <div className="eyebrow mb-1.5 !text-fg-3">Mais {store.category.name.toLowerCase()} na cidade</div>
            <h2 className="mb-4 font-display text-[26px] font-bold tracking-[-0.045em] sm:text-[30px]">Parecidos com {store.name}</h2>
            <Rail>
              {similar.map((s) => (
                <StoreCard key={s.id} store={s} from="CATEGORY" className="w-[264px] shrink-0 snap-start sm:w-[280px]" />
              ))}
            </Rail>
          </section>
        )}
      </div>
    </StoreShell>
  );
}
