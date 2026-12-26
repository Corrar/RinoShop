/** Admin → Usuários: trocar o papel de uma conta sem deixar loja órfã nem link de senha valendo. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const TAG = `admusr-${randomUUID().slice(0, 8)}`;
let me: { id: string };

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { setUserActive, setUserRole } = await import("@/app/admin/usuarios/actions");
const { createAuthLink, findAuthToken } = await import("@/lib/tokens");
const { revokeAllSessions } = await import("@/lib/revoke");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const user = (n: string, role: "MERCHANT" | "ADMIN" = "MERCHANT") =>
  db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: n, passwordHash: "x", role }, select: { id: true } });

let categoryId: string;
beforeAll(async () => {
  me = await user("admin", "ADMIN");
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
});

afterAll(async () => {
  await db.order.deleteMany({ where: { store: { slug: { startsWith: TAG } } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("setUserRole", () => {
  it("não rebaixa para consumidor quem tem loja no ar: os pedidos ficariam sem ninguém para ver", async () => {
    const m = await user("lojista");
    await db.store.create({
      data: { slug: `${TAG}-loja`, ownerId: m.id, categoryId, name: "Loja do Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE" },
    });
    const r = await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "CUSTOMER" }));
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("Loja do Teste");
    // suspender não basta (a loja suspensa pode voltar ao ar): o aviso não pode prometer isso
    expect(r?.message).not.toMatch(/suspend/i);
    expect((await db.user.findUniqueOrThrow({ where: { id: m.id } })).role).toBe("MERCHANT");

    // loja excluída: pode
    await db.store.updateMany({ where: { ownerId: m.id }, data: { status: "DELETED", deletedAt: new Date() } });
    expect((await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "CUSTOMER" })))?.ok).toBe(true);
  });

  it("virar administrador invalida os links de senha e de convite ainda pendentes", async () => {
    const m = await user("colaborador");
    const invite = await createAuthLink(m.id, "INVITE");
    const reset = await createAuthLink(m.id, "RESET");
    const raw = (url: string) => url.split("/").at(-1)!;
    expect(await findAuthToken(raw(reset.url))).not.toBeNull();

    expect((await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "ADMIN" })))?.ok).toBe(true);
    expect(await findAuthToken(raw(invite.url))).toBeNull();
    expect(await findAuthToken(raw(reset.url))).toBeNull();
  });

  it("derrubar as sessões (celular perdido) também invalida o link de senha pendente", async () => {
    const m = await user("perdeu");
    const reset = await createAuthLink(m.id, "RESET");
    await revokeAllSessions(m.id);
    expect(await findAuthToken(reset.url.split("/").at(-1)!)).toBeNull();
  });
});

describe("setUserActive", () => {
  const off = (id: string) => setUserActive(null, fd({ id, active: "false" }));
  const shop = (ownerId: string, name: string, status: "ACTIVE" | "SUSPENDED" = "ACTIVE") =>
    db.store.create({ data: { slug: `${TAG}-${randomUUID().slice(0, 6)}`, ownerId, categoryId, name, status }, select: { id: true } });
  const order = (storeId: string, status: "NEW" | "COMPLETED") =>
    db.order.create({ data: { storeId, channel: "APP", status, items: [], itemCount: 1, subtotal: 1000, total: 1000 }, select: { id: true } });

  it("dono de loja com pedido em aberto: recusa e diz o que fazer, senão ninguém atende o cliente", async () => {
    const m = await user("dono-aberto");
    const s = await shop(m.id, "Burguer do Teste");
    await order(s.id, "NEW");
    await order(s.id, "COMPLETED");
    const r = await off(m.id);
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("Burguer do Teste tem 1 pedido em aberto");
    expect(r?.message).toMatch(/suspenda a loja/i);
    expect((await db.user.findUniqueOrThrow({ where: { id: m.id } })).active).toBe(true);

    // já suspensa: o conselho não pode ser o mesmo
    await db.store.update({ where: { id: s.id }, data: { status: "SUSPENDED" } });
    const again = await off(m.id);
    expect(again?.ok).toBe(false);
    expect(again?.message).not.toMatch(/suspenda/i);
  });

  it("dono de loja sem pedido em aberto: desativa e diz que a loja saiu do app", async () => {
    const m = await user("dono-livre");
    await order((await shop(m.id, "Padaria do Teste")).id, "COMPLETED");
    const r = await off(m.id);
    expect(r).toMatchObject({ ok: true, message: "Conta desativada. Padaria do Teste saiu do app." });
    expect((await db.user.findUniqueOrThrow({ where: { id: m.id } })).active).toBe(false);
  });

  it("quem não tem loja no ar: só a conta", async () => {
    const m = await user("sem-loja");
    const removed = await shop(m.id, "Loja que saiu");
    await db.store.update({ where: { id: removed.id }, data: { status: "DELETED", deletedAt: new Date() } });
    expect(await off(m.id)).toMatchObject({ ok: true, message: "Conta desativada." });
  });
});
