/** "Como foi?" na tela do pedido: o link das estrelas liga o pedido sem conta e abre a avaliação. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { hashOrderToken } from "@/lib/orders";

let current: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));

const { reviewTarget, canAskReview } = await import("@/lib/ratings");
const { default: RateOrderPage } = await import("@/app/(site)/pedido/[id]/avaliar/page");

const TAG = `avaliar-${randomUUID().slice(0, 8)}`;
const ids = { users: [] as string[], stores: [] as string[] };
let owner: string, ana: string, bia: string, store: string, slug: string;

const user = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true } });
  ids.users.push(u.id);
  return u.id;
};
let seq = 0;
// cada pedido tem o próprio código de acompanhamento (único no banco)
let TOKEN = "";
const order = async (data: { userId?: string | null; status?: "NEW" | "COMPLETED" | "CANCELLED"; storeId?: string }) => {
  TOKEN = `tok-${randomUUID()}`;
  return db.order.create({
    data: {
      storeId: data.storeId ?? store,
      channel: "APP",
      status: data.status ?? "COMPLETED",
      number: ++seq,
      userId: data.userId ?? null,
      tokenHash: hashOrderToken(TOKEN),
      items: [],
      itemCount: 0,
      subtotal: 0,
      total: 0,
      customerName: "Ana",
      customerPhone: "",
    },
    select: { id: true },
  });
};

/** abre a página e devolve para onde ela redirecionou (redirect() do Next lança um erro com o destino) */
const call = async (id: string, qs: string) => {
  try {
    await RateOrderPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) } as never);
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  throw new Error("a página não redirecionou");
};
const location = (to: string) => to;

beforeAll(async () => {
  owner = await user("Dona", "MERCHANT");
  ana = await user("Ana");
  bia = await user("Bia");
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  slug = TAG;
  store = (
    await db.store.create({
      data: { slug, ownerId: owner, categoryId: category.id, name: "Loja Avaliar", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    })
  ).id;
  ids.stores.push(store);
});

afterAll(async () => {
  await db.review.deleteMany({ where: { storeId: { in: ids.stores } } });
  await db.order.deleteMany({ where: { storeId: { in: ids.stores } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.$disconnect();
});

describe("reviewTarget", () => {
  it("pedido sem conta com o código certo passa a ser da conta e libera a avaliação", async () => {
    const o = await order({});
    expect(await reviewTarget(o.id, TOKEN, ana)).toEqual({ ok: true, slug });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBe(ana);
  });

  it("código errado não liga o pedido", async () => {
    const o = await order({});
    expect(await reviewTarget(o.id, "outro-codigo", ana)).toEqual({ ok: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBeNull();
  });

  it("pedido de outra conta nunca muda de dono, mesmo com o código", async () => {
    const o = await order({ userId: bia });
    expect(await reviewTarget(o.id, TOKEN, ana)).toEqual({ ok: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBe(bia);
  });

  it("pedido da própria conta: segue sem código", async () => {
    const o = await order({ userId: bia });
    expect(await reviewTarget(o.id, null, bia)).toEqual({ ok: true, slug });
  });

  it("pedido em andamento ou cancelado não abre a avaliação nem muda de dono", async () => {
    for (const status of ["NEW", "CANCELLED"] as const) {
      const o = await order({ status });
      expect(await reviewTarget(o.id, TOKEN, ana)).toEqual({ ok: false });
      expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBeNull();
    }
  });

  it("a dona da loja não avalia a própria loja", async () => {
    const o = await order({});
    expect(await reviewTarget(o.id, TOKEN, owner)).toEqual({ ok: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBeNull();
  });
});

describe("canAskReview", () => {
  it("pede quando a loja está ativa e a pessoa ainda não avaliou", async () => {
    expect(await canAskReview(store, null)).toBe(true);
    expect(await canAskReview(store, ana)).toBe(true);
    expect(await canAskReview(store, owner)).toBe(false);
    await db.review.create({ data: { storeId: store, userId: bia, rating: 5 } });
    expect(await canAskReview(store, bia)).toBe(false);
  });
});

describe("página /pedido/[id]/avaliar", () => {
  it("sem login: manda entrar e volta para o mesmo link", async () => {
    current = null;
    const o = await order({});
    const r = await call(o.id, `t=${TOKEN}&nota=4`);
    const next = new URL(location(r), "http://localhost").searchParams.get("next");
    expect(location(r)).toMatch(/^\/entrar\?next=/);
    expect(next).toBe(`/pedido/${o.id}/avaliar?t=${TOKEN}&nota=4`);
  });

  it("com login: liga o pedido e abre a avaliação com a nota marcada", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({});
    const r = await call(o.id, `t=${TOKEN}&nota=4`);
    expect(location(r)).toBe(`/loja/${slug}?nota=4#avaliacoes`);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { userId: true } })).userId).toBe(ana);
  });

  it("nota inválida abre a avaliação sem nota", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({});
    expect(location(await call(o.id, `t=${TOKEN}&nota=9`))).toBe(`/loja/${slug}#avaliacoes`);
  });

  it("sem permissão: volta para a tela do pedido com o mesmo código", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({ userId: bia });
    expect(location(await call(o.id, `t=${TOKEN}&nota=5`))).toBe(`/pedido/${o.id}?t=${encodeURIComponent(TOKEN)}`);
  });

  it("id absurdo: volta para a página inicial", async () => {
    current = { id: ana, role: "CUSTOMER" };
    expect(location(await call("x".repeat(80), "nota=5"))).toBe("/");
  });
});
