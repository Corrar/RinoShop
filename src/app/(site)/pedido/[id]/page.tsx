import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { orderIntake } from "@/lib/clients/intake";
import { db } from "@/lib/db";
import { getTrackedOrder, pageSnapshot } from "@/lib/orders";
import { orderNumber } from "@/lib/constants";
import { OrderTracker } from "@/components/site/order-tracker";
import { LinkOrders } from "@/components/site/local-orders";
import { pushPublicKey, remindStoreLater } from "@/lib/push";
import { storeKindOf } from "@/lib/verticals";
import { referralOffer } from "@/lib/referral";
import { canAskReview } from "@/lib/ratings";
import { guestCanClaim, guestStampOffer } from "@/lib/claim-order";
import { getLoyaltyCard } from "@/lib/loyalty-server";
import { mailsOrdersTo } from "@/lib/order-status-email";
import { worksAtDesk } from "@/lib/staff";

export const metadata: Metadata = { title: "Acompanhar pedido", robots: { index: false, follow: false } };

export default async function OrderTrackingPage({ params, searchParams }: PageProps<"/pedido/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.t === "string" ? sp.t : null;
  const user = await getCurrentUser();
  const order = await getTrackedOrder(id, token, user?.id ?? null);
  if (!order) notFound();
  remindStoreLater(order);
  const mine = user !== null && (await db.order.count({ where: { id: order.id, userId: user.id } })) > 0;
  // a loja recebe este mesmo link na mensagem do pedido: o aparelho dela não pode ficar no lugar do aparelho do cliente
  const shop = user !== null && !mine && (await worksAtDesk(user.id, order.store.id));
  const pushKey = !shop && ["NEW", "ACCEPTED", "READY"].includes(order.status) ? await pushPublicKey() : null;
  // "Como foi?": também para pedido em andamento, que pode terminar com a tela aberta. Só para quem
  // pode avaliar por este pedido (sem conta ou seu): pedido de outra conta não oferece as estrelas
  const askReview = order.status !== "CANCELLED" && order.claimable && (await canAskReview(order.store.id, order.id, user?.id ?? null));
  // loja suspensa ou com plano vencido: a página dela daria "não encontrado"
  const storeOpen = (await db.store.count({ where: { AND: [await visibleStoreWhere(), { slug: order.store.slug }] } })) > 0;
  const reviewUnavailable = sp.avaliar === "indisponivel";
  // pedido sem conta numa loja com cartão fidelidade: convida a guardar e ganhar o selo
  const stampOffer = await guestStampOffer(order.id, user?.id ?? null);
  // sem selo a oferecer: convida a guardar o pedido numa conta (um convite só, nunca os dois)
  const canSave = !stampOffer && (await guestCanClaim(order.id, token, user?.id ?? null));
  const saved = sp.guardado === "sim" && user ? { card: await getLoyaltyCard(order.store.id, user.id) } : null;
  // pedido da própria conta: convida a indicar um amigo quando ele terminar
  const invite = user && order.status !== "CANCELLED" ? await referralOffer(order.store.id, user.id, true) : null;
  // sem aparelho com avisos, a conta recebe por e-mail: a tela só promete o que sai
  const mailed = mine && Boolean(pushKey) && (await mailsOrdersTo(user.id));
  // consulta com hora marcada, ainda sem resposta por este pedido: a pessoa pode adiantar. Quem atende na loja não preenche por ela
  const intake = !shop && (await orderIntake(order.id)) !== null;
  // hora do servidor: a primeira renderização do relógio da tela é igual no servidor e no navegador
  const renderedAt = new Date().getTime();

  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8">
      {reviewUnavailable && (
        <p role="status" className="mb-4 rounded-[14px] bg-sunken/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-fg-2">
          Não deu para avaliar por este pedido: ele está em outra conta ou a loja não recebe avaliações agora.
        </p>
      )}
      {sp.guardado === "nao" && (
        <p role="status" className="mb-4 rounded-[14px] bg-sunken/70 px-3.5 py-2.5 text-[13.5px] leading-snug text-fg-2">
          Não deu para guardar este pedido na sua conta: ele pode já estar em outra conta.
        </p>
      )}
      {saved && (
        <p role="status" className="mb-4 rounded-[14px] bg-mint-soft px-3.5 py-2.5 text-[13.5px] font-medium leading-snug text-mint">
          Pedido guardado na sua conta.
          {saved.card && saved.card.stamps > 0 && ` Você tem ${saved.card.stamps} ${saved.card.stamps === 1 ? "selo" : "selos"} nesta loja.`}
        </p>
      )}
      {/* o aparelho passa a saber de quem é o pedido: outra pessoa que entrar aqui não o vê */}
      {saved && <LinkOrders ids={[order.id]} />}
      <OrderTracker
        stampOffer={stampOffer}
        accountInvite={canSave ? (user ? "logged" : "guest") : null}
        invite={invite}
        token={token}
        mine={mine}
        mailed={mailed}
        pushKey={pushKey}
        intake={intake}
        renderedAt={renderedAt}
        askReview={askReview}
        reviewNeedsLogin={!user}
        initial={pageSnapshot(order)}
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
          preferredSlot: order.preferredSlot,
          slotMinutes: order.slotMinutes,
          professionalName: order.professionalName,
          couponCode: order.couponCode,
          dealTitle: order.dealTitle,
          customerName: order.customerName,
          address: order.address,
          reference: order.reference,
          payment: order.payment,
          changeFor: order.changeFor,
          store: {
            href: storeOpen ? `/loja/${order.store.slug}` : null,
            name: order.store.name,
            logoUrl: order.store.logoUrl,
            brandColor: order.store.brandColor,
            whatsapp: order.store.whatsapp,
            phone: order.store.phone,
            address: order.store.address,
            openingHours: order.store.openingHours,
          },
          service: storeKindOf({ categorySlug: order.store.category?.slug, offersServices: order.store.offersServices }) === "service",
        }}
      />
    </div>
  );
}
