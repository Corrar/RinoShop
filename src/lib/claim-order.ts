import "server-only";
import { db } from "./db";
import { inBackground, syncWalletCard } from "./google-wallet-sync";
import { loyaltyRules, rewardLabel, stampCheck } from "./loyalty";
import { awardStamp, getLoyaltyCard, getRewardProduct, loyaltyStoreSelect } from "./loyalty-server";
import { money } from "./format";
import { tokenMatches } from "./orders";
import { rewardReferral } from "./referral";
import { isStaffOf } from "./store-team";
import { storeZone } from "./store-zone";

/** Pedido feito sem conta ainda vale selo (e a indicação do amigo) por este tempo depois de concluído */
const CLAIM_STAMP_DAYS = 30;

const load = (orderId: string) =>
  orderId.length > 40
    ? null
    : db.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          userId: true,
          tokenHash: true,
          status: true,
          channel: true,
          subtotal: true,
          loyaltyDiscount: true,
          completedAt: true,
          storeId: true,
          store: { select: { slug: true, name: true, status: true, deletedAt: true, state: true, ...loyaltyStoreSelect } },
        },
      });
type Loaded = NonNullable<Awaited<ReturnType<typeof load>>>;

function judge(o: Loaded | null, token: string | null, userId: string): "owned" | "claimable" | "no" {
  if (!o || o.channel !== "APP" || o.status === "CANCELLED") return "no";
  if (o.store.status !== "ACTIVE" || o.store.deletedAt || o.store.ownerId === userId) return "no";
  if (o.userId === userId) return "owned";
  return o.userId === null && tokenMatches(o.tokenHash, token) ? "claimable" : "no";
}

const tooOld = (completedAt: Date | null) => completedAt !== null && Date.now() - completedAt.getTime() > CLAIM_STAMP_DAYS * 86_400_000;

/** Este pedido pode ser guardado na conta? Só confere: quem guarda é claimOrder, pelo botão da confirmação */
export async function claimCheck(orderId: string, token: string | null, userId: string): Promise<{ kind: "owned" | "claimable"; storeName: string } | { kind: "no" }> {
  const o = await load(orderId);
  const kind = judge(o, token, userId);
  return !o || kind === "no" ? { kind: "no" } : { kind, storeName: o.store.name };
}

/**
 * Guarda na conta um pedido feito sem conta. O código do acompanhamento é a prova de quem pediu, e a
 * primeira conta fica com ele. Pedido já concluído ganha o selo agora; em andamento, ganha quando a
 * loja concluir. Só roda por um botão (POST), nunca ao abrir um link.
 */
export async function claimOrder(orderId: string, token: string | null, userId: string): Promise<{ ok: true; slug: string } | { ok: false }> {
  const o = await load(orderId);
  const kind = judge(o, token, userId);
  if (!o || kind === "no") return { ok: false };
  if (kind === "owned") return { ok: true, slug: o.store.slug };
  const claimed = await db.order.updateMany({ where: { id: o.id, userId: null, status: { not: "CANCELLED" } }, data: { userId } });
  if (!claimed.count) return { ok: false };
  if (!tooOld(o.completedAt)) {
    // confere o status de novo lá dentro: a loja pode ter concluído neste instante. Falhar aqui não desfaz o vínculo
    const r = await awardStamp(o.id).catch((e) => {
      console.error(JSON.stringify({ level: "error", event: "loyalty_claim_stamp", orderId: o.id, message: String(e) }));
      return null;
    });
    if (r?.stamped) inBackground(() => syncWalletCard(r.cardId, r.earned ? "REWARD" : "STAMP"));
    // amigo indicado que pediu sem entrar na conta: ao concluir não havia de quem lembrar, então o
    // prêmio de quem indicou sai agora (só para pedido concluído, uma vez só)
    await rewardReferral(o.id).catch((e) => console.error(JSON.stringify({ level: "error", event: "referral_claim", orderId: o.id, message: String(e) })));
  }
  return { ok: true, slug: o.store.slug };
}

/**
 * Convite para a conta: pedido feito sem conta que quem está vendo (com ou sem login) poderia guardar. Só
 * confere. A equipe da loja abre este link pelo WhatsApp da loja, então não vê o convite. claimCheck e
 * claimOrder não a barram: quem trabalha lá e comprou sem conta ainda guarda o próprio pedido (sem selo).
 */
export async function guestCanClaim(orderId: string, token: string | null, viewerId: string | null): Promise<boolean> {
  const o = await load(orderId);
  if (!o || judge(o, token, viewerId ?? "") !== "claimable") return false;
  return !viewerId || !(await isStaffOf(viewerId, o.storeId));
}

/** Convite na tela do pedido sem conta: o que o cartão desta loja dá (null = este pedido não valeria selo) */
export async function guestStampOffer(orderId: string, viewerId: string | null): Promise<{ goal: number; label: string } | null> {
  const o = await load(orderId);
  if (!o || o.userId !== null || o.channel !== "APP" || o.status === "CANCELLED" || tooOld(o.completedAt)) return null;
  if (o.store.status !== "ACTIVE" || o.store.deletedAt) return null;
  const rules = loyaltyRules(o.store);
  const card = viewerId ? await getLoyaltyCard(o.storeId, viewerId) : null;
  const check = stampCheck(
    rules,
    // sem login ainda não há conta: confere o resto da regra
    {
      userId: viewerId ?? "visitante",
      ownerId: o.store.ownerId,
      staff: viewerId ? await isStaffOf(viewerId, o.storeId) : false,
      subtotal: o.subtotal,
      usedReward: o.loyaltyDiscount > 0,
      completedAt: o.completedAt ?? new Date(),
    },
    card?.lastStampAt ?? null,
    storeZone(o.store.state),
  );
  if (!check.ok) return null;
  const product = rules.rewardType === "PRODUCT" ? await getRewardProduct(o.storeId, rules.rewardProductId) : null;
  // prêmio fora do ar: não promete
  if (rules.rewardType === "PRODUCT" && !product) return null;
  return { goal: rules.goal, label: rewardLabel(rules, product, money) };
}
