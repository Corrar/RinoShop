import { describe, expect, it } from "vitest";
import { LOYALTY_MAX_REWARDS, addStamp, loyaltyRules, progressText, rewardDiscount, rulesText, stampCheck } from "@/lib/loyalty";

const rules = loyaltyRules({
  loyaltyEnabled: true,
  loyaltyGoal: 10,
  loyaltyRewardPercent: 40,
  loyaltyMaxDiscount: null,
  loyaltyMinOrder: 20_00,
});

const order = (over: Partial<Parameters<typeof stampCheck>[1]> = {}) => ({
  userId: "user_1",
  ownerId: "owner_1",
  subtotal: 30_00,
  usedReward: false,
  completedAt: new Date("2026-12-15T15:00:00Z"),
  ...over,
});

describe("loyaltyRules", () => {
  it("traz valores fora da faixa para dentro", () => {
    const r = loyaltyRules({ loyaltyEnabled: true, loyaltyGoal: 1, loyaltyRewardPercent: 250, loyaltyMaxDiscount: 0, loyaltyMinOrder: -5 });
    expect(r).toEqual({ enabled: true, goal: 3, rewardPercent: 100, maxDiscount: null, minOrder: null });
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
    expect(progressText({ stamps: 7, rewards: 0 }, rules)).toBe("Faltam 3 compras para ganhar 40% off");
    expect(progressText({ stamps: 9, rewards: 0 }, rules)).toBe("Falta 1 compra para ganhar 40% off");
    expect(progressText({ stamps: 2, rewards: 1 }, rules)).toBe("Você tem 1 prêmio de 40% off para usar");
  });
  it("regra da loja", () => {
    const brl = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
    expect(rulesText({ ...rules, maxDiscount: 30_00 }, brl)).toBe(
      "A cada 10 compras, 40% off na próxima (pedidos a partir de R$ 20,00, desconto de até R$ 30,00).",
    );
  });
});
