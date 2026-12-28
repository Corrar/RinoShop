/** Carteira de cartões do Perfil: a pilha agrupada, o resumo de cada cartão e o que dá para fazer com ele. */
import { describe, expect, it } from "vitest";
import { cardPile, cityCardsText, moreCardsText, toCardOffer, toWalletCard, walletCaption, type LoyaltyCardRow } from "@/lib/loyalty-wallet";

const row = (over: { stamps?: number; rewards?: number; enabled?: boolean; ownerId?: string; goal?: number } = {}): LoyaltyCardRow => ({
  stamps: over.stamps ?? 3,
  rewards: over.rewards ?? 0,
  walletGoogleAt: null,
  walletSavedAt: null,
  product: null,
  rules: { enabled: over.enabled ?? true, goal: over.goal ?? 10, rewardPercent: 20, maxDiscount: null, minOrder: null, rewardType: "PERCENT", rewardAmount: null, rewardProductId: null, reviewStamp: true },
  store: { id: "l1", slug: "loja", name: "Loja", ownerId: over.ownerId ?? "dono", logoUrl: null, coverUrl: null, brandColor: "#0B1B45", loyaltyCardStyle: null, loyaltyCardColor: null, loyaltyStampIcon: null, loyaltyCardName: null },
});
const view = (over?: Parameters<typeof row>[0], open = true) => toWalletCard(row(over), "eu", open);

describe("cartão na carteira", () => {
  it("juntando selos: quantos tem e quantos faltam", () => {
    expect(view()).toMatchObject({ href: "/loja/loja", stamps: 3, goal: 10, ready: false, short: "3 de 10 selos", progress: "Faltam 7 compras para ganhar 20% off", go: "Pedir e juntar selos" });
    expect(view().note).toBe("1 selo por dia, em pedidos concluídos pelo app.");
  });
  it("com prêmio: chama para usar", () => {
    expect(view({ rewards: 1 })).toMatchObject({ ready: true, short: "1 prêmio para usar", go: "Usar meu prêmio" });
    expect(view({ rewards: 2 }).short).toBe("2 prêmios para usar");
  });
  it("como usar o prêmio: desconto entra sozinho, produto pede um toque, produto fora do ar avisa", () => {
    const base = row({ rewards: 1 });
    const rules = { ...base.rules, rewardType: "PRODUCT" as const, rewardProductId: "p" };
    const product = { id: "p", name: "Bolo", price: 1000, usable: true };
    expect(toWalletCard(base, "eu", true).note).toBe("O desconto entra na sacola, no lugar do cupom.");
    expect(toWalletCard({ ...base, rules, product }, "eu", true)).toMatchObject({ note: "Na sacola, toque em “Adicionar e usar”. Não soma com cupom.", go: "Usar meu prêmio" });
    for (const p of [null, { ...product, usable: false }])
      expect(toWalletCard({ ...base, rules, product: p }, "eu", true)).toMatchObject({ note: "Este prêmio está indisponível agora. Ele continua guardado no seu cartão.", go: "Ver a loja" });
  });
  it("a loja baixou a meta: não passa do total", () => expect(view({ stamps: 9, goal: 5 }).short).toBe("5 de 5 selos"));
  it("loja pausou: o prêmio vale, mas não promete selo novo nem oferece a Carteira do Google", () => {
    const c = view({ rewards: 1, enabled: false });
    expect(c.note).toBe("A loja pausou o cartão, mas seu prêmio continua valendo.");
    expect(c.google).toBeNull();
  });
  it("Carteira do Google só para cliente, com ela aberta", () => {
    expect(view().google).toEqual({ asked: false, saved: false });
    expect(view({}, false).google).toBeNull();
    expect(view({ ownerId: "eu" }).google).toBeNull();
  });
});

describe("pilha", () => {
  const cards = (n: number) => Array.from({ length: n }, (_, i) => i);
  it("o primeiro (prêmio ou o mais recente) fica na frente, inteiro", () => expect(cardPile(cards(3))).toEqual({ pile: [2, 1, 0], hidden: 0 }));
  it("muitos cartões: mostra três e conta o resto", () => expect(cardPile(cards(7))).toEqual({ pile: [2, 1, 0], hidden: 4 }));
  it("um cartão só", () => expect(cardPile(cards(1))).toEqual({ pile: [0], hidden: 0 }));
});

describe("legenda", () => {
  it("avisa do prêmio antes de tudo", () => {
    expect(walletCaption([view()])).toBe("Cada pedido concluído pelo app vale 1 selo na loja.");
    expect(walletCaption([view({ rewards: 1 }), view()])).toBe("Seu prêmio aparece na sacola da loja.");
    expect(walletCaption([view({ rewards: 1 }), view({ rewards: 1 })])).toBe("Você tem prêmios em 2 lojas. Eles aparecem na sacola de cada uma.");
  });
  it("dois prêmios na mesma loja não viram um", () => expect(walletCaption([view({ rewards: 2 })])).toBe("Seus prêmios aparecem na sacola da loja."));
});

describe("cartões que a pessoa ainda não tem", () => {
  const base = row();
  it("diz o que ganha e leva ao cartão da loja", () => {
    expect(toCardOffer(base)).toMatchObject({ id: "l1", href: "/loja/loja/cartao", name: "Loja", promise: "Ganhe 20% off a cada 10 compras" });
  });
  it("o pedido mínimo entra na promessa: sem ele a pessoa compraria à toa", () => {
    expect(toCardOffer({ ...base, rules: { ...base.rules, minOrder: 3000 } })?.promise.replace(/\s/g, " ")).toBe("Ganhe 20% off a cada 10 compras a partir de R$ 30,00");
  });
  it("o teto do desconto também: 20% de uma compra grande não é o que a pessoa ganha", () => {
    const promise = toCardOffer({ ...base, rules: { ...base.rules, maxDiscount: 1000, minOrder: 2000 } })?.promise.replace(/\s/g, " ");
    expect(promise).toBe("Ganhe 20% off (até R$ 10,00) a cada 10 compras a partir de R$ 20,00");
    // o teto é só da porcentagem (o banco guarda o valor antigo quando o tipo muda)
    expect(toCardOffer({ ...base, rules: { ...base.rules, rewardType: "FIXED", rewardAmount: 1500, maxDiscount: 1000 } })?.promise).not.toContain("até");
  });
  it("cartão desligado ou prêmio fora do ar não aparece", () => {
    expect(toCardOffer({ ...base, rules: { ...base.rules, enabled: false } })).toBeNull();
    const rules = { ...base.rules, rewardType: "PRODUCT" as const, rewardProductId: "p" };
    const product = { id: "p", name: "Bolo", price: 1000, usable: true };
    expect(toCardOffer({ ...base, rules, product })?.promise).toBe("Ganhe 1 Bolo a cada 10 compras");
    for (const p of [null, { ...product, usable: false }, { ...product, id: "outro" }]) expect(toCardOffer({ ...base, rules, product: p })).toBeNull();
  });
  it("chamada no Perfil, no singular e no plural", () => {
    expect(moreCardsText(1, "Rinópolis")).toBe("Mais 1 loja de Rinópolis tem cartão");
    expect(moreCardsText(3, "Três Lagoas")).toBe("Mais 3 lojas de Três Lagoas têm cartão");
    expect(cityCardsText(1, "Rinópolis")).toBe("1 loja de Rinópolis tem cartão.");
    expect(cityCardsText(2, "Rinópolis")).toBe("2 lojas de Rinópolis têm cartão.");
  });
});
