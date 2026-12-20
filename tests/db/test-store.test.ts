/**
 * Loja de teste: abre por link direto (página, pedido), mas não aparece em vitrine,
 * busca, cupons nem sitemap.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";
import { getActiveCoupons, getAllStoreCards, storeIsVisible } from "@/lib/queries/public";
import { getSearchIndex, search } from "@/lib/search";
import { DEFAULT_CITY } from "@/lib/served-cities";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
const sent: string[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }) => void sent.push(sub.endpoint);
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const NAME = `Quitanda Xulambs ${randomUUID().slice(0, 4)}`;
let storeId = "";
let slug = "";
let ownerId = "";

beforeAll(async () => {
  const categoryId = (await db.category.findFirstOrThrow({ where: { active: true }, select: { id: true } })).id;
  ownerId = (await db.user.create({ data: { email: `teste-${randomUUID()}@teste.vitraa`, name: "Testador", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  await db.pushSubscription.create({ data: { userId: ownerId, endpoint: `https://fcm.googleapis.com/fcm/send/teste-${randomUUID()}`, p256dh: "k", auth: "a" } });
  const s = await db.store.create({
    data: { slug: `vt-teste-${randomUUID().slice(0, 8)}`, name: NAME, ownerId, categoryId, city: DEFAULT_CITY.name, state: DEFAULT_CITY.uf, status: "ACTIVE", isTest: true },
    select: { id: true, slug: true },
  });
  storeId = s.id;
  slug = s.slug;
  await db.coupon.create({ data: { storeId, code: `TST${randomUUID().slice(0, 5).toUpperCase()}`, title: "10% de teste", discountType: "PERCENT", discountValue: 10, active: true } });
  clearPublicCache();
});

afterAll(async () => {
  await db.coupon.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  clearPublicCache();
  await db.$disconnect();
});

describe("loja de teste", () => {
  it("não aparece na lista de lojas, nos cupons nem na busca", async () => {
    expect((await getAllStoreCards()).some((c) => c.id === storeId)).toBe(false);
    expect((await getActiveCoupons(500)).some((c) => c.store.id === storeId)).toBe(false);
    await getSearchIndex(DEFAULT_CITY);
    expect((await search("xulambs")).stores.some((s) => s.id === storeId)).toBe(false);
  });

  it("abre pelo link direto", async () => {
    expect(await storeIsVisible(slug)).toBe(true);
  });

  it("fica fora do sitemap", async () => {
    const { default: sitemap } = await import("@/app/sitemap");
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls.some((u) => u.endsWith(`/loja/${slug}`))).toBe(false);
    expect(urls.some((u) => u.includes("/loja/"))).toBe(true);
  });

  it("fica fora da ativação, do funil e do lembrete semanal", async () => {
    const { activationRows } = await import("@/lib/queries/readiness");
    expect((await activationRows()).some((r) => r.id === storeId)).toBe(false);
    await db.storeEvent.createMany({ data: [{ storeId, type: "VIEW" }, { storeId, type: "CART_ADD" }] });
    const { getFunnel } = await import("@/lib/queries/funnel");
    expect((await getFunnel(30)).stores.some((r) => r.id === storeId)).toBe(false);
    const { sendWeeklyDigests } = await import("@/lib/queries/weekly-digest");
    await sendWeeklyDigests({ storeIds: [storeId] });
    expect(sent).toHaveLength(0);
  });
});
