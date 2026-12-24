import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { AD_TYPES } from "@/lib/constants";
import { splitTags } from "@/lib/utils";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { PromotionWizard } from "@/components/painel/promotion-wizard";
import { getAdRemainingSlots, localDayKey, todayKey } from "@/lib/queries/merchant";
import { checkAvailability, createPromotionCheckout, findNextFreeStart } from "../actions";
import { adTemplates } from "@/lib/ad-templates";
import { isAndroidApp } from "@/lib/app-mode-server";
import { AppUnavailable } from "@/components/painel/app-unavailable";

export const metadata: Metadata = { title: "Novo destaque" };

export default async function NovoDestaquePage({ searchParams }: PageProps<"/painel/destaques/novo">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  if (await isAndroidApp()) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
        <BigHeader eyebrow="Atrair clientes" title="Novo destaque" />
        <AppUnavailable what="seus destaques" />
      </div>
    );
  }
  const now = new Date();
  const from = typeof sp.de === "string" ? sp.de : null;
  const [adProducts, coupons, products, previous] = await Promise.all([
    db.adProduct.findMany({ where: { active: true } }),
    db.coupon.findMany({
      where: { storeId: store.id, userId: null, active: true, OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      select: { id: true, code: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
    // modelos prontos: produtos à venda (remédio com receita nunca vai para anúncio)
    db.product.findMany({
      where: { storeId: store.id, available: true, requiresPrescription: false },
      select: { id: true, name: true, price: true, promoPrice: true, imageUrl: true, priceType: true },
      orderBy: [{ featured: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
      take: 40,
    }),
    // "Repetir" / "Renovar": só um destaque da própria loja
    from
      ? db.promotion.findFirst({ where: { id: from, storeId: store.id }, include: { adProduct: { select: { type: true } } } })
      : null,
  ]);
  const startParam = typeof sp.inicio === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.inicio) ? sp.inicio : null;
  const initial = previous
    ? {
        type: previous.adProduct.type,
        title: previous.title,
        subtitle: previous.subtitle,
        bgColor: previous.bgColor,
        imageUrl: previous.imageUrl ?? "",
        ctaLabel: previous.ctaLabel,
        // cupom vencido ou desligado não volta
        couponId: coupons.some((c) => c.id === previous.couponId) ? (previous.couponId ?? "") : "",
        days: previous.days,
        startDay: startParam && startParam > todayKey() ? startParam : todayKey(),
      }
    : undefined;
  adProducts.sort((a, b) => AD_TYPES.indexOf(a.type as never) - AD_TYPES.indexOf(b.type as never));
  const ads = await Promise.all(
    adProducts.map(async (a) => ({
      id: a.id,
      type: a.type,
      name: a.name,
      description: a.description,
      pricePerDay: a.pricePerDay,
      maxActive: a.maxActive,
      remainingNow: await getAdRemainingSlots(a.id, a.maxActive, now, new Date(now.getTime() + 60_000)),
    })),
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Destaques"
        title="Novo destaque"
        description="Escolha onde aparecer, monte o anúncio, defina os dias e pague com PIX. A prévia muda enquanto você edita."
      />
      {store.status === "SUSPENDED" || store.status === "REJECTED" ? (
        <Blocked title="Lojas suspensas não podem comprar destaques" text="Fale com o suporte do Vitraa." />
      ) : ads.length === 0 ? (
        <Blocked title="Nenhum destaque à venda no momento" text="Volte em breve!" />
      ) : (
        <PromotionWizard
          ads={ads}
          initialType={typeof sp.tipo === "string" ? sp.tipo : undefined}
          initial={initial}
          storeId={store.id}
          templates={adTemplates({ name: store.name, tagline: store.tagline }, products, coupons)}
          findNextFreeStart={findNextFreeStart}
          coupons={coupons}
          today={todayKey()}
          maxDay={localDayKey(new Date(now.getTime() + 90 * 86_400_000))}
          checkAvailability={checkAvailability}
          checkout={createPromotionCheckout}
          store={{
            name: store.name,
            tagline: store.tagline,
            logoUrl: store.logoUrl,
            coverUrl: store.coverUrl,
            brandColor: store.brandColor,
            categoryName: store.category.name,
            categoryIcon: store.category.icon,
            neighborhood: store.neighborhood,
            city: store.city,
            state: store.state,
            openingHours: store.openingHours,
            ratingAvg: store.ratingAvg,
            ratingCount: store.ratingCount,
            priceLevel: store.priceLevel,
            deliveryAvailable: store.deliveryAvailable,
            pickupAvailable: store.pickupAvailable,
            deliveryFee: store.deliveryFee,
            deliveryTimeMin: store.deliveryTimeMin,
            deliveryTimeMax: store.deliveryTimeMax,
            tags: splitTags(store.tags),
            verified: store.verified,
          }}
        />
      )}
    </div>
  );
}

function Blocked({ title, text }: { title: string; text: string }) {
  return (
    <section className={`${SURFACE} grid justify-items-center gap-1.5 px-6 py-12 text-center`}>
      <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
        <Megaphone className="size-5" />
      </span>
      <p className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">{title}</p>
      <p className="max-w-sm text-[14px] text-fg-2">{text}</p>
    </section>
  );
}
