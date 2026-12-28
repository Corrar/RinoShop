/** Tela de entregas do app do motoboy: junta as lojas em que a pessoa entrega agora, e só o que é dela. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { storeZone } from "@/lib/store-zone";
import { after, dealWorld, form, HOUR, key, MIN, MISSING, must, NOW, signBy } from "./courier-deal-kit";

let me: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me, requireUser: async () => me, renewSession: async () => undefined }));
vi.mock("@/lib/courier/notify", () => ({ announce: () => {} }));
vi.mock("@/lib/courier/queue", () => ({ queueDay: async () => true }));

const { riderDeliveries, riderBoard } = await import("@/lib/courier/app-deliveries");
const { GET } = await import("@/app/motoboy/entregas/lista/route");
const { acceptDeal, sendInvite } = await import("@/lib/courier/deal");
const day = await import("@/lib/courier/day");

const TAG = `app-entregas-${randomUUID().slice(0, 8)}`;
const CODE = "7391";
const w = dealWorld(`${TAG}-rede`);
let category = "", owner = "", rider = "", other = "", client = "";
const store = (n: string, more: object = {}) =>
  db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: owner, categoryId: category, name: `Loja ${n}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: "{}", ...more } as Parameters<typeof db.store.create>[0]["data"] });
const joins = (storeId: string, userId: string, more: object = {}) => db.storeStaff.create({ data: { storeId, userId, name: "Entregador", role: "COURIER", joinedAt: new Date(), ...more } });
let number = 1;
const order = (storeId: string, courierId: string, status: "ACCEPTED" | "READY" | "COMPLETED", more: object = {}) =>
  db.order.create({
    data: {
      storeId, courierId, status, number: number++, channel: "APP", mode: "DELIVERY", userId: client, customerName: "Cliente Silva", customerPhone: "18977776666", address: "Rua Secreta, 20", neighborhood: "Jardim", reference: "Portão azul",
      items: JSON.stringify([]), itemCount: 0, subtotal: 2000, total: 2000, deliveryCharged: 0, ...(status === "COMPLETED" ? { completedAt: new Date() } : { handoff: { create: { code: CODE } } }), ...more,
    } as Parameters<typeof db.order.create>[0]["data"],
  });
const clear = async () => {
  await db.order.deleteMany({ where: { store: { ownerId: owner } } });
  await db.store.deleteMany({ where: { ownerId: owner } });
};

beforeAll(async () => {
  const user = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => (await db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role } })).id;
  [owner, rider, other, client] = await Promise.all([user("dona", "MERCHANT"), user("moto"), user("outro"), user("cliente")]);
  category = (await db.category.findFirstOrThrow()).id;
});
beforeEach(async () => {
  me = null;
  await clear();
});
afterAll(async () => {
  await clear();
  await w.clean();
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("entregas de todas as lojas", () => {
  it("junta a loja fixa e a do dia, cada uma com os pedidos dela", async () => {
    const [a, b, c] = await Promise.all([store("a", { latitude: -21.72, longitude: -50.72 }), store("b", { whatsapp: "", phone: "1833330000" }), store("c")]);
    // a ordem das lojas é pelo nome, não por quem entrou antes
    const mb = await joins(b.id, rider, { endsAt: new Date(Date.now() + HOUR), joinedAt: new Date(Date.now() - HOUR) });
    const ma = await joins(a.id, rider);
    const [oa, ob] = [await order(a.id, ma.id, "READY"), await order(b.id, mb.id, "ACCEPTED")];
    // de outra pessoa: na loja em que ela não entrega e na loja em que entrega
    await order(c.id, (await joins(c.id, other)).id, "READY");
    await order(a.id, (await joins(a.id, other)).id, "READY");
    const { stores } = await riderDeliveries(rider, new Date());
    expect(stores.map((s) => [s.store.slug, s.open.map((o) => o.id)])).toEqual([[a.slug, [oa.id]], [b.slug, [ob.id]]]);
    expect(stores.find((s) => s.store.slug === a.slug)!.store).toEqual({ slug: a.slug, name: "Loja a", logoUrl: a.logoUrl, brandColor: a.brandColor, city: "Rinópolis", state: "SP", phone: "18990000000", address: "Rua A, 1", neighborhood: "Centro", point: { lat: -21.72, lng: -50.72 } });
    expect(stores.find((s) => s.store.slug === b.slug)!.store.point).toBeNull();
    // sem WhatsApp, o telefone
    expect(stores.find((s) => s.store.slug === b.slug)!.store.phone).toBe("1833330000");
  });

  it("loja sem pedido vem vazia; atendente, retirado e prazo vencido não vêm", async () => {
    const [a, b, c, d] = await Promise.all(["a", "b", "c", "d"].map((n) => store(n)));
    await joins(a.id, rider);
    await joins(b.id, rider, { role: "ATTENDANT" });
    await joins(c.id, rider, { removedAt: new Date() });
    await joins(d.id, rider, { endsAt: new Date(Date.now() - HOUR) });
    const { stores } = await riderDeliveries(rider, new Date());
    expect(stores).toHaveLength(1);
    expect(stores[0]).toMatchObject({ store: { slug: a.slug }, open: [], done: [] });
  });

  it("depois de entregue, nada do cliente; e o código nunca", async () => {
    const a = await store("a");
    const m = await joins(a.id, rider);
    await order(a.id, m.id, "READY", { customerName: "Na Rua", address: "Rua Aberta, 5", customerPhone: "18911112222", reference: "" });
    await order(a.id, m.id, "COMPLETED");
    const seen = await riderBoard(rider, new Date());
    expect(seen.stores[0].done).toHaveLength(1);
    const text = JSON.stringify(seen);
    expect(text).toContain("Rua Aberta, 5");
    expect(text).not.toMatch(/Cliente Silva|18977776666|Rua Secreta|Portão azul/);
    expect(text).not.toMatch(new RegExp(`"code"|"${CODE}"`));
  });
});

describe("a lista que se atualiza sozinha", () => {
  it("sem conta, 401; com conta, só o que é dela; nada fica guardado no caminho", async () => {
    const none = await GET();
    expect([none.status, await none.json(), none.headers.get("Cache-Control")]).toEqual([401, { error: "unauthorized" }, "private, no-store"]);
    const a = await store("a");
    const o = await order(a.id, (await joins(a.id, rider)).id, "READY");
    me = { id: rider };
    const r = await GET();
    expect([r.status, r.headers.get("Cache-Control")]).toEqual([200, "private, no-store"]);
    expect((await r.json()).stores[0].open.map((x: { id: string }) => x.id)).toEqual([o.id]);
    me = { id: other };
    expect(await (await GET()).json()).toMatchObject({ stores: [], days: [] });
  });
});

describe("por cima do mapa", () => {
  it("ganho de hoje: o recebido mais o por fora, sem descontar gasto; o fixo não tem Disponível; o centro é o da cidade", async () => {
    const a = await store("a", { city: "Três Lagoas", state: "MS" });
    await joins(a.id, rider);
    const now = new Date();
    const today = new Date(`${localDayKey(now, storeZone("MS"))}T00:00:00Z`);
    await db.courierEntry.createMany({ data: [{ userId: rider, kind: "INCOME", cents: 4500, day: today }, { userId: rider, kind: "FUEL", cents: 2000, day: today }, { userId: rider, kind: "INCOME", cents: 900, day: new Date(today.getTime() - 86_400_000) }] });
    const b = await riderBoard(rider, now);
    await db.courierEntry.deleteMany({ where: { userId: rider } });
    expect(b).toMatchObject({ earnedCents: 4500, available: null });
    expect(b.center.lng).toBeCloseTo(-51.706, 2);
  });
});

describe("dia de trabalho da rede", () => {
  it("antes da conferência na porta vem só o dia; depois, a loja entra", async () => {
    await w.network();
    const s = await w.store({ latitude: -21.7, longitude: -50.7 });
    const r = await w.rider();
    const id = must(await sendInvite(s.store.id, r.profile.id, form({ missingAck: MISSING }), signBy(s.owner.id, NOW), key(), NOW)).dealId;
    const deal = await db.courierDeal.findUniqueOrThrow({ where: { id } });
    must(await acceptDeal({ dealId: id, side: "COURIER", version: deal.version, termsHash: deal.termsHash, missingAck: [] }, signBy(r.user.id, after(MIN)), after(MIN)));
    const { id: dayId, startsAt } = await db.courierDay.findFirstOrThrow({ where: { dealId: id } });
    must(await day.arrive(dayId, { userId: r.user.id, side: "COURIER" }, startsAt));
    const before = await riderBoard(r.user.id, startsAt);
    expect(before.stores).toEqual([]);
    expect(before.now).toBe(startsAt.toISOString());
    expect(before.days).toMatchObject([{ id: dayId, stage: "ARRIVED", storeName: s.store.name, tz: "America/Sao_Paulo", point: { lat: -21.7, lng: -50.7 } }]);
    expect(before.available).toBe(true);
    must(await day.checkDoor(dayId, { userId: s.owner.id, side: "STORE" }, { same: true, vio: true }, startsAt));
    const working = await riderBoard(r.user.id, startsAt);
    expect(working.stores.map((x) => x.store.slug)).toEqual([s.store.slug]);
    expect(working.days).toMatchObject([{ id: dayId, stage: "WORKING" }]);
  });
});
