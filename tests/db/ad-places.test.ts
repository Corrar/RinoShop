/** Vagas dos destaques: contadas onde os anúncios aparecem (na cidade e, no topo da categoria, só na categoria), na compra, no pagamento e na aprovação. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { clearPublicCache } from "@/lib/public-cache";

let me: { store: Record<string, unknown> } = { store: {} };
vi.stubEnv("PAYMENT_PROVIDER", "mock");
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me, requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("@/lib/app-mode-server", () => ({ blockPurchaseInApp: async () => null }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));

const { checkAvailability, createPromotionCheckout, findNextFreeStart } = await import("@/app/painel/destaques/actions");
const { approvePromotion, updateAdProduct } = await import("@/app/admin/destaques/actions");
const { settleTransaction } = await import("@/lib/payments");
const { dayStart, localDayKey } = await import("@/lib/dates");
const { getSearchIndex, search } = await import("@/lib/search");

const TAG = `vagas-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
/** longe dos anúncios de exemplo do banco e dentro dos 90 dias de agenda */
const FAR = localDayKey(new Date(Date.now() + 70 * DAY));
const later = (n: number) => localDayKey(new Date(dayStart(FAR).getTime() + n * DAY));
let ownerId = "";
const ad: Record<string, { id: string; maxActive: number }> = {};
const store: Record<"rival" | "loja" | "outraCategoria" | "outraCidade" | "teste", string> = {} as never;

const as = async (who: keyof typeof store) => {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: store[who] } })) as unknown as Record<string, unknown> };
};
const promo = (who: keyof typeof store, type: string, status: string, startsAt = dayStart(FAR), days = 3) =>
  db.promotion.create({
    data: { storeId: store[who], adProductId: ad[type].id, title: "Anúncio", startsAt, endsAt: new Date(startsAt.getTime() + days * DAY), days, amount: 1000, status },
    select: { id: true },
  });
/** ocupa todas as vagas do lugar nos dias escolhidos */
const fill = async (who: keyof typeof store, type: string) => {
  for (let i = 0; i < ad[type].maxActive; i++) await promo(who, type, "ACTIVE");
};
const period = (type: string) => ({ adProductId: ad[type].id, startDay: FAR, days: 3 });
const free = async (who: keyof typeof store, type: string) => {
  await as(who);
  const r = await checkAvailability(period(type));
  return r.remaining;
};
/** compra pelo assistente; devolve a cobrança */
async function buy(who: keyof typeof store, type: string) {
  await as(who);
  const fd = new FormData();
  for (const [k, v] of Object.entries({ ...period(type), title: "Anúncio pago", subtitle: "", bgColor: "#2F80ED", imageUrl: "", ctaLabel: "Ver loja", couponId: "" })) fd.set(k, String(v));
  const r = await createPromotionCheckout(null, fd).catch((e: Error) => {
    if (e.message === "NEXT_REDIRECT") return null;
    throw e;
  });
  return { refused: r?.message ?? null, charge: await db.transaction.findFirst({ where: { storeId: store[who] }, orderBy: { createdAt: "desc" } }) };
}

beforeAll(async () => {
  for (const a of await db.adProduct.findMany()) ad[a.type] = a;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const [x, y] = await db.category.findMany({ where: { active: true }, take: 2, select: { id: true } });
  const make = async (slug: string, categoryId: string, city: string, isTest = false) =>
    (await db.store.create({ data: { slug: `${TAG}-${slug}`, ownerId, categoryId, name: `Zumbira ${slug}`, city, state: "SP", status: "ACTIVE", isTest }, select: { id: true } })).id;
  store.rival = await make("rival", x.id, "Rinópolis");
  store.loja = await make("loja", x.id, "rinópolis");
  store.outraCategoria = await make("outra-categoria", y.id, "Rinópolis");
  store.outraCidade = await make("outra-cidade", x.id, "Piacatu");
  store.teste = await make("teste", x.id, "Rinópolis", true);
});
beforeEach(async () => {
  await db.transaction.deleteMany({ where: { store: { ownerId } } });
  await db.promotion.deleteMany({ where: { store: { ownerId } } });
});
afterAll(async () => {
  await db.transaction.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  clearPublicCache();
  await db.$disconnect();
});

describe("vagas por cidade e, no topo da categoria, por categoria", () => {
  it("topo da categoria lotado: só trava quem é da mesma cidade e categoria", async () => {
    await fill("rival", "CATEGORY_TOP");
    const all = ad.CATEGORY_TOP.maxActive;
    expect(await free("loja", "CATEGORY_TOP")).toBe(0);
    expect(await free("outraCategoria", "CATEGORY_TOP")).toBe(all);
    expect(await free("outraCidade", "CATEGORY_TOP")).toBe(all);
  });

  it("banner do Início lotado: trava a cidade toda, e só ela", async () => {
    await fill("rival", "HOME_HERO");
    expect(await free("outraCategoria", "HOME_HERO")).toBe(0);
    expect(await free("outraCidade", "HOME_HERO")).toBe(ad.HOME_HERO.maxActive);
  });

  it("a próxima data livre segue a mesma conta", async () => {
    await fill("rival", "CATEGORY_TOP");
    await as("loja");
    expect(await findNextFreeStart(period("CATEGORY_TOP"))).toBe(later(3));
    await as("outraCidade");
    expect(await findNextFreeStart(period("CATEGORY_TOP"))).toBe(FAR);
  });

  it("anúncio de loja de teste não aparece para ninguém: não segura vaga", async () => {
    await fill("teste", "HOME_HERO");
    expect(await free("loja", "HOME_HERO")).toBe(ad.HOME_HERO.maxActive);
  });

  it("compra, pagamento e aprovação concordam com o que o assistente mostrou", async () => {
    await fill("rival", "CATEGORY_TOP");
    expect((await buy("loja", "CATEGORY_TOP")).refused).toMatch(/vagas/);
    for (const who of ["outraCategoria", "outraCidade"] as const) {
      const { refused, charge } = await buy(who, "CATEGORY_TOP");
      expect(refused).toBeNull();
      expect((await settleTransaction(charge!.id)).notes).toEqual([]);
      const fd = new FormData();
      fd.set("id", charge!.promotionId!);
      expect(await approvePromotion({ ok: false, message: "" }, fd)).toMatchObject({ ok: true });
    }
  });

  it("a vaga acabou entre a compra e o pagamento: quem confirma o PIX é avisado, e a aprovação recusa", async () => {
    const { charge } = await buy("loja", "CATEGORY_TOP");
    await fill("rival", "CATEGORY_TOP");
    expect((await settleTransaction(charge!.id)).notes.join(" ")).toMatch(/Sem vaga/);
    const fd = new FormData();
    fd.set("id", charge!.promotionId!);
    expect(await approvePromotion({ ok: false, message: "" }, fd)).toMatchObject({ ok: false, message: expect.stringMatching(/Sem vaga.*rinópolis/) });
  });
});

describe("admin define as vagas", () => {
  it("não aceita mais vagas do que a página da categoria mostra", async () => {
    const before = await db.adProduct.findUniqueOrThrow({ where: { type: "CATEGORY_TOP" } });
    const save = (maxActive: number) => {
      const fd = new FormData();
      for (const [k, v] of Object.entries({ id: before.id, name: before.name, description: before.description, pricePerDay: "5,00", maxActive, active: "on" })) fd.set(k, String(v));
      return updateAdProduct({ ok: false, message: "" }, fd);
    };
    try {
      expect(await save(3)).toMatchObject({ ok: false, message: expect.stringMatching(/2/) });
      expect((await db.adProduct.findUniqueOrThrow({ where: { id: before.id } })).maxActive).toBe(before.maxActive);
      expect(await save(1)).toMatchObject({ ok: true });
    } finally {
      await db.adProduct.update({ where: { id: before.id }, data: before });
    }
  });
});

describe("topo da busca", () => {
  it("todo anúncio vendido aparece no topo, com o selo", async () => {
    const start = new Date(Date.now() - 3_600_000);
    // três é o que o app vende hoje: a loja que paga a terceira vaga também tem de aparecer
    for (const who of ["loja", "rival", "outraCategoria"] as const) await promo(who, "SEARCH_TOP", "ACTIVE", start);
    clearPublicCache();
    await getSearchIndex(); // a primeira chamada pode servir o índice antigo enquanto refaz
    await getSearchIndex();
    const r = await search("zumbira");
    expect(r.stores.map((s) => s.name)).toHaveLength(3);
    expect(r.stores.filter((s) => s.sponsored && s.promotionId)).toHaveLength(3);
  });
});
