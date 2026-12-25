/** Pedido feito sem conta: guardar na conta dá o selo do cartão fidelidade. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { advanceOrder, hashOrderToken } from "@/lib/orders";
import { claimCheck, claimOrder, guestCanClaim, guestStampOffer } from "@/lib/claim-order";
import { awardStamp } from "@/lib/loyalty-server";
import { reviewTarget } from "@/lib/ratings";

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => null }));

const TAG = `guardar-${randomUUID().slice(0, 8)}`;
let owner = "", ana = "", bia = "", store = "";
let seq = 0;
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(Date.now() - n * DAY);

const user = async (n: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") =>
  (await db.user.create({ data: { name: n, email: `${TAG}-${n}@teste.local`, passwordHash: "x", role }, select: { id: true } })).id;
const order = async (d: { userId?: string; status?: "NEW" | "READY" | "COMPLETED" | "CANCELLED"; completedAt?: Date; subtotal?: number } = {}) => {
  const token = `tok-${randomUUID()}`;
  const status = d.status ?? "COMPLETED";
  const o = await db.order.create({
    data: {
      storeId: store, channel: "APP", status, number: ++seq, userId: d.userId ?? null, tokenHash: hashOrderToken(token),
      items: [], itemCount: 0, subtotal: d.subtotal ?? 3000, total: d.subtotal ?? 3000, customerName: "Ana", customerPhone: "",
      completedAt: status === "COMPLETED" ? (d.completedAt ?? new Date()) : null,
    },
    select: { id: true },
  });
  return { id: o.id, token };
};
const card = (userId: string) => db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: store, userId } } });
const ownerOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).userId;

beforeAll(async () => {
  [owner, ana, bia] = [await user("dona", "MERCHANT"), await user("ana"), await user("bia")];
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  store = (await db.store.create({ data: { slug: TAG, ownerId: owner, categoryId: category.id, name: "Loja Guardar", city: "Rinópolis", state: "SP" } })).id;
});
beforeEach(async () => {
  await db.loyaltyCard.deleteMany({ where: { storeId: store } });
  await db.order.deleteMany({ where: { storeId: store } });
  await db.store.update({ where: { id: store }, data: { loyaltyEnabled: true, loyaltyGoal: 10, loyaltyRewardType: "PERCENT", loyaltyRewardPercent: 20, loyaltyMinOrder: null } });
});
afterAll(async () => {
  await db.loyaltyCard.deleteMany({ where: { storeId: store } });
  await db.order.deleteMany({ where: { storeId: store } });
  await db.store.delete({ where: { id: store } });
  await db.user.deleteMany({ where: { id: { in: [owner, ana, bia] } } });
  await db.$disconnect();
});

describe("claimOrder", () => {
  it("pedido concluído: vai para a conta e ganha o selo, uma vez só", async () => {
    const o = await order();
    expect(await claimOrder(o.id, o.token, ana)).toMatchObject({ ok: true, slug: TAG });
    expect(await claimOrder(o.id, o.token, ana)).toMatchObject({ ok: true });
    expect(await ownerOf(o.id)).toBe(ana);
    expect((await card(ana))?.stamps).toBe(1);
  });
  it("pedido em andamento: guarda agora e o selo entra quando a loja concluir", async () => {
    const o = await order({ status: "READY" });
    expect((await claimOrder(o.id, o.token, ana)).ok).toBe(true);
    expect((await card(ana))?.stamps ?? 0).toBe(0);
    await advanceOrder(store, o.id, "READY");
    expect((await card(ana))?.stamps).toBe(1);
  });
  it("código errado, pedido de outra conta, cancelado ou da dona: não muda nada", async () => {
    const guest = await order();
    expect((await claimOrder(guest.id, "errado", ana)).ok).toBe(false);
    expect((await claimOrder(guest.id, null, ana)).ok).toBe(false);
    expect((await claimOrder(guest.id, guest.token, owner)).ok).toBe(false);
    expect(await ownerOf(guest.id)).toBeNull();
    const cancelled = await order({ status: "CANCELLED" });
    expect((await claimOrder(cancelled.id, cancelled.token, ana)).ok).toBe(false);
    const bias = await order({ userId: bia });
    expect((await claimOrder(bias.id, bias.token, ana)).ok).toBe(false);
    expect(await ownerOf(bias.id)).toBe(bia);
    expect(await card(ana)).toBeNull();
  });
  it("duas contas juntas: só uma fica com o pedido e com o selo", async () => {
    const o = await order();
    const r = await Promise.all([claimOrder(o.id, o.token, ana), claimOrder(o.id, o.token, bia)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
    expect(((await card(ana))?.stamps ?? 0) + ((await card(bia))?.stamps ?? 0)).toBe(1);
  });
  it("pedido com mais de 30 dias: guarda na conta, mas sem selo", async () => {
    const o = await order({ completedAt: daysAgo(40) });
    expect((await claimOrder(o.id, o.token, ana)).ok).toBe(true);
    expect(await ownerOf(o.id)).toBe(ana);
    expect((await card(ana))?.stamps ?? 0).toBe(0);
  });
  it("avaliar pelo pedido sem conta também dá o selo", async () => {
    const o = await order();
    expect((await reviewTarget(o.id, o.token, bia)).ok).toBe(true);
    expect((await card(bia))?.stamps).toBe(1);
  });
});

describe("1 selo por dia, mesmo guardando pedidos fora de ordem", () => {
  it("pedido antigo guardado depois não abre um segundo selo no dia de hoje", async () => {
    const [today, old, todayToo, oldToo] = [await order(), await order({ completedAt: daysAgo(3) }), await order(), await order({ completedAt: daysAgo(3) })];
    for (const o of [today, old, todayToo, oldToo]) await claimOrder(o.id, o.token, ana);
    const c = await card(ana);
    expect(c?.stamps).toBe(2);
    // a data do último selo não anda para trás
    expect(Date.now() - c!.lastStampAt!.getTime()).toBeLessThan(DAY);
  });
  it("outro pedido do dia que não valeu selo (abaixo do mínimo) não bloqueia", async () => {
    await db.store.update({ where: { id: store }, data: { loyaltyMinOrder: 2000 } });
    const [today, small, good] = [await order(), await order({ completedAt: daysAgo(3), subtotal: 500 }), await order({ completedAt: daysAgo(3) })];
    for (const o of [today, small, good]) await claimOrder(o.id, o.token, ana);
    expect((await card(ana))?.stamps).toBe(2);
  });
  it("awardStamp segue valendo para quem pede com conta", async () => {
    const o = await order({ userId: ana });
    expect((await awardStamp(o.id))?.stamped).toBe(true);
  });
});

describe("claimCheck e guestStampOffer (sem mudar nada)", () => {
  it("diz se é da conta, pode ser guardado ou não serve", async () => {
    const g = await order();
    expect(await claimCheck(g.id, g.token, ana)).toMatchObject({ kind: "claimable", storeName: "Loja Guardar" });
    expect((await claimCheck(g.id, "errado", ana)).kind).toBe("no");
    const mine = await order({ userId: ana });
    expect((await claimCheck(mine.id, null, ana)).kind).toBe("owned");
    expect(await ownerOf(g.id)).toBeNull();
  });
  it("convite para a conta: só pedido sem conta, com o código certo e que daria para guardar", async () => {
    const g = await order();
    expect(await guestCanClaim(g.id, g.token, null)).toBe(true);
    expect(await guestCanClaim(g.id, g.token, ana)).toBe(true);
    expect(await guestCanClaim(g.id, "errado", null)).toBe(false);
    expect(await guestCanClaim(g.id, null, null)).toBe(false);
    expect(await guestCanClaim(g.id, g.token, owner)).toBe(false);
    const cancelled = await order({ status: "CANCELLED" });
    expect(await guestCanClaim(cancelled.id, cancelled.token, null)).toBe(false);
    const mine = await order({ userId: ana });
    expect(await guestCanClaim(mine.id, mine.token, null)).toBe(false);
    expect(await guestCanClaim(mine.id, mine.token, ana)).toBe(false);
    expect(await ownerOf(g.id)).toBeNull();
  });
  it("equipe da loja: sem convite (o link chega no WhatsApp da loja), mas quem comprou de verdade ainda guarda", async () => {
    const g = await order();
    const staff = await db.storeStaff.create({ data: { storeId: store, userId: bia, role: "ATTENDANT", name: "Bia", joinedAt: new Date() }, select: { id: true } });
    try {
      expect(await guestCanClaim(g.id, g.token, bia)).toBe(false);
      expect(await guestCanClaim(g.id, g.token, ana)).toBe(true);
      // comprou sem conta e entrou depois pelo próprio convite: confirma e guarda, sem ganhar selo
      expect((await claimCheck(g.id, g.token, bia)).kind).toBe("claimable");
      expect((await claimOrder(g.id, g.token, bia)).ok).toBe(true);
      expect((await card(bia))?.stamps ?? 0).toBe(0);
      // saiu da equipe: volta a ver o convite
      await db.storeStaff.update({ where: { id: staff.id }, data: { removedAt: new Date() } });
      const other = await order();
      expect(await guestCanClaim(other.id, other.token, bia)).toBe(true);
    } finally {
      await db.storeStaff.delete({ where: { id: staff.id } });
    }
  });
  it("oferece o selo só quando o pedido vai mesmo ganhar", async () => {
    const g = await order();
    expect(await guestStampOffer(g.id, null)).toMatchObject({ goal: 10 });
    expect(await guestStampOffer(g.id, owner)).toBeNull();
    expect(await guestStampOffer((await order({ completedAt: daysAgo(40) })).id, null)).toBeNull();
    expect(await guestStampOffer((await order({ status: "CANCELLED" })).id, null)).toBeNull();
    expect(await guestStampOffer((await order({ userId: ana })).id, ana)).toBeNull();
    // já ganhou o selo de hoje: não promete outro
    await db.loyaltyCard.create({ data: { storeId: store, userId: bia, stamps: 1, lastStampAt: new Date() } });
    expect(await guestStampOffer(g.id, bia)).toBeNull();
    await db.store.update({ where: { id: store }, data: { loyaltyMinOrder: 5000 } });
    expect(await guestStampOffer(g.id, null)).toBeNull();
    await db.store.update({ where: { id: store }, data: { loyaltyMinOrder: null, loyaltyEnabled: false } });
    expect(await guestStampOffer(g.id, null)).toBeNull();
  });
});
