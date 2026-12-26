/** Admin → Destaques: cancelar devolve o dinheiro, loja fora do app não é aprovada e os números contam o que foi pago. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { offAppReason } from "@/components/admin/texts";

const paths: string[] = [];
vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: (path: string) => void paths.push(path) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }) }));

const { approvePromotion, endPromotion, rejectPromotion } = await import("@/app/admin/destaques/actions");
const { default: PromotionsPage } = await import("@/app/admin/destaques/page");
const { getOverview, getPromotionsBoard } = await import("@/lib/queries/admin");
const { settleTransaction } = await import("@/lib/payments");

const TAG = `anuncio-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
const IDLE = { ok: false, message: "" };
let ownerId: string;
let categoryId: string;
let storeId: string;
let adProductId: string;

const fd = (id: string) => {
  const f = new FormData();
  f.set("id", id);
  return f;
};
const newStore = async (over: { city?: string; state?: string } = {}) =>
  (await db.store.create({ data: { slug: `${TAG}-${randomUUID().slice(0, 6)}`, ownerId, categoryId, name: `Loja ${TAG}`, status: "ACTIVE", ...over }, select: { id: true } })).id;
/** destaque que começa em `start` dias, com um pagamento na situação `payment` */
async function ad(status: string, start: number, payment: string | null = "PAID", store = storeId) {
  const day = (n: number) => new Date(Date.now() + n * DAY);
  const { id } = await db.promotion.create({
    data: { storeId: store, adProductId, title: `Anúncio ${TAG}`, startsAt: day(start), endsAt: day(start + 7), days: 7, amount: 3500, status },
    select: { id: true },
  });
  const tx = payment && (await db.transaction.create({ data: { type: "AD", storeId: store, promotionId: id, amount: 3500, status: payment }, select: { id: true } }));
  return { id, tx: tx ? tx.id : "" };
}
const state = async (a: { id: string; tx: string }) => ({
  ad: (await db.promotion.findUniqueOrThrow({ where: { id: a.id } })).status,
  payment: a.tx && (await db.transaction.findUniqueOrThrow({ where: { id: a.tx } })).status,
});
const place = async () => (await getOverview("mes")).health.slots.find((s) => s.id === adProductId)!;

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  categoryId = (await db.category.create({ data: { slug: TAG, name: `Categoria ${TAG}`, sortOrder: 900 }, select: { id: true } })).id;
  storeId = await newStore();
  adProductId = (await db.adProduct.create({ data: { type: `TESTE_${TAG}`, name: `Espaço ${TAG}`, pricePerDay: 500, maxActive: 2 }, select: { id: true } })).id;
});
beforeEach(async () => {
  paths.length = 0;
  await db.transaction.deleteMany({ where: { store: { ownerId } } });
  await db.promotion.deleteMany({ where: { adProductId } });
  await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE", deletedAt: null } });
  await db.category.update({ where: { id: categoryId }, data: { active: true } });
});
afterAll(async () => {
  await db.transaction.deleteMany({ where: { store: { ownerId } } });
  await db.promotion.deleteMany({ where: { adProductId } });
  await db.adProduct.delete({ where: { id: adProductId } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.category.delete({ where: { id: categoryId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("tirar um destaque", () => {
  it("agendado e pago: cancela, estorna e lembra de devolver o Pix", async () => {
    const a = await ad("ACTIVE", 3);
    const r = await endPromotion(IDLE, fd(a.id));
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/estornado.*Devolva o Pix/) });
    expect(await state(a)).toEqual({ ad: "CANCELLED", payment: "REFUNDED" });
    // a receita mudou: o Financeiro e o Caixa não podem mostrar o número antigo
    expect(paths).toContain("/admin/financeiro");
  });

  it("agendado sem pagamento: só cancela, sem falar em Pix", async () => {
    const a = await ad("ACTIVE", 3, null);
    const r = await endPromotion(IDLE, fd(a.id));
    expect(r?.ok).toBe(true);
    expect(r?.message).not.toMatch(/Pix|estorn/);
    expect((await state(a)).ad).toBe("CANCELLED");
  });

  it("no ar: encerra agora e o pagamento fica, porque a loja já usou parte dos dias", async () => {
    const a = await ad("ACTIVE", -2);
    expect((await endPromotion(IDLE, fd(a.id)))?.ok).toBe(true);
    expect(await state(a)).toEqual({ ad: "EXPIRED", payment: "PAID" });
    expect((await db.promotion.findUniqueOrThrow({ where: { id: a.id } })).endsAt.getTime()).toBeLessThanOrEqual(Date.now());
  });
});

describe("recusar na fila", () => {
  it("estorna, guarda o motivo e lembra de devolver o Pix", async () => {
    const a = await ad("PENDING_REVIEW", 3);
    const form = fd(a.id);
    form.set("reason", "Imagem com baixa qualidade");
    expect(await rejectPromotion(IDLE, form)).toMatchObject({ ok: true, message: expect.stringMatching(/estornado.*Devolva o Pix/) });
    expect(await state(a)).toEqual({ ad: "REJECTED", payment: "REFUNDED" });
    expect((await db.promotion.findUniqueOrThrow({ where: { id: a.id } })).rejectReason).toBe("Imagem com baixa qualidade");
  });
});

describe("loja fora do app", () => {
  it("não aprova: o cliente não veria o anúncio. De volta ao app, aprova", async () => {
    const a = await ad("PENDING_REVIEW", 3);
    await db.store.update({ where: { id: storeId }, data: { status: "SUSPENDED" } });
    expect(await approvePromotion(IDLE, fd(a.id))).toMatchObject({ ok: false, message: expect.stringMatching(/loja suspensa.*Recuse o destaque/) });
    await db.store.update({ where: { id: storeId }, data: { status: "ACTIVE" } });
    await db.category.update({ where: { id: categoryId }, data: { active: false } });
    expect(await approvePromotion(IDLE, fd(a.id))).toMatchObject({ ok: false, message: expect.stringMatching(/categoria oculta/) });
    expect((await state(a)).ad).toBe("PENDING_REVIEW");
    await db.category.update({ where: { id: categoryId }, data: { active: true } });
    expect((await approvePromotion(IDLE, fd(a.id)))?.ok).toBe(true);
  });

  it("a fila, o que está no ar e o agendado dizem que a loja saiu", async () => {
    await ad("PENDING_REVIEW", 3);
    await ad("ACTIVE", -1);
    await ad("ACTIVE", 5);
    const label = async () => {
      const b = await getPromotionsBoard();
      return [b.pending, b.live, b.scheduled].map((list) => offAppReason(list.find((p) => p.adProductId === adProductId)!.store));
    };
    expect(await label()).toEqual([null, null, null]);
    await db.store.update({ where: { id: storeId }, data: { status: "DELETED", deletedAt: new Date() } });
    expect(await label()).toEqual(["loja excluída", "loja excluída", "loja excluída"]);
    const text = renderToStaticMarkup(await PromotionsPage()).replace(/<!-- -->|<[^>]+>/g, " ");
    // fila, no ar (cartão do celular e linha da tabela) e agendado
    expect(text.split(`Loja ${TAG}`).filter((part) => /^[^]{0,300}Loja excluída/.test(part))).toHaveLength(4);
  });
});

describe("números de cada espaço", () => {
  it("vendidos: só o que foi pago", async () => {
    await ad("ACTIVE", -1);
    await ad("CANCELLED", 3, "CANCELLED");
    await ad("CANCELLED", 3, "REFUNDED");
    await ad("PENDING_PAYMENT", 3, "PENDING");
    const space = (await getPromotionsBoard()).adProducts.find((p) => p.id === adProductId)!;
    expect([space._count.promotions, space.revenue]).toEqual([1, 3500]);
  });

  it("Caixa: as vagas são de cada cidade, então vale a mais cheia, não a soma", async () => {
    const other = await newStore({ city: "Piacatu" });
    await ad("ACTIVE", -1);
    await ad("ACTIVE", -1);
    await ad("ACTIVE", -1, "PAID", other);
    expect(await place()).toMatchObject({ used: 2, max: 2, place: "Rinópolis" });
  });
});

describe("confirmar o Pix sem vaga livre", () => {
  it("o aviso só oferece o que dá para fazer: esperar uma vaga ou recusar", async () => {
    await ad("ACTIVE", 3);
    await ad("ACTIVE", 3);
    const a = await ad("PENDING_PAYMENT", 3, "PENDING");
    const note = (await settleTransaction(a.tx)).notes.join(" ");
    expect(note).toMatch(/Sem vaga livre em Rinópolis.*recuse o destaque/);
    expect(note).not.toMatch(/reagende/);
  });
});
