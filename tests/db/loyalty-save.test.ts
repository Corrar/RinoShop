/**
 * Painel › Fidelidade: salvar com o produto do prêmio fora do ar não trava o lojista.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));

import { saveLoyalty } from "@/app/painel/fidelidade/actions";

const SLUG = "burguer-do-ze";
const FIELDS = ["loyaltyEnabled", "loyaltyGoal", "loyaltyRewardType", "loyaltyRewardPercent", "loyaltyRewardAmount", "loyaltyRewardProductId", "loyaltyCardStyle", "loyaltyCardColor", "loyaltyStampIcon", "loyaltyCardName", "loyaltyMinOrder", "loyaltyMaxDiscount"] as const;
let saved: Record<string, unknown>;
let storeId = "";
let prize: { id: string; available: boolean };
let other: { id: string; available: boolean };

async function load() {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId } })) as unknown as Record<string, unknown> };
}
function form(fields: Record<string, string>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ goal: "10", rewardType: "PRODUCT", cardStyle: "color", stampIcon: "check", cardName: "", cardColor: "", minOrder: "", ...fields })) fd.set(k, v);
  return fd;
}
const save = (fields: Record<string, string>) => saveLoyalty({ ok: false }, form(fields));

beforeAll(async () => {
  const s = await db.store.findUniqueOrThrow({ where: { slug: SLUG } });
  storeId = s.id;
  saved = Object.fromEntries(FIELDS.map((k) => [k, s[k]]));
  [prize, other] = await db.product.findMany({ where: { storeId, priceType: "FIXED" }, take: 2, select: { id: true, available: true } });
});
afterAll(async () => {
  await db.store.update({ where: { id: storeId }, data: saved });
  await db.product.updateMany({ where: { id: prize.id }, data: { available: prize.available } });
  await db.product.updateMany({ where: { id: other.id }, data: { available: other.available } });
  await db.$disconnect();
});

describe("saveLoyalty com o produto do prêmio fora do ar", () => {
  it("produto do prêmio indisponível e sem trocar: dá para mudar a cor e salvar", async () => {
    await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: prize.id } });
    await db.product.update({ where: { id: prize.id }, data: { available: false } });
    await load();
    const r = await save({ enabled: "on", rewardProductId: prize.id, cardColor: "#1E8E3E" });
    expect(r?.ok).toBe(true);
    const s = await db.store.findUniqueOrThrow({ where: { id: storeId } });
    expect(s.loyaltyCardColor).toBe("#1E8E3E");
    expect(s.loyaltyRewardProductId).toBe(prize.id);
  });

  it("produto do prêmio apagado: dá para pausar o programa", async () => {
    await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: null } });
    await load();
    const r = await save({});
    expect(r?.ok).toBe(true);
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).loyaltyEnabled).toBe(false);
  });

  it("ligar o cartão: só diz que já aparece quando a página está no ar", async () => {
    const turnOn = async (status: string) => {
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: false } });
      await load();
      me.store.status = status;
      return (await save({ enabled: "on", rewardType: "PERCENT", rewardPercent: "10" }))?.message;
    };
    expect(await turnOn("PENDING")).toBe("Cartão fidelidade ligado! Ele aparece na sua página quando a loja estiver no ar.");
    expect(await turnOn("ACTIVE")).toBe("Cartão fidelidade ligado! Ele já aparece na sua página.");
  });

  it("escolher outro produto indisponível continua recusado", async () => {
    await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: prize.id } });
    await db.product.update({ where: { id: other.id }, data: { available: false } });
    await load();
    const r = await save({ enabled: "on", rewardProductId: other.id });
    expect(r?.ok).toBe(false);
  });
});
