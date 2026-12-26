import { describe, expect, it } from "vitest";
import { LOYALTY_MAX_REWARDS, addStamp, loyaltyRules, loyaltyStarters, progressText, reviewStampOk, rewardDiscount, rewardFor, rewardLabel, rulesText, stampCheck, stampsBadge } from "@/lib/loyalty";

const rules = loyaltyRules({
  loyaltyEnabled: true,
  loyaltyGoal: 10,
  loyaltyRewardPercent: 40,
  loyaltyMaxDiscount: null,
  loyaltyMinOrder: 20_00,
  loyaltyRewardType: "PERCENT",
  loyaltyRewardAmount: null,
  loyaltyRewardProductId: null,
  loyaltyReviewStamp: true,
});

const order = (over: Partial<Parameters<typeof stampCheck>[1]> = {}) => ({
  userId: "user_1",
  ownerId: "owner_1",
  subtotal: 30_00,
  usedReward: false,
  staff: false,
  completedAt: new Date("2026-12-15T15:00:00Z"),
  ...over,
});

describe("selo por avaliar", () => {
  const now = new Date("2026-12-20T15:00:00Z");
  const o = { userId: "user_1", ownerId: "owner_1", subtotal: 30_00, usedReward: false, staff: false };
  const days = (n: number) => new Date(now.getTime() - n * 86_400_000);
  it("vale no máximo 1 a cada 30 dias", () => {
    expect(reviewStampOk(rules, o, null, now)).toBe(true);
    expect(reviewStampOk(rules, o, days(29), now)).toBe(false);
    expect(reviewStampOk(rules, o, days(30), now)).toBe(true);
  });
  it("segue as regras do cartão: ligado, mínimo, sem prêmio, não é a dona", () => {
    expect(reviewStampOk({ ...rules, reviewStamp: false }, o, null, now)).toBe(false);
    expect(reviewStampOk({ ...rules, enabled: false }, o, null, now)).toBe(false);
    expect(reviewStampOk(rules, { ...o, subtotal: 19_99 }, null, now)).toBe(false);
    expect(reviewStampOk(rules, { ...o, usedReward: true }, null, now)).toBe(false);
    expect(reviewStampOk(rules, { ...o, userId: "owner_1" }, null, now)).toBe(false);
    expect(reviewStampOk(rules, { ...o, staff: true }, null, now)).toBe(false);
  });
});

describe("loyaltyRules", () => {
  it("traz valores fora da faixa para dentro", () => {
    const r = loyaltyRules({ loyaltyEnabled: true, loyaltyGoal: 1, loyaltyRewardPercent: 250, loyaltyMaxDiscount: 0, loyaltyMinOrder: -5, loyaltyRewardType: "PERCENT", loyaltyRewardAmount: null, loyaltyRewardProductId: null, loyaltyReviewStamp: false });
    expect(r).toEqual({ enabled: true, goal: 3, rewardPercent: 100, maxDiscount: null, minOrder: null, rewardType: "PERCENT", rewardAmount: null, rewardProductId: null, reviewStamp: false });
  });
});

describe("rewardDiscount", () => {
  it("aplica a porcentagem nos itens", () => {
    expect(rewardDiscount(rules, 50_00)).toBe(20_00);
  });
  it("respeita o teto", () => {
    expect(rewardDiscount({ rewardPercent: 40, maxDiscount: 15_00 }, 100_00)).toBe(15_00);
  });
  it("nunca passa do subtotal nem fica negativo", () => {
    expect(rewardDiscount({ rewardPercent: 100, maxDiscount: null }, 12_34)).toBe(12_34);
    expect(rewardDiscount(rules, 0)).toBe(0);
  });
});

describe("stampCheck", () => {
  it("pedido normal concluído ganha selo", () => {
    expect(stampCheck(rules, order(), null)).toEqual({ ok: true });
  });
  it("programa desligado não dá selo", () => {
    expect(stampCheck({ ...rules, enabled: false }, order(), null)).toEqual({ ok: false, reason: "OFF" });
  });
  it("pedido sem conta não dá selo", () => {
    expect(stampCheck(rules, order({ userId: null }), null)).toEqual({ ok: false, reason: "NO_ACCOUNT" });
  });
  it("o dono não junta selo na própria loja", () => {
    expect(stampCheck(rules, order({ userId: "owner_1" }), null)).toEqual({ ok: false, reason: "OWNER" });
  });
  it("quem trabalha na loja também não junta selo nela", () => {
    expect(stampCheck(rules, order({ staff: true }), null)).toEqual({ ok: false, reason: "STAFF" });
  });
  it("pedido com prêmio não conta selo", () => {
    expect(stampCheck(rules, order({ usedReward: true }), null)).toEqual({ ok: false, reason: "REWARD_ORDER" });
  });
  it("abaixo do mínimo não conta", () => {
    expect(stampCheck(rules, order({ subtotal: 19_99 }), null)).toEqual({ ok: false, reason: "MIN_ORDER" });
  });
  it("1 selo por dia (no fuso da cidade)", () => {
    const last = new Date("2026-12-15T11:00:00Z"); // 08:00 em Rinópolis
    expect(stampCheck(rules, order(), last)).toEqual({ ok: false, reason: "SAME_DAY" });
    // 23:30 do dia 14 em Rinópolis já é dia 15 em UTC: continua sendo outro dia
    const yesterdayNight = new Date("2026-12-15T02:30:00Z");
    expect(stampCheck(rules, order(), yesterdayNight)).toEqual({ ok: true });
  });
  it("1 selo por dia no relógio da loja: MS vira o dia 1 hora depois de Brasília", () => {
    const at = (iso: string) => new Date(`${iso}-04:00`);
    // sexta 23:20 e sábado 20:00 em Três Lagoas são dois dias (em Brasília seriam o mesmo)
    expect(stampCheck(rules, order({ completedAt: at("2026-12-19T20:00:00") }), at("2026-12-18T23:20:00"), "America/Campo_Grande")).toEqual({ ok: true });
    // 22:30 e 23:20 da mesma noite são um dia só
    expect(stampCheck(rules, order({ completedAt: at("2026-12-18T23:20:00") }), at("2026-12-18T22:30:00"), "America/Campo_Grande")).toEqual({ ok: false, reason: "SAME_DAY" });
  });
});

describe("addStamp", () => {
  it("soma selo até a meta", () => {
    expect(addStamp({ stamps: 3, rewards: 0 }, 10)).toEqual({ stamps: 4, rewards: 0, earned: false });
  });
  it("na meta vira prêmio e recomeça", () => {
    expect(addStamp({ stamps: 9, rewards: 0 }, 10)).toEqual({ stamps: 0, rewards: 1, earned: true });
  });
  it("meta reduzida pela loja: o excedente continua contando", () => {
    expect(addStamp({ stamps: 8, rewards: 0 }, 5)).toEqual({ stamps: 4, rewards: 1, earned: true });
  });
  it("com o limite de prêmios cheio, segura na meta", () => {
    expect(addStamp({ stamps: 9, rewards: LOYALTY_MAX_REWARDS }, 10)).toEqual({ stamps: 10, rewards: LOYALTY_MAX_REWARDS, earned: false });
  });
});

describe("textos", () => {
  it("progresso", () => {
    expect(progressText({ stamps: 7, rewards: 0 }, rules, "40% off")).toBe("Faltam 3 compras para ganhar 40% off");
    expect(progressText({ stamps: 9, rewards: 0 }, rules, "40% off")).toBe("Falta 1 compra para ganhar 40% off");
    expect(progressText({ stamps: 2, rewards: 1 }, rules, "40% off")).toBe("Você tem 1 prêmio para usar: 40% off");
    expect(progressText({ stamps: 10, rewards: 0 }, rules, "40% off")).toBe("Prêmio liberado no próximo pedido: 40% off");
  });
  it("regra da loja", () => {
    const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
    expect(rulesText({ ...rules, maxDiscount: 30_00 }, "40% off", brl)).toBe(
      "A cada 10 compras, ganhe 40% off (pedidos a partir de R$ 20,00, desconto de até R$ 30,00).",
    );
  });
});

const base = {
  loyaltyEnabled: true,
  loyaltyGoal: 8,
  loyaltyRewardPercent: 40,
  loyaltyMaxDiscount: null,
  loyaltyMinOrder: null,
  loyaltyRewardType: "PERCENT",
  loyaltyRewardAmount: null,
  loyaltyRewardProductId: null,
  loyaltyReviewStamp: true,
} as const;
type Base = Parameters<typeof loyaltyRules>[0];
const bolo = { id: "p1", name: "Bolo de pote de ninho", price: 1400, usable: true };
const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
const r = (o: Partial<Base> = {}) => loyaltyRules({ ...base, ...o });

describe("loyaltyRules: tipo de recompensa", () => {
  it("tipo desconhecido vira PERCENT", () => expect(r({ loyaltyRewardType: "XYZ" }).rewardType).toBe("PERCENT"));
  it("FIXED sem valor vira PERCENT", () => expect(r({ loyaltyRewardType: "FIXED" }).rewardType).toBe("PERCENT"));
  it("FIXED fora da faixa volta para dentro", () => {
    expect(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 90_000 }).rewardAmount).toBe(50_000);
    expect(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 10 }).rewardAmount).toBe(100);
  });
  it("PRODUCT sem produto continua PRODUCT (prêmio indisponível)", () =>
    expect(r({ loyaltyRewardType: "PRODUCT" })).toMatchObject({ rewardType: "PRODUCT", rewardProductId: null }));
});

describe("rewardFor", () => {
  const prod = r({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" });
  it("PERCENT com teto", () =>
    expect(rewardFor(r({ loyaltyMaxDiscount: 1000 }), { subtotal: 5000, productIds: [] }, null)).toEqual({ discount: 1000, status: "OK" }));
  it("FIXED nunca passa do subtotal", () =>
    expect(rewardFor(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000 }), { subtotal: 1500, productIds: [] }, null)).toEqual({
      discount: 1500,
      status: "OK",
    }));
  it("PRODUCT na sacola: desconto = preço do produto", () =>
    expect(rewardFor(prod, { subtotal: 9900, productIds: ["p9", "p1"] }, bolo)).toEqual({ discount: 1400, status: "OK" }));
  it("PRODUCT fora da sacola", () =>
    expect(rewardFor(prod, { subtotal: 9900, productIds: ["p9"] }, bolo)).toEqual({ discount: 0, status: "NEEDS_PRODUCT" }));
  it("PRODUCT indisponível ou apagado", () => {
    expect(rewardFor(prod, { subtotal: 9900, productIds: ["p1"] }, { ...bolo, usable: false })).toEqual({ discount: 0, status: "UNAVAILABLE" });
    expect(rewardFor(prod, { subtotal: 9900, productIds: ["p1"] }, null)).toEqual({ discount: 0, status: "UNAVAILABLE" });
    expect(rewardFor(prod, { subtotal: 9900, productIds: ["p2"] }, { ...bolo, id: "p2" })).toEqual({ discount: 0, status: "UNAVAILABLE" });
  });
  it("PRODUCT mais caro que o subtotal fica no subtotal", () =>
    expect(rewardFor(prod, { subtotal: 1000, productIds: ["p1"] }, bolo)).toEqual({ discount: 1000, status: "OK" }));
  it("subtotal zero não dá desconto", () => expect(rewardFor(r(), { subtotal: 0, productIds: [] }, null).discount).toBe(0));
});

describe("textos com o prêmio", () => {
  const prod = r({ loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: "p1" });
  it("rótulos", () => {
    expect(rewardLabel(r(), null, brl)).toBe("40% off");
    expect(rewardLabel(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000 }), null, brl)).toBe("R$ 20,00 de desconto");
    expect(rewardLabel(prod, bolo, brl)).toBe("1 Bolo de pote de ninho");
    // o cliente lê isto no convite do cartão: "ganhe prêmio indisponível" não é promessa
    expect(rewardLabel(prod, null, brl)).toBe("um prêmio da loja");
  });
  it("progresso", () => {
    expect(progressText({ stamps: 5, rewards: 0 }, { goal: 8 }, "1 Bolo de pote de ninho")).toBe("Faltam 3 compras para ganhar 1 Bolo de pote de ninho");
    expect(progressText({ stamps: 0, rewards: 2 }, { goal: 8 }, "40% off")).toBe("Você tem 2 prêmios para usar: 40% off");
  });
  it("regra", () => {
    expect(rulesText(prod, "1 Bolo de pote de ninho", brl)).toBe("A cada 8 compras, ganhe 1 Bolo de pote de ninho.");
    expect(rulesText(r({ loyaltyMaxDiscount: 3000 }), "40% off", brl)).toBe("A cada 8 compras, ganhe 40% off (desconto de até R$ 30,00).");
    expect(rulesText(r({ loyaltyRewardType: "FIXED", loyaltyRewardAmount: 2000, loyaltyMaxDiscount: 3000 }), "R$ 20,00 de desconto", brl)).toBe(
      "A cada 8 compras, ganhe R$ 20,00 de desconto.",
    );
  });
});

describe("loyaltyStarters (ligar em 1 toque)", () => {
  const p = (id: string, price: number, usable = true) => ({ id, name: id, price, usable });
  const menu = [p("agua", 200), p("lata", 600), p("mini", 1200), p("pastel", 2000), p("pastelao", 4500)];

  it("sugere um produto barato perto do ticket e um desconto com teto", () => {
    const [prod, pct] = loyaltyStarters({ avgTicket: 3000, products: menu });
    expect(prod).toEqual({ goal: 10, rewardType: "PRODUCT", rewardProductId: "mini", name: "mini", price: 1200 });
    expect(pct).toEqual({ goal: 10, rewardType: "PERCENT", rewardPercent: 20, maxDiscount: 1500 });
  });
  it("o prêmio sugerido nunca passa de 5% do que o cliente gasta para chegar nele", () => {
    for (const avgTicket of [800, 1500, 3000, 9000, null]) {
      const prod = loyaltyStarters({ avgTicket, products: menu }).find((s) => s.rewardType === "PRODUCT");
      if (prod?.rewardType === "PRODUCT") expect(prod.price).toBeLessThanOrEqual((avgTicket ?? 1200) * 11 * 0.05);
    }
  });
  it("sem produto que sirva (fora do ar, tudo caro), sugere só o desconto", () => {
    expect(loyaltyStarters({ avgTicket: null, products: [] }).map((s) => s.rewardType)).toEqual(["PERCENT"]);
    expect(loyaltyStarters({ avgTicket: 1000, products: [p("lata", 300, false), p("bolo", 9000)] }).map((s) => s.rewardType)).toEqual(["PERCENT"]);
  });
});

describe("stampsBadge (aviso no atalho do Início)", () => {
  const card = (stamps: number, goal = 10, rewards = 0) => ({ stamps, rewards, rules: { goal } });
  it("mostra o cartão mais perto de completar", () => {
    expect(stampsBadge([card(3), card(4, 5), card(6)])).toBe("4 de 5");
  });
  it("prêmio para usar vem antes dos selos", () => {
    expect(stampsBadge([card(9), card(0, 10, 1)])).toBe("1 prêmio");
    expect(stampsBadge([card(0, 10, 2), card(0, 5, 1)])).toBe("3 prêmios");
  });
  it("sem cartão ou sem selo, nada; meta reduzida pela loja não passa do total", () => {
    expect(stampsBadge([])).toBeNull();
    expect(stampsBadge([card(0)])).toBeNull();
    expect(stampsBadge([card(8, 5)])).toBe("5 de 5");
  });
});
