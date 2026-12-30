/** Os tamanhos de costume saem só das peças daquela loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loadUsual } from "@/lib/piece-agent/usual-server";
import { axisGroup } from "@/lib/variants";

const TAG = `costume-${randomUUID().slice(0, 8)}`;
const size = (n: string) => ({ id: `tam_${n.toLowerCase()}`, name: n });
let userId = "";
let [mine, other] = ["", ""];
beforeAll(async () => {
  const category = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "moda" }, select: { id: true } });
  userId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (n: string, sizes: string[]) => {
    const { id } = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: userId, categoryId: category.id, name: "Boutique da Praça", status: "ACTIVE" }, select: { id: true } });
    await db.product.createMany({ data: [1, 2, 3].map((i) => ({ storeId: id, name: `Blusa ${i}`, price: 5990, section: "Blusas", options: [axisGroup("size", sizes.map(size))] })) });
    return id;
  };
  [mine, other] = [await make("a", ["P", "M"]), await make("b", ["G", "GG"])];
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: userId } });
  await db.user.deleteMany({ where: { id: userId } });
});

it("cada loja com o costume dela", async () => {
  expect(await loadUsual(mine)).toEqual([{ section: "Blusas", sizes: [size("P"), size("M")] }]);
  expect(await loadUsual(other)).toEqual([{ section: "Blusas", sizes: [size("G"), size("GG")] }]);
  expect(await loadUsual("nao-existe")).toEqual([]);
});
