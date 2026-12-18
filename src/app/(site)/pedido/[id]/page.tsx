import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getTrackedOrder, trackingSnapshot } from "@/lib/orders";
import { isTimedSlot, orderSlotText } from "@/lib/preferred-slot";
import { orderNumber } from "@/lib/constants";
import { OrderTracker } from "@/components/site/order-tracker";
import { pushPublicKey, remindStoreLater } from "@/lib/push";
import { storeKindOf } from "@/lib/verticals";
import { canAskReview } from "@/lib/ratings";

export const metadata: Metadata = { title: "Acompanhar pedido", robots: { index: false, follow: false } };

export default async function OrderTrackingPage({ params, searchParams }: PageProps<"/pedido/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.t === "string" ? sp.t : null;
  const user = await getCurrentUser();
  const order = await getTrackedOrder(id, token, user?.id ?? null);
  if (!order) notFound();
  remindStoreLater(order);
  const pushKey = ["NEW", "ACCEPTED", "READY"].includes(order.status) ? await pushPublicKey() : null;
  // "Como foi?": também para pedido em andamento, que pode terminar com a tela aberta
  const askReview = order.status !== "CANCELLED" && (await canAskReview(order.store.id, user?.id ?? null));
  // hora do servidor: a primeira renderização do relógio da tela é igual no servidor e no navegador
  const renderedAt = new Date().getTime();

  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8">
      <OrderTracker
        token={token}
        pushKey={pushKey}
        renderedAt={renderedAt}
        askReview={askReview}
        initial={trackingSnapshot(order)}
        order={{
          id: order.id,
          number: orderNumber(order.number),
          createdAt: order.createdAt.toISOString(),
          mode: order.mode,
          items: order.items,
          subtotal: order.subtotal,
          discount: order.discount,
          loyaltyDiscount: order.loyaltyDiscount,
          deliveryCharged: order.deliveryCharged,
          total: order.total,
          preferredWhen: orderSlotText(order),
          preferredTimed: isTimedSlot(order.preferredSlot),
          couponCode: order.couponCode,
          customerName: order.customerName,
          address: order.address,
          reference: order.reference,
          payment: order.payment,
          changeFor: order.changeFor,
          store: {
            slug: order.store.slug,
            name: order.store.name,
            logoUrl: order.store.logoUrl,
            brandColor: order.store.brandColor,
            whatsapp: order.store.whatsapp,
            phone: order.store.phone,
            address: order.store.address,
          },
          service: storeKindOf({ categorySlug: order.store.category?.slug, offersServices: order.store.offersServices }) === "service",
        }}
      />
    </div>
  );
}
