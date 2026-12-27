/** Lojas da cidade com cartão fidelidade que a pessoa ainda não tem (carteira do Perfil). Precisa de DATABASE_URL com o seed. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getUserLoyaltyCards } from "@/lib/loyalty-server";
import { getCardOffers } from "@/lib/queries/card-offers";
import { servedCityBySlug } from "@/lib/served-cities";

const TAG = `oferta-${randomUUID().slice(0, 8)}`;
const city = servedCityBySlug("salmourao")!;
let owner = "";
let me = "";
let categoryId = "";
let n = 0;

const user = async (name: string) => (await db.user.create({ data: { name, email: `${TAG}-${name}@teste.vitraa`, passwordHash: "x" }, select: { id: true } })).id;
/** loja de Salmourão com o cartão ligado e um produto comum */
const shop = (over: Partial<Prisma.StoreUncheckedCreateInput> = {}) => {
  const slug = `${TAG}-${++n}`;
  return db.store.create({
    data: {
      slug, ownerId: owner, categoryId, name: slug, whatsapp: "18990000000", city: "Salmourão", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", loyaltyEnabled: true,
      products: { create: { name: "Lanche", price: 2000 } },
      ...over,
    },
    select: { id: true, products: { select: { id: true } } },
  });
};
const offers = async (who = me) => (await getCardOffers(who, city)).map((o) => o.id);

beforeAll(async () => {
  [owner, me] = [await user("dona"), await user("cliente")];
  categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
});
beforeEach(() => db.store.deleteMany({ where: { slug: { startsWith: TAG } } }));
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("ofertas de cartão da cidade", () => {
  it("mostra a loja com o cartão ligado e esconde o resto", async () => {
    const ok = await shop();
    const hidden = await Promise.all([
      shop({ loyaltyEnabled: false }),
      shop({ city: "Piacatu" }),
      shop({ isTest: true }),
      shop({ status: "PENDING" }),
      // sem nada que vá para a sacola ninguém junta selo: a página do cartão também manda embora
      shop({ products: undefined }),
      shop({ products: { create: { name: "Remédio", price: 2000, requiresPrescription: true } } }),
    ]);
    const list = await offers();
    expect(list).toContain(ok.id);
    for (const h of hidden) expect(list).not.toContain(h.id);
  });

  it("nem a própria loja nem aquela em que a pessoa trabalha: lá ela não junta selo", async () => {
    const work = await shop();
    expect(await offers(owner)).not.toContain(work.id);
    const job = await db.storeStaff.create({ data: { storeId: work.id, userId: me, name: "Ana", role: "ATTENDANT", joinedAt: new Date() }, select: { id: true } });
    expect(await offers()).not.toContain(work.id);
    await db.storeStaff.update({ where: { id: job.id }, data: { removedAt: new Date() } });
    expect(await offers()).toContain(work.id);
  });

  it("cada loja aparece num lugar só: nos cartões da pessoa ou nas ofertas", async () => {
    const [stamped, gift, saved, empty] = await Promise.all([shop(), shop(), shop(), shop()]);
    await db.loyaltyCard.createMany({
      data: [
        { storeId: stamped.id, userId: me, stamps: 2 },
        { storeId: gift.id, userId: me, rewards: 1 },
        { storeId: saved.id, userId: me, walletGoogleAt: new Date() },
        // compra que não valeu selo deixa um cartão zerado, que a carteira não mostra
        { storeId: empty.id, userId: me },
      ],
    });
    expect((await getUserLoyaltyCards(me)).map((c) => c.store.id).sort()).toEqual([stamped.id, gift.id, saved.id].sort());
    expect(await offers()).toEqual([empty.id]);
  });

  it("prêmio em produto fora do ar não é prometido", async () => {
    const s = await shop();
    await db.store.update({ where: { id: s.id }, data: { loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: s.products[0].id } });
    expect(await offers()).toEqual([s.id]);
    await db.product.update({ where: { id: s.products[0].id }, data: { available: false } });
    expect(await offers()).toEqual([]);
  });
});
