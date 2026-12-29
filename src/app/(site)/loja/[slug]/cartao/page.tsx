import type { Metadata, ResolvingMetadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { money } from "@/lib/format";
import { walletOpenTo } from "@/lib/google-wallet";
import { loyaltyRules, progressText, rewardLabel } from "@/lib/loyalty";
import { resolveLook } from "@/lib/loyalty-look";
import { getLoyaltyCard, getRewardProduct } from "@/lib/loyalty-server";
import { kitCardCopy } from "@/lib/promo-kit";
import { storeTakesAppOrders } from "@/lib/queries/app-orders";
import { getStorePage, parseSource, recordStoreView } from "@/lib/queries/public";
import { ipFromHeaders } from "@/lib/rate-limit";
import { isStaffOf } from "@/lib/store-team";
import { GoogleWalletButton } from "@/components/site/loyalty/google-wallet-button";
import { NearbyHint } from "@/components/site/loyalty/nearby-hint";
import { LoyaltyCardFace } from "@/components/site/loyalty/stamp-card";
import { buttonClass } from "@/components/ui/button";

export async function generateMetadata(props: PageProps<"/loja/[slug]/cartao">, parent: ResolvingMetadata): Promise<Metadata> {
  const store = await getStorePage((await props.params).slug);
  if (!store) return { title: "Cartão fidelidade" };
  const title = `Cartão fidelidade · ${store.name}`;
  const description = `Junte selos nas compras em ${store.name} e ganhe prêmios.`;
  return {
    title,
    description,
    alternates: { canonical: `/loja/${store.slug}` },
    robots: { index: false, follow: true },
    // openGraph próprio apaga o herdado: sem isto a prévia sairia sem a imagem da loja
    openGraph: { title, description, images: (await parent).openGraph?.images ?? [] },
  };
}

/**
 * Destino do QR code do cartaz do cartão fidelidade: só o cartão e um botão. Sem conta, entra (e
 * volta para cá); com conta, guarda na Carteira do Google e vai pedir.
 */
export default async function StoreCardPage(props: PageProps<"/loja/[slug]/cartao">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const store = await getStorePage(slug);
  if (!store) notFound();
  const from = Array.isArray(sp.from) ? sp.from[0] : sp.from;
  const source = parseSource(from);
  const [user, h] = await Promise.all([getCurrentUser(), headers()]);
  const isOwner = user?.id === store.ownerId;
  // equipe não junta selo na loja em que trabalha: a tela não promete (o prêmio já ganho segue valendo)
  const isStaff = Boolean(user && !isOwner && (await isStaffOf(user.id, store.id)));
  const rules = loyaltyRules(store);
  const card = isOwner ? null : await getLoyaltyCard(store.id, user?.id);
  // cartão desligado (cartaz antigo) ou loja sem pedido pelo app, onde ninguém junta selo: leva para a loja (que conta a visita)
  if (!card?.rewards && !(rules.enabled && (await storeTakesAppOrders(store.id)))) redirect(`/loja/${store.slug}${source === "DIRECT" ? "" : `?from=${source.toLowerCase()}`}`);

  const viewer = {
    ip: ipFromHeaders(h),
    ua: h.get("user-agent") ?? "",
    prefetch: Boolean(h.get("next-router-prefetch")) || h.get("purpose") === "prefetch",
    visitor: user?.id ?? null,
  };
  after(() => recordStoreView(store.id, source, viewer));

  const prize = rules.rewardType === "PRODUCT" ? await getRewardProduct(store.id, rules.rewardProductId) : null;
  const label = rewardLabel(rules, prize, money);
  const state = { stamps: card?.stamps ?? 0, rewards: card?.rewards ?? 0 };
  const staffOnly = isStaff && state.rewards === 0;
  const next = encodeURIComponent(`/loja/${store.slug}/cartao`);
  const storeHref = `/loja/${store.slug}`;

  return (
    <div className="mx-auto max-w-[440px] px-4 pb-12 pt-5 md:pt-10">
      <p className="text-[13.5px] text-fg-2">Cartão fidelidade</p>
      <h1 className="mt-0.5 text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink">{store.name}</h1>
      <LoyaltyCardFace
        look={resolveLook(store)}
        storeName={store.name}
        logoUrl={store.logoUrl}
        coverUrl={store.coverUrl}
        goal={rules.goal}
        stamps={state.stamps}
        rewardReady={state.rewards > 0}
        rewardLabel={label}
        animate
        className="mt-5 drop-shadow-[0_14px_20px_rgb(0_0_0/.14)]"
      />

      <p className="mt-5 text-[17px] font-semibold leading-snug text-ink">
        {isOwner ? "Assim seus clientes veem o cartão" : staffOnly ? "Quem trabalha na loja não junta selos aqui" : user ? progressText(state, rules, label) : `Ganhe ${label} a cada ${rules.goal} compras`}
      </p>
      <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{staffOnly ? "O cartão é para os clientes. Os selos que você já tinha ficam guardados." : rules.enabled ? (kitCardCopy(rules, prize, money)?.note ?? "Seus selos continuam contando.") : "A loja pausou o cartão. Seu prêmio continua valendo."}</p>

      {!user ? (
        <div className="mt-6 grid gap-2.5">
          <Link href={`/entrar?next=${next}`} className={buttonClass("ink", "lg", "h-14 w-full text-[16px] font-semibold")}>
            Pegar meu cartão
          </Link>
          <Link href={storeHref} className={buttonClass("ghost", "lg", "w-full")}>
            Só ver a loja
          </Link>
          <p className="px-2 text-center text-[13px] leading-snug text-fg-2">Entre ou crie sua conta grátis. O cartão fica guardado nela.</p>
        </div>
      ) : (
        <div className="mt-6 grid gap-3">
          {!isOwner && !isStaff && rules.enabled && walletOpenTo(user.role) && (
            <>
              <GoogleWalletButton storeId={store.id} asked={Boolean(card?.walletGoogleAt)} saved={Boolean(card?.walletSavedAt)} />
              {store.latitude != null && store.address.trim() && <NearbyHint />}
            </>
          )}
          <Link href={storeHref} className={buttonClass("ink", "lg", "h-14 w-full text-[16px] font-semibold")}>
            {state.rewards > 0 ? "Usar meu prêmio" : isStaff ? "Ver a loja" : "Pedir e juntar selos"}
          </Link>
          {!isOwner && !isStaff && <p className="px-2 text-center text-[13px] leading-snug text-fg-2">{state.stamps > 0 || state.rewards > 0 ? "O cartão está no seu Perfil e na página da loja." : "O cartão já é seu. Ele aparece aqui, na página da loja e no seu Perfil depois do primeiro selo."}</p>}
        </div>
      )}
    </div>
  );
}
