/** Texto com linhas no tamanho máximo: o navegador manda cada Enter como dois caracteres, e a pessoa não vê isso. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";

let customer = "";
let owner = "";
vi.mock("next/cache", () => ({ revalidatePath: () => undefined, revalidateTag: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void fn() }));
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), clientIp: async () => TAG }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Error(`foi para ${to}`);
  },
}));
vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => ({ id: customer, role: "CUSTOMER" }),
  requireMerchant: async () => ({ user: { id: owner }, store: await db.store.findFirstOrThrow({ where: { ownerId: owner }, include: { category: true } }) }),
}));

const { saveCoupon } = await import("@/app/painel/cupons/actions");
const { replyReview } = await import("@/app/painel/avaliacoes/actions");
const { submitReview } = await import("@/app/(site)/loja/[slug]/actions");
const { reportSchema } = await import("@/lib/reports");

const TAG = `linhas-${randomUUID().slice(0, 8)}`;
let storeId = "";

/** o que a pessoa digitou (com \n) e o que o navegador manda (com \r\n) */
const text = (max: number) => {
  const typed = `${"a".repeat(9)}\n`.repeat(max / 10 - 1) + "b".repeat(10);
  return { typed, sent: typed.replace(/\n/g, "\r\n") };
};
const form = (fields: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
};

beforeAll(async () => {
  const user = async (role: "CUSTOMER" | "MERCHANT") => (await db.user.create({ data: { email: `${TAG}-${role}@teste.local`, name: "Ana", passwordHash: "x", role }, select: { id: true } })).id;
  customer = await user("CUSTOMER");
  owner = await user("MERCHANT");
  const category = await db.category.upsert({ where: { slug: "beleza" }, update: {}, create: { slug: "beleza", name: `Beleza ${TAG}` }, select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner, categoryId: category.id, name: "Barbearia", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE" },
      select: { id: true },
    })
  ).id;
});
afterAll(async () => {
  const { rateLimitStoreKey } = await import("@/lib/rate-limit");
  await db.rateLimit.deleteMany({ where: { key: { in: [`review:${customer}`, `review-open:${storeId}:${TAG}`].map(rateLimitStoreKey) } } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("texto com linhas no limite", () => {
  it("avaliação do cliente e resposta da loja (600)", async () => {
    const { typed, sent } = text(600);
    expect(await submitReview(null, form({ storeId, open: "1", rating: "5", comment: sent }))).toMatchObject({ ok: true });
    const review = await db.review.findFirstOrThrow({ where: { storeId }, select: { id: true, comment: true } });
    expect(review.comment).toBe(typed);
    expect(await replyReview(review.id, null, form({ reply: sent }))).toMatchObject({ ok: true });
    expect((await db.review.findUniqueOrThrow({ where: { id: review.id }, select: { reply: true } })).reply).toBe(typed);
    // uma letra a mais continua recusada
    expect(await replyReview(review.id, null, form({ reply: `${sent}c` }))).toMatchObject({ ok: false });
  });

  it("descrição do cupom (300)", async () => {
    const { typed, sent } = text(300);
    const fields = { code: "LINHAS10", title: "Dez por cento", description: sent, discountType: "PERCENT", discountValue: "10", minOrder: "", startsAt: localDayKey(new Date()), endsAt: "", maxUses: "", active: "on" };
    await expect(saveCoupon(null, form(fields))).rejects.toThrow("foi para /painel/cupons");
    expect((await db.coupon.findFirstOrThrow({ where: { storeId }, select: { description: true } })).description).toBe(typed);
    expect(await saveCoupon(null, form({ ...fields, code: "OUTRO", description: `${sent}c` }))).toMatchObject({ ok: false, errors: { description: ["Use no máximo 300 caracteres."] } });
  });

  it("detalhes da denúncia (500), que podem faltar", () => {
    const { typed, sent } = text(500);
    const base = { target: "STORE", id: "x", reason: "OTHER" };
    expect(reportSchema.parse({ ...base, details: sent }).details).toBe(typed);
    expect(reportSchema.safeParse({ ...base, details: `${sent}c` }).success).toBe(false);
    expect(reportSchema.safeParse({ ...base, details: " \r\n " }).success).toBe(false);
    expect(reportSchema.parse({ ...base, reason: "SPAM", details: undefined }).details).toBe("");
  });
});
