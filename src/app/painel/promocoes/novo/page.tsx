import type { Metadata } from "next";
import { DealForm } from "@/components/painel/deal-form";
import { PageHeader } from "@/components/ui/misc";
import { requireMerchant } from "@/lib/auth";
import { getDealItems } from "@/lib/deal-items";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { productEmoji } from "@/lib/visuals";
import { saveDeal } from "../actions";

export const metadata: Metadata = { title: "Nova promoção do dia" };

export default async function NovaPromocaoPage() {
  const { store } = await requireMerchant();
  const items = await getDealItems(store.id);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader title="Nova promoção" />
      <DealForm
        action={saveDeal}
        deal={null}
        items={items.map((p) => ({ ...p, emoji: productEmoji(p, store.category, store.serviceKind) }))}
        today={slotDay(new Date(), 0, storeZone(store.state))}
        loyalty={store.loyaltyEnabled}
        openingHours={store.openingHours}
      />
    </div>
  );
}
