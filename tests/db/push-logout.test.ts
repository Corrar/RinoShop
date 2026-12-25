/** Sair da conta desliga os avisos (push) do aparelho: o celular emprestado para de receber os pedidos. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

// cookies() do Next trocado por um pote em memória
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
  headers: async () => new Headers(),
}));

const { createSession, destroySession } = await import("@/lib/auth");
const { rememberPushDevice } = await import("@/lib/push-device");
const { watchMyQuote } = await import("@/app/(site)/orcamento/[id]/actions");
const Q = await import("@/lib/quotes");

const TAG = `pushout-${randomUUID().slice(0, 8)}`;
const endpoint = (n: string) => `https://fcm.googleapis.com/fcm/send/${TAG}-${n}`;
const sub = (userId: string, n: string) => ({ userId, endpoint: endpoint(n), p256dh: "k", auth: "a" });

beforeEach(() => {
  jar.clear();
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { store: { slug: { startsWith: TAG } } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("sair da conta", () => {
  it("apaga a inscrição de push só deste aparelho e só desta conta", async () => {
    const a = await db.user.create({ data: { email: `${TAG}-a@teste.vitraa`, name: "A", passwordHash: "x", role: "MERCHANT" } });
    await db.pushSubscription.createMany({ data: [sub(a.id, "este"), sub(a.id, "outro")] });
    await createSession(a);
    await rememberPushDevice(endpoint("este"));

    await destroySession();

    const left = await db.pushSubscription.findMany({ where: { userId: a.id }, select: { endpoint: true } });
    expect(left.map((s) => s.endpoint)).toEqual([endpoint("outro")]);
    expect([...jar.keys()]).toEqual([]);
  });

  it("sem sessão ou com o aparelho de outra conta: não apaga nada", async () => {
    const b = await db.user.create({ data: { email: `${TAG}-b@teste.vitraa`, name: "B", passwordHash: "x", role: "MERCHANT" } });
    const c = await db.user.create({ data: { email: `${TAG}-c@teste.vitraa`, name: "C", passwordHash: "x", role: "MERCHANT" } });
    await db.pushSubscription.create({ data: sub(b.id, "b") });
    await rememberPushDevice(endpoint("b"));
    await destroySession();
    expect(await db.pushSubscription.count({ where: { userId: b.id } })).toBe(1);

    await createSession(c);
    await rememberPushDevice(endpoint("b"));
    await destroySession();
    expect(await db.pushSubscription.count({ where: { userId: b.id } })).toBe(1);
  });
});

describe("endereço da loja", () => {
  it("não usa nome que já é página da equipe", async () => {
    const { uniqueSlug } = await import("@/lib/stores");
    expect(await uniqueSlug("Entrar")).toMatch(/^entrar-\d+$/);
    expect(await uniqueSlug("Responder!")).toMatch(/^responder-\d+$/);
  });
});

describe("sair da conta: avisos de orçamento e pedido", () => {
  const newUser = (n: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: n, passwordHash: "x", role } });
  const keys = { p256dh: `B${"A".repeat(86)}`, auth: "A".repeat(22) };
  const at = (n: string) => ({ endpoint: endpoint(n), ...keys });
  const watch = async (q: { id: string; token: string }, n: string) => expect(await watchMyQuote(q.id, q.token, { endpoint: endpoint(n), keys })).toMatchObject({ ok: true });
  const left = async (ids: string[]) => (await db.quoteWatch.findMany({ where: { quoteId: { in: ids } }, select: { quoteId: true, endpoint: true } })).map((w) => `${ids.indexOf(w.quoteId)}:${w.endpoint.split("-").pop()}`).sort();

  it("apaga só os deste aparelho e só os da conta que saiu", async () => {
    const [owner, ana, bia] = [await newUser("loja", "MERCHANT"), await newUser("ana"), await newUser("bia")];
    const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
    const store = await db.store.create({ data: { slug: `${TAG}-loja`, ownerId: owner.id, categoryId: c.id, name: "Pinturas", city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } });
    const ask = (userId: string | null) =>
      Q.createQuote(Q.quoteInputSchema.parse({ storeId: store.id, idemKey: `k-${randomUUID()}`, text: "Pintar a sala", name: "Ana Lima", phone: `189${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` }), [], userId, `teste:${randomUUID()}`);
    const [mine, mineToo, guest, hers] = [await ask(ana.id), await ask(ana.id), await ask(null), await ask(bia.id)];
    const ids = [mine.id, mineToo.id, guest.id, hers.id];
    const order = (userId: string | null) => db.order.create({ data: { storeId: store.id, userId, customerName: "Ana", customerPhone: "18998765432", items: [], itemCount: 1, subtotal: 1000, total: 1000, watches: { create: at("casa") } }, select: { id: true } });
    const [anaOrder, guestOrder] = [await order(ana.id), await order(null)];

    // sem conta: nada fica guardado no aparelho
    await watch(guest, "casa");
    expect([...jar.keys()]).toEqual([]);

    await createSession(ana);
    await watch(mine, "casa");
    expect([...jar.keys()]).not.toContain("rs_push");
    await db.quoteWatch.createMany({ data: [{ quoteId: mineToo.id, ...at("casa") }, { quoteId: mine.id, ...at("outro") }, { quoteId: hers.id, ...at("casa") }] });
    await destroySession();

    expect(await left(ids)).toEqual(["0:outro", "2:casa", "3:casa"]);
    expect(await db.orderWatch.count({ where: { orderId: anaOrder.id } })).toBe(0);
    expect(await db.orderWatch.count({ where: { orderId: guestOrder.id } })).toBe(1);

    // no mesmo aparelho, a conta seguinte também sai limpa
    await createSession(bia);
    await destroySession();
    expect(await left(ids)).toEqual(["0:outro", "2:casa"]);
  });
});
