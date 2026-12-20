/** Admin cria a loja de teste com um clique (ou pelo "Cadastrar loja"): ativa, fora das vitrines, sem vaga do piloto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let adminId = "";
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireAdmin: async () => ({ id: adminId, role: "ADMIN" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));

const { createTestStore } = await import("@/app/admin/lojas/actions");
const { inviteMerchant } = await import("@/app/admin/lojas/nova/actions");

const TAG = `lt-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const newAdmin = async () => {
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name: "Admin Teste", passwordHash: "x", role: "ADMIN" }, select: { id: true } });
  users.push(u.id);
  return u.id;
};
const click = async () => {
  try {
    return { state: await createTestStore(), url: null as string | null };
  } catch (e) {
    const url = (e as { url?: string }).url;
    if (!url) throw e;
    return { state: null, url };
  }
};

beforeAll(async () => {
  adminId = await newAdmin();
});

afterAll(async () => {
  const stores = await db.store.findMany({ where: { ownerId: { in: users } }, select: { id: true } });
  await db.product.deleteMany({ where: { storeId: { in: stores.map((s) => s.id) } } });
  await db.subscription.deleteMany({ where: { storeId: { in: stores.map((s) => s.id) } } });
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("loja de teste pelo admin", () => {
  it("um clique cria a loja de teste do admin: ativa, sem vaga do piloto, com horário e produtos", async () => {
    const { url } = await click();
    const store = await db.store.findFirstOrThrow({ where: { ownerId: adminId }, include: { products: true } });
    expect(url).toBe(`/admin/lojas/${store.id}`);
    expect(store.isTest).toBe(true);
    expect(store.status).toBe("ACTIVE");
    expect(store.pilotNumber).toBeNull();
    expect(store.pickupAvailable && store.deliveryAvailable).toBe(true);
    expect(Object.keys(JSON.parse(store.openingHours))).toHaveLength(7);
    expect(store.products.length).toBeGreaterThanOrEqual(3);
    expect(store.products.every((p) => p.available && p.price > 0)).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: adminId } })).role).toBe("ADMIN");
  });

  it("segundo clique abre a mesma loja em vez de criar outra", async () => {
    const first = await db.store.findFirstOrThrow({ where: { ownerId: adminId }, select: { id: true } });
    const { url } = await click();
    expect(url).toBe(`/admin/lojas/${first.id}`);
    expect(await db.store.count({ where: { ownerId: adminId, deletedAt: null } })).toBe(1);
  });

  it("admin que já é dono de uma loja real não ganha loja de teste", async () => {
    adminId = await newAdmin();
    const categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
    await db.store.create({ data: { slug: `${TAG}-real`, ownerId: adminId, categoryId, name: "Loja Real" } });
    const { state } = await click();
    expect(state?.ok).toBe(false);
    expect(state?.message).toMatch(/Cadastrar loja/);
    expect(await db.store.count({ where: { ownerId: adminId } })).toBe(1);
  });

  it("\"Cadastrar loja\" com a opção de teste: loja de teste sem vaga do piloto", async () => {
    const categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      ownerName: "Pessoa Testadora",
      email: `${TAG}-convite@teste.vitraa`,
      ownerPhone: "(18) 99777-1234",
      storeName: "Teste da Pessoa",
      categoryId,
      address: "Rua de Teste, 10",
      neighborhood: "Centro",
      testStore: "on",
    }))
      fd.set(k, v);
    const r = (await inviteMerchant({ ok: false, message: "" }, fd))!;
    expect(r.ok).toBe(true);
    const store = await db.store.findUniqueOrThrow({ where: { id: r.invite!.storeId }, select: { isTest: true, pilotNumber: true, ownerId: true } });
    users.push(store.ownerId);
    expect(store.isTest).toBe(true);
    expect(store.pilotNumber).toBeNull();
    expect(r.invite!.pilotNumber).toBeNull();
  });
});
