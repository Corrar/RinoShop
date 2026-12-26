/** Página da loja no admin: o que ela oferece depende da situação da loja (link do app, assinatura). */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<object>()), requireAdmin: async () => ({ id: "admin", role: "ADMIN" }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }) }));

const { default: StorePage } = await import("@/app/admin/lojas/[id]/page");

const TAG = `admpage-${randomUUID().slice(0, 8)}`;
let ownerId: string;
let open: string;
let hidden: string;

type Status = "ACTIVE" | "SUSPENDED" | "REJECTED" | "DELETED";
const page = async (status: Status, categoryId = open, setup?: (storeId: string) => Promise<unknown>) => {
  const { id } = await db.store.create({
    data: { slug: `${TAG}-${randomUUID().slice(0, 6)}`, name: "Loja da Página", ownerId, categoryId, status, deletedAt: status === "DELETED" ? new Date() : null },
    select: { id: true },
  });
  await setup?.(id);
  const html = renderToStaticMarkup(await StorePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
  return html.replace(/<!-- -->|<[^>]+>/g, " ").replace(/\s+/g, " ");
};

beforeAll(async () => {
  const category = (name: string, active: boolean) => db.category.create({ data: { slug: `${TAG}-${name}`, name: `${name} ${TAG}`, active, sortOrder: 900 }, select: { id: true } });
  open = (await category("aberta", true)).id;
  hidden = (await category("fora-do-ar", false)).id;
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona da Loja", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
});

afterAll(async () => {
  await db.transaction.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.category.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("página da loja no admin", () => {
  it("loja no ar: abre no app e dá para ajustar a assinatura", async () => {
    const text = await page("ACTIVE");
    expect(text).toContain("Ver no app");
    expect(text).toContain("Salvar assinatura");
    expect(text).not.toContain("Fora do app");
  });

  it("suspensa ou recusada: sem o link do app, que daria erro 404", async () => {
    for (const status of ["SUSPENDED", "REJECTED"] as const) expect(await page(status), status).not.toContain("Ver no app");
  });

  it("ativa numa categoria oculta: diz por que está fora do app", async () => {
    const text = await page("ACTIVE", hidden);
    expect(text).toContain("Fora do app: categoria oculta");
    expect(text).not.toContain("Ver no app");
  });

  it("excluída: não oferece salvar a assinatura, que sempre falharia; o plano atual continua à vista", async () => {
    const text = await page("DELETED");
    expect(text).toContain("Excluída");
    expect(text).toContain("Plano atual");
    for (const action of ["Salvar assinatura", "Ver no app", "Trocar cidade", "Excluir loja", "Verificar"]) expect(text, action).not.toContain(action);
  });

  it("destaque pago que ainda não começou: avisa antes de excluir que o Pix precisa ser devolvido", async () => {
    const adProductId = (await db.adProduct.findFirstOrThrow({ select: { id: true } })).id;
    const paidAd = (start: number) => async (storeId: string) => {
      const day = (n: number) => new Date(Date.now() + n * 86_400_000);
      const promo = await db.promotion.create({ data: { storeId, adProductId, title: "T", startsAt: day(start), endsAt: day(start + 7), days: 7, amount: 3500, status: "ACTIVE" }, select: { id: true } });
      await db.transaction.create({ data: { type: "AD", storeId, promotionId: promo.id, amount: 3500, status: "PAID", paidAt: new Date() } });
    };
    expect(await page("ACTIVE", open, paidAd(3))).toMatch(/pagou R\$\s35,00 por destaque que ainda não começou.*devolve o Pix/);
    // no ar: encerrar não estorna, como no "Encerrar" dos destaques
    expect(await page("ACTIVE", open, paidAd(-2))).not.toContain("devolve o Pix");
    expect(await page("ACTIVE")).not.toContain("devolve o Pix");
  });
});
