/** Ação do lembrete de sacola: só aceita serviço de push conhecido, loja e quantidade válidas. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.31" }) }));

const { syncCartReminder } = await import("@/app/(site)/cart-reminder-actions");

const TAG = `sacola-acao-${randomUUID().slice(0, 8)}`;
const ids: { user?: string; store?: string } = {};
const endpoints: string[] = [];
const sub = (host = "fcm.googleapis.com") => {
  const endpoint = `https://${host}/fcm/send/${TAG}-${endpoints.length}`;
  endpoints.push(endpoint);
  return { endpoint, expirationTime: null, keys: { p256dh: "k".repeat(30), auth: "a".repeat(10) } };
};

beforeAll(async () => {
  const owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  ids.user = owner.id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const store = await db.store.create({
    data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja Ação", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
    select: { id: true },
  });
  ids.store = store.id;
});

afterAll(async () => {
  await db.cartReminder.deleteMany({ where: { endpoint: { in: endpoints } } });
  if (ids.store) await db.store.deleteMany({ where: { id: ids.store } });
  if (ids.user) await db.user.deleteMany({ where: { id: ids.user } });
});

describe("syncCartReminder", () => {
  it("grava a sacola de um aparelho com aviso", async () => {
    const s = sub();
    expect(await syncCartReminder({ sub: s, storeId: ids.store, items: 2 })).toEqual({ ok: true });
    expect(await db.cartReminder.findUnique({ where: { endpoint: s.endpoint } })).toMatchObject({ storeId: ids.store, items: 2 });
  });

  it("recusa serviço de push desconhecido, quantidade fora do limite e itens sem loja", async () => {
    expect(await syncCartReminder({ sub: sub("evil.example.com"), storeId: ids.store, items: 2 })).toEqual({ ok: false });
    expect(await syncCartReminder({ sub: sub(), storeId: ids.store, items: 1000 })).toEqual({ ok: false });
    expect(await syncCartReminder({ sub: sub(), storeId: ids.store, items: -1 })).toEqual({ ok: false });
    expect(await syncCartReminder({ sub: sub(), storeId: null, items: 2 })).toEqual({ ok: false });
    expect(await syncCartReminder("lixo")).toEqual({ ok: false });
    expect(await db.cartReminder.count({ where: { endpoint: { in: endpoints.slice(1) } } })).toBe(0);
  });
});
