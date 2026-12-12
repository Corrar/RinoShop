import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { BigHeader } from "@/components/painel/surface";
import { StoreForm } from "@/components/painel/store-form";
import { couponBenefit } from "@/components/painel/coupon-utils";
import { updateStore } from "./actions";

export const metadata: Metadata = { title: "Como sua loja aparece" };

const DEFAULT_BAIRROS = ["Centro", "Jardim Bela Vista", "Vila Nova", "Jardim São Paulo", "Jardim América", "Zona Rural"];

export default async function LojaPage() {
  const { store } = await requireMerchant();
  const now = new Date();
  const [categories, hoods, coupon] = await Promise.all([
    db.category.findMany({
      where: { OR: [{ active: true }, { id: store.categoryId }] },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { id: true, name: true, icon: true, keywords: true },
    }),
    db.store.findMany({ distinct: ["neighborhood"], select: { neighborhood: true } }),
    db.coupon.findFirst({
      where: { storeId: store.id, active: true, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
      orderBy: { createdAt: "desc" },
      select: { discountType: true, discountValue: true },
    }),
  ]);
  const neighborhoods = [...new Set([...DEFAULT_BAIRROS, ...hoods.map((h) => h.neighborhood)])].sort((a, b) =>
    a.localeCompare(b, "pt-BR"),
  );

  return (
    <div className="grid gap-6 sm:gap-8">
      <BigHeader
        eyebrow="Sua vitrine"
        title="Como sua loja aparece"
        description="Tudo o que o cliente vê no PedeRino: nome, fotos, contatos, entrega e horários. A prévia mostra o resultado na hora."
      >
        <Link
          href={`/loja/${store.slug}`}
          target="_blank"
          className="inline-flex h-11 w-fit shrink-0 items-center gap-2 rounded-full border-[1.5px] border-ink px-5 text-[14px] font-semibold text-ink transition-colors hover:bg-ink hover:text-white max-lg:hidden"
        >
          Ver minha loja <ExternalLink className="size-4" />
        </Link>
      </BigHeader>
      <StoreForm
        action={updateStore}
        categories={categories}
        neighborhoods={neighborhoods}
        store={{
          slug: store.slug,
          name: store.name,
          tagline: store.tagline,
          description: store.description,
          categoryId: store.categoryId,
          logoUrl: store.logoUrl,
          coverUrl: store.coverUrl,
          brandColor: store.brandColor,
          whatsapp: store.whatsapp,
          phone: store.phone,
          instagram: store.instagram,
          website: store.website,
          email: store.email,
          address: store.address,
          neighborhood: store.neighborhood,
          deliveryAvailable: store.deliveryAvailable,
          pickupAvailable: store.pickupAvailable,
          deliveryFee: store.deliveryFee,
          deliveryTimeMin: store.deliveryTimeMin,
          deliveryTimeMax: store.deliveryTimeMax,
          priceLevel: store.priceLevel,
          tags: store.tags,
          openingHours: store.openingHours,
          ratingAvg: store.ratingAvg,
          ratingCount: store.ratingCount,
          verified: store.verified,
          couponLabel: coupon ? couponBenefit(coupon) : null,
        }}
      />
    </div>
  );
}
