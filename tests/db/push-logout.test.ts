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

const TAG = `pushout-${randomUUID().slice(0, 8)}`;
const endpoint = (n: string) => `https://fcm.googleapis.com/fcm/send/${TAG}-${n}`;
const sub = (userId: string, n: string) => ({ userId, endpoint: endpoint(n), p256dh: "k", auth: "a" });

beforeEach(() => {
  jar.clear();
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
});

afterAll(async () => {
  vi.unstubAllEnvs();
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
