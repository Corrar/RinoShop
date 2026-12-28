import { money } from "@/lib/format";
import { progressText, rewardLabel, type LoyaltyRules, type RewardProduct } from "@/lib/loyalty";
import { resolveLook, type CardLook, type LookInput } from "@/lib/loyalty-look";
import { kitCardCopy } from "@/lib/promo-kit";

/* Carteira de cartões fidelidade do Perfil (components/site/loyalty/card-wallet.tsx): o que cada cartão mostra, já pronto. */

/** um cartão como sai de getUserLoyaltyCards */
export type LoyaltyCardRow = {
  stamps: number;
  rewards: number;
  walletGoogleAt: Date | null;
  walletSavedAt: Date | null;
  rules: LoyaltyRules;
  product: RewardProduct | null;
  store: LookInput & { id: string; slug: string; name: string; ownerId: string };
};

export type WalletCard = {
  id: string;
  href: string;
  name: string;
  logoUrl: string | null;
  coverUrl: string | null;
  look: CardLook;
  goal: number;
  stamps: number;
  rewards: number;
  /** tem prêmio para usar */
  ready: boolean;
  /** o que o prêmio dá ("20% off") */
  label: string;
  /** "3 de 10 selos", "1 prêmio para usar" */
  short: string;
  progress: string;
  /** com prêmio, como usar; sem prêmio, a regra do selo */
  note: string;
  /** texto do botão que leva à loja */
  go: string;
  /** botão da Carteira do Google (null = não aparece) */
  google: { asked: boolean; saved: boolean } | null;
};

export function toWalletCard(c: LoyaltyCardRow, userId: string, googleOpen: boolean): WalletCard {
  const { store: s, rules, rewards } = c;
  const label = rewardLabel(rules, c.product, money);
  const stamps = Math.min(c.stamps, rules.goal);
  const ready = rewards > 0;
  const isProduct = rules.rewardType === "PRODUCT";
  // produto apagado ou fora do ar: a sacola também diz que está indisponível
  const off = isProduct && !(c.product?.usable && c.product.id === rules.rewardProductId);
  const use = off
    ? "Este prêmio está indisponível agora. Ele continua guardado no seu cartão."
    : !rules.enabled
      ? `A loja pausou o cartão, mas ${rewards === 1 ? "seu prêmio continua" : "seus prêmios continuam"} valendo.`
      : isProduct
        ? "Na sacola, toque em “Adicionar e usar”. Não soma com cupom."
        : "O desconto entra na sacola, no lugar do cupom.";
  return {
    id: s.id,
    href: `/loja/${s.slug}`,
    name: s.name,
    logoUrl: s.logoUrl,
    coverUrl: s.coverUrl,
    look: resolveLook(s),
    goal: rules.goal,
    stamps,
    rewards,
    ready,
    label,
    short: ready ? (rewards === 1 ? "1 prêmio para usar" : `${rewards} prêmios para usar`) : `${stamps} de ${rules.goal} selos`,
    progress: progressText(c, rules, label),
    note: ready ? use : (kitCardCopy(rules, c.product, money)?.note ?? "Seus selos continuam contando."),
    go: !ready ? "Pedir e juntar selos" : off ? "Ver a loja" : "Usar meu prêmio",
    google: googleOpen && rules.enabled && s.ownerId !== userId ? { asked: Boolean(c.walletGoogleAt), saved: Boolean(c.walletSavedAt) } : null,
  };
}

/** Os cartões empilhados, de trás para a frente (o primeiro da lista fica inteiro na frente), e quantos não couberam */
export function cardPile<T>(cards: readonly T[], max = 3): { pile: T[]; hidden: number } {
  return { pile: cards.slice(0, max).reverse(), hidden: Math.max(0, cards.length - max) };
}

export function walletCaption(cards: readonly Pick<WalletCard, "rewards">[]): string {
  const stores = cards.filter((c) => c.rewards > 0);
  if (stores.length > 1) return `Você tem prêmios em ${stores.length} lojas. Eles aparecem na sacola de cada uma.`;
  if (!stores.length) return "Cada pedido concluído pelo app vale 1 selo na loja.";
  return stores[0].rewards === 1 ? "Seu prêmio aparece na sacola da loja." : "Seus prêmios aparecem na sacola da loja.";
}

/** Cartão de uma loja da cidade que a pessoa ainda não tem */
export type CardOffer = Pick<WalletCard, "id" | "href" | "name" | "logoUrl"> & { color: string; /** "Ganhe 20% off (até R$ 10,00) a cada 10 compras" */ promise: string };

/** null = cartão desligado ou prêmio que a sacola não entregaria agora */
export function toCardOffer({ store: s, rules, product }: Pick<LoyaltyCardRow, "store" | "rules" | "product">): CardOffer | null {
  if (!rules.enabled || (rules.rewardType === "PRODUCT" && !(product?.usable && product.id === rules.rewardProductId))) return null;
  const min = rules.minOrder ? ` a partir de ${money(rules.minOrder)}` : "";
  const cap = rules.rewardType === "PERCENT" && rules.maxDiscount ? ` (até ${money(rules.maxDiscount)})` : "";
  return {
    id: s.id,
    href: `/loja/${s.slug}/cartao`,
    name: s.name,
    logoUrl: s.logoUrl,
    color: resolveLook(s).color,
    promise: `Ganhe ${rewardLabel(rules, product, money)}${cap} a cada ${rules.goal} compras${min}`,
  };
}

const withCard = (n: number, city: string) => `${n} ${n === 1 ? "loja" : "lojas"} de ${city} ${n === 1 ? "tem" : "têm"} cartão`;
export const moreCardsText = (n: number, city: string) => `Mais ${withCard(n, city)}`;
export const cityCardsText = (n: number, city: string) => `${withCard(n, city)}.`;
/** a regra do selo que vale em toda loja; o pedido mínimo de cada uma está na promessa dela */
export const STAMP_RULE = "Cada loja dá 1 selo por dia, em pedidos concluídos pelo app.";
