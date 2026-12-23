/** "Como foi?" na tela do pedido: o link das estrelas liga o pedido sem conta e abre a avaliação. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { hashOrderToken } from "@/lib/orders";

let current: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => current }));

const { reviewTarget, reviewCheck, canAskReview } = await import("@/lib/ratings");
const { getTrackedOrder } = await import("@/lib/orders");
const { default: RateOrderPage } = await import("@/app/(site)/pedido/[id]/avaliar/page");
const { claimAndReview } = await import("@/app/(site)/pedido/[id]/avaliar/actions");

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

/** destino de um redirect() do Next (ele lança um erro com o destino); null = não redirecionou */
const redirectOf = async (run: () => Promise<unknown>) => {
  try {
    await run();
  } catch (e) {
    const digest = (e as { digest?: string }).digest ?? "";
    if (digest.startsWith("NEXT_REDIRECT")) return digest.split(";")[2];
    throw e;
  }
  return null;
};
/** abre a página e devolve para onde ela redirecionou */
const call = async (id: string, qs: string) => {
  const to = await redirectOf(() =>
    RateOrderPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) } as never),
  );
  if (to === null) throw new Error("a página não redirecionou");
  return to;
};
/** abre a página esperando a tela de confirmação (sem redirecionar) */
const render = async (id: string, qs: string) =>
  redirectOf(() => RateOrderPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(Object.fromEntries(new URLSearchParams(qs))) } as never));
/** botão "Ligar e avaliar" da confirmação */
const confirm = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return redirectOf(() => claimAndReview(fd));
};
const ownerOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { userId: true } })).userId;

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
  it("pede quando a loja está ativa e o pedido ainda não foi avaliado", async () => {
    const o = await order({ userId: bia });
    expect(await canAskReview(store, o.id, null)).toBe(true);
    expect(await canAskReview(store, o.id, bia)).toBe(true);
    expect(await canAskReview(store, o.id, owner)).toBe(false);
    await db.review.create({ data: { storeId: store, userId: bia, rating: 5, orderId: o.id } });
    expect(await canAskReview(store, o.id, bia)).toBe(false);
    // o próximo pedido pede de novo
    expect(await canAskReview(store, (await order({ userId: bia })).id, bia)).toBe(true);
  });
});

describe("página /pedido/[id]/avaliar", () => {
  it("sem login: manda entrar e volta para o mesmo link", async () => {
    current = null;
    const o = await order({});
    const r = await call(o.id, `t=${TOKEN}&nota=4`);
    const next = new URL((r), "http://localhost").searchParams.get("next");
    expect((r)).toMatch(/^\/entrar\?next=/);
    expect(next).toBe(`/pedido/${o.id}/avaliar?t=${TOKEN}&nota=4`);
  });

  it("com login e pedido sem conta: pede confirmação antes de ligar o pedido", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({});
    expect(await render(o.id, `t=${TOKEN}&nota=4`)).toBeNull();
    // abrir o link (que pode ter vindo de outra pessoa) não liga nada
    expect(await ownerOf(o.id)).toBeNull();
  });

  it("pedido já da conta: abre a avaliação direto com a nota marcada", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({ userId: ana });
    expect(await call(o.id, `nota=4`)).toBe(`/loja/${slug}?avaliar=${o.id}&nota=4#avaliacoes`);
  });

  it("nota inválida abre a avaliação sem nota", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({ userId: ana });
    expect(await call(o.id, `nota=9`)).toBe(`/loja/${slug}?avaliar=${o.id}#avaliacoes`);
  });

  it("sem permissão: volta para a tela do pedido com o mesmo código e o aviso", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({ userId: bia });
    expect(await call(o.id, `t=${TOKEN}&nota=5`)).toBe(`/pedido/${o.id}?t=${encodeURIComponent(TOKEN)}&avaliar=indisponivel`);
  });

  it("id absurdo: volta para a página inicial", async () => {
    current = { id: ana, role: "CUSTOMER" };
    expect((await call("x".repeat(80), "nota=5"))).toBe("/");
  });
});

describe("confirmação (claimAndReview)", () => {
  it("confirmado: liga o pedido e abre a avaliação com a nota marcada", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({});
    expect(await confirm({ id: o.id, t: TOKEN, nota: "4" })).toBe(`/loja/${slug}?avaliar=${o.id}&nota=4#avaliacoes`);
    expect(await ownerOf(o.id)).toBe(ana);
  });

  it("sem login: manda entrar", async () => {
    current = null;
    const o = await order({});
    expect(await confirm({ id: o.id, t: TOKEN, nota: "4" })).toMatch(/^\/entrar\?next=/);
    expect(await ownerOf(o.id)).toBeNull();
  });

  it("código errado ou pedido de outra conta: volta com o aviso e não muda nada", async () => {
    current = { id: ana, role: "CUSTOMER" };
    const o = await order({ userId: bia });
    expect(await confirm({ id: o.id, t: TOKEN, nota: "4" })).toBe(`/pedido/${o.id}?t=${encodeURIComponent(TOKEN)}&avaliar=indisponivel`);
    const g = await order({});
    expect(await confirm({ id: g.id, t: "errado", nota: "4" })).toBe(`/pedido/${g.id}?t=errado&avaliar=indisponivel`);
    expect(await ownerOf(o.id)).toBe(bia);
    expect(await ownerOf(g.id)).toBeNull();
  });

  it("duas contas confirmando juntas: só a primeira fica com o pedido", async () => {
    const o = await order({});
    const [a, b] = await Promise.all([reviewTarget(o.id, TOKEN, ana), reviewTarget(o.id, TOKEN, bia)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect([ana, bia]).toContain(await ownerOf(o.id));
  });
});

describe("reviewCheck (sem mudar nada)", () => {
  it("diz se o pedido é da conta, pode ser ligado ou não serve", async () => {
    const mine = await order({ userId: ana });
    expect(await reviewCheck(mine.id, null, ana)).toMatchObject({ kind: "owned", slug });
    const guest = await order({});
    expect(await reviewCheck(guest.id, TOKEN, ana)).toMatchObject({ kind: "claimable", slug, storeName: "Loja Avaliar" });
    expect(await ownerOf(guest.id)).toBeNull();
    expect(await reviewCheck(guest.id, "errado", ana)).toEqual({ kind: "no" });
    const other = await order({ userId: bia });
    expect(await reviewCheck(other.id, TOKEN, ana)).toEqual({ kind: "no" });
  });

  it("pedido anonimizado pela exclusão de conta (sem código) não pode ser ligado", async () => {
    const o = await order({});
    await db.order.update({ where: { id: o.id }, data: { tokenHash: null } });
    expect(await reviewCheck(o.id, TOKEN, ana)).toEqual({ kind: "no" });
    expect(await reviewTarget(o.id, TOKEN, ana)).toEqual({ ok: false });
  });

  it("loja fora do ar ou pedido pelo WhatsApp não servem", async () => {
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const off = await db.store.create({
      data: { slug: `${TAG}-off`, ownerId: owner, categoryId: category.id, name: "Loja Off", whatsapp: "18990000001", city: "Rinópolis", state: "SP", address: "Rua B, 2", neighborhood: "Centro", status: "SUSPENDED" },
      select: { id: true },
    });
    ids.stores.push(off.id);
    const o = await order({ storeId: off.id });
    expect(await reviewCheck(o.id, TOKEN, ana)).toEqual({ kind: "no" });
    const counter = await order({});
    await db.order.update({ where: { id: counter.id }, data: { channel: "WHATSAPP" } });
    expect(await reviewCheck(counter.id, TOKEN, ana)).toEqual({ kind: "no" });
  });
});

describe("tela do pedido: só pede avaliação a quem pode avaliar por ele", () => {
  it("claimable: pedido sem conta ou da própria conta; pedido de outra conta não", async () => {
    const guest = await order({});
    const guestToken = TOKEN;
    expect((await getTrackedOrder(guest.id, guestToken, null))?.claimable).toBe(true);
    expect((await getTrackedOrder(guest.id, guestToken, ana))?.claimable).toBe(true);
    const bias = await order({ userId: bia });
    expect((await getTrackedOrder(bias.id, TOKEN, bia))?.claimable).toBe(true);
    expect((await getTrackedOrder(bias.id, TOKEN, ana))?.claimable).toBe(false);
    expect((await getTrackedOrder(bias.id, TOKEN, null))?.claimable).toBe(false);
  });
});
