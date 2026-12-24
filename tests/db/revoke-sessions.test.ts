/** Celular perdido: derrubar as sessões também corta os avisos (push) nos aparelhos antigos. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { setPasswordAndRotateSession } from "@/lib/auth";
import { revokeAllSessions } from "@/lib/revoke";
import { createAuthLink, findAuthToken } from "@/lib/tokens";

// troca de senha renova a sessão deste aparelho (cookie); fora de uma requisição, um pote falso
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined, delete: () => undefined }) }));

const TAG = `revoke-${randomUUID().slice(0, 8)}`;

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const sub = (userId: string, n: string) => ({ userId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${n}`, p256dh: "k", auth: "a" });

describe("revokeAllSessions", () => {
  it("invalida as sessões e apaga os avisos só dessa conta", async () => {
    const a = await db.user.create({ data: { email: `${TAG}-a@teste.vitraa`, name: "A", passwordHash: "x" } });
    const b = await db.user.create({ data: { email: `${TAG}-b@teste.vitraa`, name: "B", passwordHash: "x" } });
    await db.pushSubscription.createMany({ data: [sub(a.id, "1"), sub(a.id, "2"), sub(b.id, "3")] });

    await revokeAllSessions(a.id);

    const after = await db.user.findUniqueOrThrow({ where: { id: a.id } });
    expect(after.sessionVersion).toBe(a.sessionVersion + 1);
    expect(await db.pushSubscription.count({ where: { userId: a.id } })).toBe(0);
    expect(await db.pushSubscription.count({ where: { userId: b.id } })).toBe(1);
  });

  it("também para os avisos de acompanhamento dos pedidos dessa conta", async () => {
    const store = await db.store.findFirstOrThrow({ select: { id: true } });
    const u = await db.user.create({ data: { email: `${TAG}-c@teste.vitraa`, name: "C", passwordHash: "x" } });
    const o = await db.order.create({
      data: { storeId: store.id, userId: u.id, channel: "APP", status: "NEW", number: 900_000_000 + Math.floor(Math.random() * 1e6), items: [], itemCount: 0, subtotal: 0, total: 0, customerName: "C", customerPhone: "" },
    });
    await db.orderWatch.create({ data: { orderId: o.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-w`, p256dh: "k", auth: "a" } });
    await revokeAllSessions(u.id);
    expect(await db.orderWatch.count({ where: { orderId: o.id } })).toBe(0);
    await db.order.delete({ where: { id: o.id } });
  });
});

describe("setPasswordAndRotateSession", () => {
  it("senha nova: convite e link de senha mandados antes deixam de abrir a conta", async () => {
    const u = await db.user.create({ data: { email: `${TAG}-d@teste.vitraa`, name: "D", passwordHash: "x" } });
    const raw = (url: string) => url.split("/").at(-1)!;
    const invite = raw((await createAuthLink(u.id, "INVITE")).url);
    const reset = raw((await createAuthLink(u.id, "RESET")).url);
    expect(await findAuthToken(invite)).not.toBeNull();

    await setPasswordAndRotateSession(u.id, "uma-senha-nova-9");

    expect(await findAuthToken(invite)).toBeNull();
    expect(await findAuthToken(reset)).toBeNull();
    const after = await db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(after).toMatchObject({ passwordSet: true, sessionVersion: u.sessionVersion + 1 });
  });
});
