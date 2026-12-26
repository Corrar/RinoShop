/** Admin cria a loja de teste com um clique (ou pelo "Cadastrar loja"): ativa, fora das vitrines, sem vaga do piloto. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let adminId = "";
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireAdmin: async () => ({ id: adminId, role: "ADMIN" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
// o ponto novo é procurado no mapa (fora da máquina): aqui só conta quem foi chamado
const syncWalletPlace = vi.fn(async (id: string) => void id);
vi.mock("@/lib/google-wallet-sync", async (orig) => ({
  ...(await orig<typeof import("@/lib/google-wallet-sync")>()),
  inBackground: (task: () => Promise<void>) => void task(),
  syncWalletPlace,
}));
// nenhum e-mail sai de verdade: guarda o texto para conferir
const mails: string[] = [];
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (_to: string, _subject: string, html: string, text: string) => (mails.push(`${html}\n${text}`), true),
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  },
}));

const { createTestStore } = await import("@/app/admin/lojas/actions");
const { inviteMerchant } = await import("@/app/admin/lojas/nova/actions");
const { setStoreCity } = await import("@/app/admin/lojas/city-actions");
const TRES_LAGOAS = "5008305";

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

const invite = async (over: Record<string, string> = {}) => {
  const categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
  const fd = new FormData();
  for (const [k, v] of Object.entries({
    ownerName: "Pessoa Testadora",
    email: `${TAG}-${randomUUID().slice(0, 6)}@teste.vitraa`,
    ownerPhone: "(18) 99777-1234",
    storeName: "Teste da Pessoa",
    categoryId,
    cityId: "3543808",
    address: "Rua de Teste, 10",
    neighborhood: "Centro",
    testStore: "on",
    ...over,
  }))
    fd.set(k, v);
  const r = (await inviteMerchant({ ok: false, message: "" }, fd))!;
  if (r.invite) users.push((await db.store.findUniqueOrThrow({ where: { id: r.invite.storeId }, select: { ownerId: true } })).ownerId);
  return r;
};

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
    const r = await invite();
    expect(r.ok).toBe(true);
    const store = await db.store.findUniqueOrThrow({ where: { id: r.invite!.storeId }, select: { isTest: true, pilotNumber: true, city: true, state: true } });
    expect(store).toEqual({ isTest: true, pilotNumber: null, city: "Rinópolis", state: "SP" });
    expect(r.invite!.pilotNumber).toBeNull();
  });

  it("a loja nasce na cidade escolhida; sem cidade ou fora do app, não cadastra", async () => {
    const r = await invite({ cityId: TRES_LAGOAS });
    expect(await db.store.findUniqueOrThrow({ where: { id: r.invite!.storeId }, select: { city: true, state: true } })).toEqual({ city: "Três Lagoas", state: "MS" });
    // São Paulo (capital) existe, mas o app não atende
    for (const cityId of ["", "3550308", "abc"]) {
      const bad = await invite({ cityId });
      expect(bad.ok).toBe(false);
      expect(bad.errors?.cityId?.[0]).toBeTruthy();
    }
  });

  it("e-mail que já tem conta: a resposta e o e-mail não falam em senha que pode não existir", async () => {
    const email = `${TAG}-google@teste.vitraa`;
    users.push((await db.user.create({ data: { email, name: "Conta do Google", passwordHash: "x", passwordSet: false, role: "CUSTOMER" }, select: { id: true } })).id);
    const r = await invite({ email, sendEmail: "on" });
    expect(r).toMatchObject({ ok: true, invite: { existingAccount: true } });
    expect(mails).toHaveLength(1);
    for (const text of [r.message!, mails[0]]) {
      expect(text).toContain("Google, Apple ou e-mail e senha");
      expect(text).not.toMatch(/senha (de sempre|que já usa)/);
    }
  });

  it("e-mail de conta desativada: recusa antes de criar a loja", async () => {
    const email = `${TAG}-inativa@teste.vitraa`;
    const u = await db.user.create({ data: { email, name: "Conta Parada", passwordHash: "x", role: "CUSTOMER", active: false }, select: { id: true } });
    users.push(u.id);
    const r = await invite({ email });
    expect(r.ok).toBe(false);
    expect(r.errors?.email?.[0]).toMatch(/desativada/);
    expect(await db.store.count({ where: { ownerId: u.id } })).toBe(0);
    expect((await db.user.findUniqueOrThrow({ where: { id: u.id } })).role).toBe("CUSTOMER");
  });
});

describe("corrigir a cidade de uma loja", () => {
  const change = (id: string, cityId: string) => {
    const fd = new FormData();
    fd.set("id", id);
    fd.set("cityId", cityId);
    return setStoreCity(null, fd);
  };
  const place = (id: string) => db.store.findUniqueOrThrow({ where: { id }, select: { city: true, state: true, latitude: true, longitude: true, geocodedAt: true } });

  it("troca cidade e estado e procura o ponto do mapa de novo", async () => {
    const id = (await invite()).invite!.storeId;
    await db.store.update({ where: { id }, data: { latitude: -21.7283, longitude: -50.7226, geocodedAt: new Date() } });

    // cidade que o app não atende: nada muda
    expect((await change(id, "3550308"))?.ok).toBe(false);
    // a mesma cidade: o ponto certo não se perde
    expect((await change(id, "3543808"))?.ok).toBe(true);
    expect(await place(id)).toMatchObject({ city: "Rinópolis", latitude: -21.7283 });
    expect(syncWalletPlace).not.toHaveBeenCalled();

    expect((await change(id, TRES_LAGOAS))?.ok).toBe(true);
    expect(await place(id)).toEqual({ city: "Três Lagoas", state: "MS", latitude: null, longitude: null, geocodedAt: null });
    expect(syncWalletPlace).toHaveBeenCalledWith(id);
  });

  it("loja excluída não muda", async () => {
    const id = (await invite()).invite!.storeId;
    await db.store.update({ where: { id }, data: { status: "DELETED", deletedAt: new Date() } });
    expect((await change(id, TRES_LAGOAS))?.ok).toBe(false);
    expect((await place(id)).city).toBe("Rinópolis");
  });
});
