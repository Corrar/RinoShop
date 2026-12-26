import { storeZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Gift, QrCode } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { money, number } from "@/lib/format";
import { loyaltyRules, loyaltyStarters } from "@/lib/loyalty";
import { walletOpenTo } from "@/lib/google-wallet";
import { openState } from "@/lib/hours";
import { CARD_STYLES, STAMP_ICONS, resolveLook, type CardStyle, type StampIcon } from "@/lib/loyalty-look";
import { getAvgTicket, getLoyaltySummary, listRewardProducts } from "@/lib/loyalty-server";
import { storeTakesAppOrders } from "@/lib/queries/app-orders";
import { storeKindOf } from "@/lib/verticals";
import { BigHeader, SURFACE, SectionHead, StatCell } from "@/components/painel/surface";
import { LoyaltyForm } from "@/components/painel/loyalty-form";
import { NearbySpot } from "@/components/painel/nearby-spot";
import { StampRow } from "@/components/site/loyalty/stamp-card";

export const metadata: Metadata = { title: "Cartão fidelidade" };

export default async function FidelidadePage() {
  const { store, user } = await requireMerchant();
  const rules = loyaltyRules(store);
  // ticket médio: base para mostrar quanto o prêmio custa de verdade
  const [summary, avgTicket, products, takesOrders] = await Promise.all([
    getLoyaltySummary(store.id, rules),
    getAvgTicket(store.id),
    listRewardProducts(store.id),
    storeTakesAppOrders(store.id),
  ]);
  const started = summary.customers > 0;
  const look = resolveLook(store);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Promoções"
        title="Cartão fidelidade"
        description="O cliente junta selos a cada compra e ganha um prêmio na seguinte. Tudo automático: você só conclui o pedido."
      />

      {started && (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float sm:grid-cols-4" aria-label="Resumo do cartão">
          <StatCell label="Clientes no cartão" value={number(summary.customers)} caption={`${number(summary.stamps)} ${summary.stamps === 1 ? "selo dado" : "selos dados"}`} />
          <StatCell
            label="Perto do prêmio"
            value={number(summary.closeToReward)}
            caption={summary.closeToReward ? "a 1 ou 2 compras" : "ninguém ainda"}
          />
          <StatCell label="Prêmios guardados" value={number(summary.rewardsOpen)} caption={`${number(summary.redeemed)} já ${summary.redeemed === 1 ? "usado" : "usados"}`} />
          <StatCell
            label="Vendas com prêmio"
            value={money(summary.rewardRevenue)}
            caption={summary.rewardOrders ? `${money(summary.rewardGiven)} em desconto` : "nenhuma ainda"}
          />
        </div>
      )}

      {!takesOrders && (
        <p role="status" className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">
          Sua loja ainda não recebe pedidos pelo app, então ninguém consegue juntar selos. Cadastre produtos ou ofertas antes.
        </p>
      )}

      <LoyaltyForm
        initial={{
          enabled: store.loyaltyEnabled,
          goal: rules.goal,
          rewardPercent: rules.rewardPercent,
          maxDiscount: rules.maxDiscount,
          minOrder: rules.minOrder,
          // valores guardados de cada tipo (voltar para um tipo traz o que estava)
          rewardType: rules.rewardType,
          rewardAmount: store.loyaltyRewardAmount,
          rewardProductId: store.loyaltyRewardProductId,
          cardStyle: (CARD_STYLES as readonly string[]).includes(store.loyaltyCardStyle ?? "") ? (store.loyaltyCardStyle as CardStyle) : null,
          cardColor: store.loyaltyCardColor,
          stampIcon: (STAMP_ICONS as readonly string[]).includes(store.loyaltyStampIcon ?? "") ? (store.loyaltyStampIcon as StampIcon) : null,
          cardName: store.loyaltyCardName,
          reviewStamp: store.loyaltyReviewStamp,
        }}
        avgTicket={avgTicket}
        // nunca usou o cartão: sugestões para ligar em 1 toque
        starters={takesOrders && !store.loyaltyEnabled && !started ? loyaltyStarters({ avgTicket, products }) : []}
        products={products}
        storeName={store.name}
        storeSlug={store.slug}
        brandColor={store.brandColor}
        logoUrl={store.logoUrl}
        coverUrl={store.coverUrl}
        kind={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices })}
      />

      {store.loyaltyEnabled && takesOrders && (
        <Link href="/painel/divulgar#fidelidade" className={`${SURFACE} flex items-center gap-4 p-5 sm:p-6`}>
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
            <QrCode className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block text-[16px] font-semibold text-ink">Cartaz com QR code</b>
            <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">Imprima para o balcão: o cliente aponta a câmera e pega o cartão.</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-fg-3" />
        </Link>
      )}

      {walletOpenTo(user.role) && (
        <section className={`${SURFACE} p-5 sm:p-6`}>
          <SectionHead
            title="Aviso perto da loja"
            caption="O cliente que guardou o cartão na Carteira do Google passa perto e o cartão pode aparecer na tela do celular dele. Vale para Android."
          />
          <NearbySpot
            storeId={store.id}
            name={store.name}
            open={openState(store.openingHours, undefined, storeZone(store.state)).open}
            address={store.address}
            neighborhood={store.neighborhood}
            point={store.latitude != null && store.longitude != null ? { lat: store.latitude, lng: store.longitude } : null}
          />
        </section>
      )}

      {started && (
        <section className={`${SURFACE} p-5 sm:p-6`}>
          <SectionHead
            title="Clientes que mais voltam"
            caption="Só o primeiro nome, para você reconhecer quem é sem expor a pessoa."
          />
          {summary.top.length > 0 ? (
            <ul className="mt-4 grid gap-px overflow-hidden rounded-[20px] bg-line">
              {summary.top.map((c, i) => (
                <li key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 bg-card py-3 sm:grid-cols-[150px_minmax(0,1fr)_auto]">
                  <p className="min-w-0 truncate text-[14.5px] font-semibold text-ink">{c.name}</p>
                  <StampRow
                    goal={rules.goal}
                    stamps={c.stamps}
                    rewardReady={c.rewards > 0}
                    look={look}
                    logoUrl={store.logoUrl}
                    className="col-span-2 max-w-[340px] sm:col-span-1 sm:row-start-1 sm:col-start-2 [&>li]:max-w-6"
                  />
                  <p className="row-start-1 col-start-2 text-right text-[12.5px] text-fg-2 sm:col-start-3">
                    {c.rewards > 0 ? (
                      <span className="inline-flex items-center gap-1 font-semibold text-coral">
                        <Gift className="size-3.5" /> {c.rewards === 1 ? "1 prêmio" : `${c.rewards} prêmios`}
                      </span>
                    ) : (
                      `${number(c.totalStamps)} ${c.totalStamps === 1 ? "compra" : "compras"}`
                    )}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-[13.5px] text-fg-2">Assim que um cliente ganhar o primeiro selo, ele aparece aqui.</p>
          )}
        </section>
      )}
    </div>
  );
}
