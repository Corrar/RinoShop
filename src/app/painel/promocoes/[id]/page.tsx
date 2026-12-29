import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DealForm } from "@/components/painel/deal-form";
import { dealDelivery } from "@/components/painel/deal-utils";
import { PageHeader } from "@/components/ui/misc";
import { requireMerchant } from "@/lib/auth";
import { parsePayments } from "@/lib/cart";
import { db } from "@/lib/db";
import { parseDeal } from "@/lib/deal";
import { getDealItems } from "@/lib/deal-items";
import { openedMark } from "@/lib/opened-mark";
import { slotDay } from "@/lib/preferred-slot";
import { storeZone } from "@/lib/store-zone";
import { storeKindOf } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";
import { deleteDeal, saveDeal } from "../actions";

export const metadata: Metadata = { title: "Editar promoção do dia" };

export default async function EditarPromocaoPage({ params }: PageProps<"/painel/promocoes/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const [deal, items] = await Promise.all([db.storeDeal.findFirst({ where: { id, storeId: store.id } }), getDealItems(store.id)]);
  if (!deal) notFound();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <PageHeader title="Editar promoção" />
      <DealForm
        action={saveDeal}
        opened={openedMark("deal", deal)}
        deleteAction={deleteDeal.bind(null, deal.id)}
        deal={parseDeal(deal)}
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
