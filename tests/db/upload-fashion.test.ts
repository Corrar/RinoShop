/** Limite de fotos por hora: roupa ativa como a garagem (240), as outras 60, em análise 8. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
vi.mock("@/lib/storage", () => ({ saveUpload: async () => "/foto.webp", UploadError: class extends Error {} }));
const limits = new Map<string, number>();
vi.mock("@/lib/rate-limit", () => ({ rateLimit: async (key: string, limit: number) => (limits.set(key, limit), { ok: true, remaining: 1, retryAfterSec: 1 }), waitText: () => "" }));
const { POST } = await import("@/app/api/upload/route");

const TAG = `roupacore-up-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
async function shop(slug: string, data: { status?: "ACTIVE" | "PENDING"; offersServices?: boolean; deletedAt?: Date } = {}) {
  const cat = await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } });
  const u = await db.user.create({ data: { email: `${TAG}-${users.length}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
  users.push(u.id);
  const s = await db.store.create({ data: { slug: `${TAG}-${users.length}`, ownerId: u.id, categoryId: cat.id, name: "Boutique da Praça", status: "ACTIVE", ...data }, select: { id: true } });
  me = u;
  const form = new FormData();
  form.set("file", new File(["x"], "a.webp", { type: "image/webp" }));
  const res = await POST(new Request("http://x/api/upload", { method: "POST", body: form }));
  return { status: res.status, hour: limits.get(`upload:${u.id}`), pending: limits.get(`upload:pending:${s.id}`) };
}
beforeAll(() => limits.clear());
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
});

it("roupa e calçado ativos: 240 por hora", async () => {
  expect(await shop("moda")).toEqual({ status: 200, hour: 240, pending: undefined });
  expect(await shop("calcados")).toMatchObject({ hour: 240 });
});
it("outra categoria e roupa que só presta serviço: 60", async () => {
  expect(await shop("lanches")).toMatchObject({ hour: 60 });
  expect(await shop("moda", { offersServices: true })).toMatchObject({ hour: 60 });
});
it("roupa em análise continua com 8 fotos antes da aprovação", async () => {
  expect(await shop("moda", { status: "PENDING" })).toEqual({ status: 200, hour: 60, pending: 8 });
});
