import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { AD_TYPES } from "@/lib/constants";
import { splitTags } from "@/lib/utils";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { PromotionWizard } from "@/components/painel/promotion-wizard";
import { getAdRemainingSlots, localDayKey, todayKey } from "@/lib/queries/merchant";
import { checkAvailability, createPromotionCheckout } from "../actions";

export const metadata: Metadata = { title: "Novo destaque" };

export default async function NovoDestaquePage({ searchParams }: PageProps<"/painel/destaques/novo">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const now = new Date();
  const [adProducts, coupons] = await Promise.all([
    db.adProduct.findMany({ where: { active: true } }),
    db.coupon.findMany({
      where: { storeId: store.id, active: true, OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      select: { id: true, code: true, title: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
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
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Destaques"
        title="Destaque sua loja"
        description="Escolha onde aparecer, monte o anúncio, defina os dias e pague com PIX. Você vê a prévia em tempo real."
      />
      {store.status === "SUSPENDED" ? (
        <EmptyState icon={<Megaphone />} title="Lojas suspensas não podem comprar destaques" description="Fale com o suporte do PedeRino." />
      ) : ads.length === 0 ? (
        <EmptyState icon={<Megaphone />} title="Nenhum destaque à venda no momento" description="Volte em breve!" />
      ) : (
        <PromotionWizard
          ads={ads}
          initialType={typeof sp.tipo === "string" ? sp.tipo : undefined}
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
