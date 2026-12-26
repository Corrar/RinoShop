/** Painel › Cupons: loja sem nada para a sacola não tem cupom "No ar", e a tela diz por quê. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/painel/cupons", useRouter: () => ({ replace() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
const { default: CuponsPage } = await import("@/app/painel/cupons/page");

const TAG = `cupons-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" } })).id;
  await db.product.create({ data: { storeId, name: "Lanche", price: 1000, available: false } });
  await db.coupon.create({ data: { storeId, code: "VOLTA10", title: "10% off", discountType: "PERCENT", discountValue: 10, startsAt: new Date(Date.now() - 60_000) } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});
const page = async (filtro?: string) => renderToStaticMarkup(await CuponsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(filtro ? { filtro } : {}) }));
/** o número do topo, o do filtro (null = filtro escondido) e quantos selos "No ar" aparecem */
const onAir = (html: string) => ({
  top: Number(html.match(/>No ar<\/p><p[^>]*>(\d+)</)?.[1]),
  filter: Number(html.match(/filtro=ativos"[^>]*>No ar<span[^>]*>(\d+)</)?.[1] ?? 0),
  pills: (html.match(/<\/i>No ar</g) ?? []).length,
});

it("tudo esgotado: avisa; com um produto à venda, o aviso some", async () => {
  expect(await page()).toContain("Seus cupons não aparecem no app agora");
  await db.product.updateMany({ where: { storeId }, data: { available: true } });
  expect(await page()).not.toContain("Seus cupons não aparecem no app agora");
});

it("No ar: o número, o filtro e o selo contam só o cupom que alguém vê", async () => {
  // loja sem entrega: o cupom de entrega grátis não aparece no app
  await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: false } });
  me = { store: { ...me.store, deliveryAvailable: false } };
  await db.coupon.create({ data: { storeId, code: "LOJFRETE", title: "Entrega grátis", discountType: "FREE_DELIVERY", discountValue: 0, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 3 * 86_400_000) } });
  await db.product.updateMany({ where: { storeId }, data: { available: true } });
  const html = await page();
  expect(onAir(html)).toEqual({ top: 1, filter: 1, pills: 1 });
  expect(html).toContain("Fora do app");
  // o que acaba primeiro também é entre os que alguém vê
  expect(html).toMatch(/Acaba primeiro<\/p><p[^>]*>—</);
  const list = await page("ativos");
  expect(list).toContain("VOLTA10");
  expect(list).not.toContain("Editar cupom LOJFRETE");
  expect(await page("fora")).toContain("Editar cupom LOJFRETE");
  // tudo esgotado: ninguém vê nenhum dos dois
  await db.product.updateMany({ where: { storeId }, data: { available: false } });
  expect(onAir(await page())).toEqual({ top: 0, filter: 0, pills: 0 });
});
