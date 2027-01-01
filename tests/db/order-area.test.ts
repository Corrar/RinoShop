/** Aba Orçamentos e palavras do quadro: só o que a profissão usa. Lojas só deste teste. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";
import { quotesTab, storeBoardWords } from "@/lib/queries/order-area";

const TAG = `area-ped-${randomUUID().slice(0, 8)}`;
let ownerId = "";
const shop = async (category: string, data: object = {}) => {
  const cat = await db.category.findUniqueOrThrow({ where: { slug: category }, select: { id: true } });
  const { id } = await db.store.create({ data: { slug: `${TAG}-${randomUUID().slice(0, 6)}`, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE", ...data }, select: { id: true } });
  return db.store.findUniqueOrThrow({ where: { id }, include: { category: true, subscription: { include: { plan: true } } } });
};
beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

it("lanchonete não vê Orçamentos; com um guardado, vê", async () => {
  expect(await quotesTab(await shop("lanches"))).toBeNull();
  const used = await shop("lanches");
  await db.quote.create({ data: { storeId: used.id, customerName: "Ana", customerPhone: "18900000001", text: "Festa", tokenHash: `${TAG}-o`, idemKey: `${TAG}-o` } });
  expect(await quotesTab(used)).toBe(1);
});
it("as palavras seguem o que a loja faz", async () => {
  expect(await storeBoardWords(await shop("lanches"))).toMatchObject({ one: "pedido", service: false, paper: true });
  expect(await storeBoardWords(await shop("beleza"))).toMatchObject({ one: "agendamento", service: true, paper: false });
});
