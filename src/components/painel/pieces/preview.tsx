"use client";

import { FashionCard } from "@/components/site/store/fashion/fashion-card";
import type { MenuProduct } from "@/components/site/store/types";
import type { OptionGroup } from "@/lib/cart";
import type { ShownPrice } from "@/lib/price-type";
import type { Variant } from "@/lib/variants";

/** No computador, ao lado do cadastro: o mesmo cartão da vitrine */
export function PiecePreview({ name, image, emoji, price, lead, options, variants, className = "" }: { name: string; image: string; emoji: string; price: ShownPrice | null; lead: number | null; options: OptionGroup[]; /** null = ainda não disse quantas tem */ variants: readonly Variant[] | null; className?: string }) {
  const p: MenuProduct = {
    id: "previa", name: name || "Nome da peça", description: "", price: price?.price ?? 0, promoPrice: null, priceType: "FIXED", measure: null, imageUrl: image || null, section: "", available: true, stock: null,
    variants: variants ?? [], leadTimeDays: lead, featured: false, topRank: null, emoji, options, combo: [], apart: 0, windows: [], offHours: false, durationMin: null, questions: [], asks: [], requiresPrescription: false,
  };
  return (
    <section aria-label="Assim o cliente vê" className={`grid gap-2.5 rounded-[24px] bg-card p-4 shadow-float ${className}`}>
      <p className="text-[12.5px] font-semibold text-fg-2">Assim o cliente vê</p>
      <div inert className="mx-auto w-full max-w-[220px]">
        <FashionCard p={p} price={price} onOpen={() => {}} sizes="220px" />
      </div>
    </section>
  );
}
