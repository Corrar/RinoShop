import type { Metadata } from "next";
import { DealForm } from "@/components/painel/deal-form";
import { dealDelivery } from "@/components/painel/deal-utils";
import { PageHeader } from "@/components/ui/misc";
import { requireMerchant } from "@/lib/auth";
import { parsePayments } from "@/lib/cart";
import { getDealItems } from "@/lib/deal-items";
import { dealReadEnabled } from "@/lib/deal-read/enabled";
import { getDealSuggestion } from "@/lib/deal-suggest";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";
import { saveDeal } from "../actions";

export const metadata: Metadata = { title: "Nova promoção do dia" };

/** `s`: a sugestão tocada na lista; ela é refeita aqui, com os dados da loja de agora */
export default async function NovaPromocaoPage({ searchParams }: PageProps<"/painel/promocoes/novo">) {
  const { s } = await searchParams;
  const { store } = await requireMerchant();
  const [items, idea] = await Promise.all([getDealItems(store.id), getDealSuggestion(store.id, s)]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader title="Nova promoção" />
      <DealForm
        action={saveDeal}
        // outra sugestão, outro formulário
        key={typeof s === "string" ? s : "nova"}
        deal={null}
        fill={idea?.fill}
        reads={dealReadEnabled()}
        items={items.map((p) => ({ ...p, emoji: productEmoji(p, store.category, store.serviceKind) }))}
        today={slotDay(new Date(), 0, storeZone(store.state))}
        loyalty={store.loyaltyEnabled}
        openingHours={store.openingHours}
        kind={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices })}
        payments={parsePayments(store.payments)}
        delivery={store.deliveryAvailable}
        pickup={store.pickupAvailable}
        {...dealDelivery(store)}
      />
    </div>
  );
}
