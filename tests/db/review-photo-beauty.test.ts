/** Barbearia e salão: a foto do resultado mostra a pessoa, então a conferência não a barra só por isso */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { photoLooksFine } from "@/lib/review-photo/agent";
import { reviewPhotoCheck } from "@/lib/review-photo/server";
import sharp from "sharp";

vi.mock("@/lib/push", () => ({ notifyAdmins: async () => undefined }));

const TAG = `fotobeleza-${randomUUID().slice(0, 8)}`;
let owner: string;
const raw = new Uint8Array([1]);
const review = async (slug: string, categorySlug: string, extra: object = {}) => {
  const cat = await db.category.upsert({ where: { slug: categorySlug }, update: {}, create: { slug: categorySlug, name: `${categorySlug} ${TAG}` }, select: { id: true } });
  const s = await db.store.create({
    data: { slug: `${TAG}-${slug}`, ownerId: owner, categoryId: cat.id, name: slug, whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", ...extra },
    select: { id: true },
  });
  return db.review.create({ data: { userId: owner, storeId: s.id, rating: 5, comment: "", photoUrl: `/u/${slug}.webp`, photoStatus: "PENDING" }, select: { id: true, photoUrl: true } });
};

beforeAll(async () => {
  owner = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: owner } });
  await db.user.delete({ where: { id: owner } });
  await db.$disconnect();
});

it("só loja de beleza avisa a conferência que a foto pode mostrar o cliente", async () => {
  const seen: Record<string, boolean> = {};
  for (const [slug, cat, extra] of [["barba", "beleza", {}], ["lanche", "lanches", {}], ["clinica", "saude", {}], ["ramo", "servicos", { offersServices: true, serviceKind: "beauty" }]] as const) {
    const r = await review(slug, cat, extra);
    expect(await reviewPhotoCheck(r.id, r.photoUrl!, raw, async (_raw, beauty) => ((seen[slug] = beauty), true))).toBe("OK");
  }
  expect(seen).toEqual({ barba: true, lanche: false, clinica: false, ramo: true });
});

it("a regra extra vai para a IA só na loja de beleza, e menor de idade continua com a equipe", async () => {
  const photo = new Uint8Array(await sharp({ create: { width: 8, height: 8, channels: 3, background: "#888" } }).jpeg().toBuffer());
  const asked: string[] = [];
  const create = async (body: { system: string }) => (asked.push(body.system), { stop_reason: "tool_use", content: [{ type: "tool_use", name: "conferir_foto", input: { publish: true } }] });
  const client = { beta: { messages: { create } } } as unknown as Parameters<typeof photoLooksFine>[2];
  expect(await photoLooksFine(photo, true, client)).toBe(true);
  expect(await photoLooksFine(photo, false, client)).toBe(true);
  expect(asked[0]).toContain("selfie");
  expect(asked[0]).toContain("criança ou adolescente");
  expect(asked[1]).not.toContain("selfie");
});
