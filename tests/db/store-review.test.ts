/** Revisão da loja no banco: os fatos, o número de consultas e o toque que desliga o "sob consulta". */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
class Redirect extends Error {}
const fresh: string[] = [];
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: (p: string, t?: string) => void fresh.push(t ? `${p} ${t}` : p) }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  // a regra de verdade (lib/auth.ts), com a pessoa do teste no lugar da sessão
  requireMerchant: async () => {
    if (!me) throw new Redirect("/entrar");
    if (!["MERCHANT", "ADMIN"].includes(me.role)) throw new Redirect("/");
    const store = await loadStore(me.id);
    if (!store) throw new Redirect("/cadastro/empresa");
    return { user: me, store };
  },
}));
const loadStore = (ownerId: string) => db.store.findFirst({ where: { ownerId, deletedAt: null }, orderBy: { createdAt: "asc" }, include: { category: true, subscription: { include: { plan: true } } } });

const { loadStoreReview, onRequestReady } = await import("@/lib/store-review/server");
const { turnOffOnRequest, undoOffOnRequest } = await import("@/app/painel/assistente/review-actions");

const TAG = `revisao-${randomUUID().slice(0, 8)}`;
let owner: U, other: U, ana: U;
let storeId = "", otherStore = "";
const cat: Record<string, string> = {};
const user = (name: string, role: "MERCHANT" | "CUSTOMER"): Promise<U> => db.user.create({ data: { email: `${TAG}-${name}@teste.local`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const shop = (slug: string, ownerId: string) =>
  db.store.create({
    data: {
      slug, ownerId, categoryId: cat.lanches, name: "Loja da Revisão", city: "Rinópolis", state: "SP", status: "ACTIVE", whatsapp: "18999990000", logoUrl: "/l.jpg", coverUrl: "/c.jpg",
      description: "Lanches feitos na hora, todos os dias.", openingHours: JSON.stringify({ "1": [["08:00", "18:00"]] }), pickupAvailable: true,
    },
    select: { id: true },
  }).then((s) => s.id);
const add = (n: number, data: object = {}) => db.product.createMany({ data: Array.from({ length: n }, (_, i) => ({ storeId, name: `Lanche ${i + 1}`, price: 2000, imageUrl: "/f.jpg", section: "Lanches", ...data })) });
const set = (data: object) => db.store.update({ where: { id: storeId }, data });
const review = async () => loadStoreReview((await loadStore(owner.id))!);
const ids = async () => (await review()).findings.map((f) => f.id);
const isOn = async (id = storeId) => (await db.store.findUniqueOrThrow({ where: { id }, select: { catalogOnRequest: true } })).catalogOnRequest;

beforeAll(async () => {
  for (const slug of ["lanches", "farmacias"]) cat[slug] = (await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } })).id;
  [owner, other, ana] = await Promise.all([user("Dona", "MERCHANT"), user("Outra", "MERCHANT"), user("Ana", "CUSTOMER")]);
  storeId = await shop(TAG, owner.id);
  otherStore = await shop(`${TAG}-b`, other.id);
  await db.storeStaff.create({ data: { storeId, userId: ana.id, name: "Ana", role: "ATTENDANT", joinedAt: new Date() } });
});
beforeEach(async () => {
  me = owner;
  fresh.length = 0;
  await db.product.deleteMany({ where: { storeId } });
  await db.vehicle.deleteMany({ where: { storeId } });
  await db.store.updateMany({ where: { id: { in: [storeId, otherStore] } }, data: { catalogOnRequest: false, sellsVehicles: false, extraCategoryId: null } });
});
afterAll(async () => {
  await db.storeStaff.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherStore] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("os fatos da loja", () => {
  it("loja certa não tem nada para arrumar; a vazia pede o cadastro", async () => {
    expect(await ids()).toEqual(["vazia"]);
    await add(3);
    expect(await ids()).toEqual([]);
  });

  it("lê do banco o item travado, o sem foto, o esgotado antigo e o jeito de cobrar", async () => {
    await add(3);
    await db.product.create({ data: { storeId, name: "Pizza", price: 4000, options: [{ id: "g1", name: "Massa", min: 1, max: 1, choices: [{ id: "m1", name: "Fina", price: 0, off: true }] }] } });
    const old = await db.product.create({ data: { storeId, name: "Antigo", price: 900, imageUrl: "/f.jpg", available: false } });
    await db.$executeRaw`UPDATE "Product" SET "updatedAt" = now() - interval '60 days' WHERE id = ${old.id}`;
    await db.product.create({ data: { storeId, name: "Açaí", description: "300 ml R$ 12,00\n500 ml R$ 18,00", price: 1200, imageUrl: "/f.jpg" } });
    const { findings } = await review();
    expect(findings.map((f) => f.id)).toEqual(["parados", "cobranca", "sem-foto", "esgotados"]);
    expect(findings[0].title).toBe("1 item não pode ser pedido");
  });

  it("garagem: conta só o veículo à venda", async () => {
    await set({ sellsVehicles: true });
    expect(await ids()).toEqual(["sem-veiculo"]);
    await db.vehicle.create({ data: { storeId, brand: "Marca", model: "Modelo", status: "SOLD" } });
    expect(await ids()).toEqual(["sem-veiculo"]);
    await db.vehicle.updateMany({ where: { storeId }, data: { status: "AVAILABLE" } });
    expect(await ids()).toEqual([]);
  });
});

describe("desligar o sob consulta", () => {
  beforeEach(async () => {
    await add(12);
    await db.store.updateMany({ where: { id: { in: [storeId, otherStore] } }, data: { catalogOnRequest: true } });
  });

  it("um toque desliga, o aviso some, e desfazer liga de novo", async () => {
    const before = await loadStore(owner.id);
    expect((await review()).findings[0]).toMatchObject({ id: "sob-consulta", act: "off-request" });
    expect(await onRequestReady(before!)).toBe(12);
    expect(await turnOffOnRequest()).toEqual({ ok: true });
    expect(await isOn()).toBe(false);
    expect(await ids()).toEqual([]);
    expect(await onRequestReady((await loadStore(owner.id))!)).toBe(0);
    // as mesmas páginas do formulário de Minha loja
    expect(fresh).toEqual(["/painel layout", `/loja/${TAG}`, "/"]);
    expect(await undoOffOnRequest()).toEqual({ ok: true });
    expect(await ids()).toEqual(["sob-consulta"]);
    // nada mais da loja mudou
    const after = await loadStore(owner.id);
    expect({ ...after, updatedAt: null }).toEqual({ ...before, updatedAt: null });
  });

  it("outro lojista só mexe na loja dele, e um id mandado pelo navegador não vale", async () => {
    me = other;
    await (turnOffOnRequest as (id?: string) => Promise<unknown>)(storeId);
    expect(await isOn()).toBe(true);
    expect(await isOn(otherStore)).toBe(false);
  });

  it("funcionário e quem não entrou não mudam", async () => {
    for (const [who, to] of [[ana, "/"], [null, "/entrar"]] as const) {
      me = who;
      await expect(turnOffOnRequest(), String(who?.name)).rejects.toThrow(to);
      await expect(undoOffOnRequest(), String(who?.name)).rejects.toThrow(to);
    }
    expect(await isOn()).toBe(true);
    expect(fresh).toEqual([]);
  });

  it("segunda categoria farmácia: não avisa", async () => {
    await set({ extraCategoryId: cat.farmacias });
    expect(await ids()).toEqual([]);
    expect(await onRequestReady((await loadStore(owner.id))!)).toBe(0);
  });
});

describe("as escolhas do cardápio", () => {
  const extras = (id: string, name: string, min = 0) => ({ id, name, min, max: 1, choices: [{ id: `${id}a`, name: "Granola", price: 0 }, { id: `${id}b`, name: "Banana", price: 0 }] });
  it("combo montado uma vez só, escolha repetida e combo só escrito, cada um num ponto", async () => {
    await add(3);
    await db.product.create({ data: { storeId, name: "Combo 2 açaís", price: 3000, imageUrl: "/f.jpg", section: "Açaí", options: [extras("g1", "Adicionais")] } });
    await db.product.create({ data: { storeId, name: "Vitamina", price: 1500, imageUrl: "/f.jpg", section: "Açaí", options: [extras("g2", "Sabor", 1), extras("g3", "sabor", 1)] } });
    await db.product.create({ data: { storeId, name: "Açaí 500 ml", price: 1500, imageUrl: "/f.jpg", section: "Açaí", options: [extras("g4", "Adicionais")] } });
    await db.product.create({ data: { storeId, name: "Combo da casa", price: 3000, imageUrl: "/f.jpg", section: "Açaí", description: "1x Açaí 500 ml + 1x Lanche 1" } });
    expect(await ids()).toEqual(["combo-uma-vez", "escolha-repetida", "combo-escrito"]);
    // ligado, o ponto some e o jeito de cobrar também não reclama
    await db.product.updateMany({ where: { storeId, name: "Combo 2 açaís" }, data: { build: { units: 2, name: "Açaí" } } });
    expect(await ids()).toEqual(["escolha-repetida", "combo-escrito"]);
  });
});
