/** Admin → Categorias: quantas lojas usam cada uma, e o aviso antes de tirar loja do app. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { deleteCategory, setCategoryActive } = await import("@/app/admin/categorias/actions");
const { listCategories, listStores } = await import("@/lib/queries/admin");

const TAG = `admcat-${randomUUID().slice(0, 8)}`;
let ownerId: string;

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const category = async (name: string, active = true) =>
  (await db.category.create({ data: { slug: `${TAG}-${name}`, name: `${name} ${TAG}`, active, sortOrder: 900 }, select: { id: true } })).id;
const store = async (categoryId: string, extra: { extraCategoryId?: string; isTest?: boolean; removed?: boolean } = {}) =>
  (
    await db.store.create({
      data: {
        slug: `${TAG}-${randomUUID().slice(0, 6)}`,
        ownerId,
        categoryId,
        extraCategoryId: extra.extraCategoryId,
        isTest: extra.isTest,
        name: "Loja da Categoria",
        status: extra.removed ? "DELETED" : "ACTIVE",
        deletedAt: extra.removed ? new Date() : null,
      },
      select: { id: true },
    })
  ).id;
const find = async (id: string) => (await listCategories()).find((c) => c.id === id)!;

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
});

const clean = async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.category.deleteMany({ where: { slug: { startsWith: TAG } } });
};
beforeEach(clean);
afterAll(async () => {
  await clean();
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("ocultar categoria", () => {
  it("diz quantas lojas saíram do app", async () => {
    const id = await category("lanches");
    await store(id);
    const r = await setCategoryActive(null, fd({ id, active: "false" }));
    expect(r?.ok).toBe(true);
    expect(r?.message).toContain("1 loja saiu do app");
    // já oculta: ninguém mais saiu
    expect((await setCategoryActive(null, fd({ id, active: "false" })))?.message).not.toMatch(/loja/);
  });

  it("não conta loja excluída, de teste, nem a que a tem só como segunda categoria", async () => {
    const main = await category("principal");
    const id = await category("segunda");
    await store(id, { removed: true });
    await store(id, { isTest: true });
    await store(main, { extraCategoryId: id });
    expect((await setCategoryActive(null, fd({ id, active: "false" })))?.message).toBe("Categoria oculta do app.");
  });
});

describe("número de lojas da categoria", () => {
  it("é o mesmo da lista que ele abre: principal ou segunda, sem as excluídas", async () => {
    const other = await category("outra");
    const id = await category("mercados");
    await store(id);
    await store(id, { removed: true });
    await store(other, { extraCategoryId: id });
    const c = await find(id);
    expect(c.shops.main + c.shops.second).toBe(2);
    expect((await listStores({ categoria: id })).stores).toHaveLength(2);
  });
});

describe("excluir categoria", () => {
  it("não aceita destino oculto: as lojas movidas sairiam do app sem ninguém saber", async () => {
    const id = await category("velha");
    const hidden = await category("fora-do-ar", false);
    const s = await store(id);
    const r = await deleteCategory(null, fd({ id, moveTo: hidden }));
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("está oculta") });
    expect((await db.store.findUniqueOrThrow({ where: { id: s } })).categoryId).toBe(id);
    expect(await db.category.count({ where: { id } })).toBe(1);
  });

  it("só com loja excluída: ainda pede o destino, porque o histórico aponta para a categoria", async () => {
    const id = await category("historico");
    const target = await category("destino");
    await store(id, { removed: true });
    expect((await find(id))._count.stores).toBe(1);
    expect((await deleteCategory(null, fd({ id })))?.ok).toBe(false);
    // e a resposta não fala em "loja movida": para o admin, loja é a que não foi excluída
    expect(await deleteCategory(null, fd({ id, moveTo: target }))).toMatchObject({ ok: true, message: "Categoria excluída." });
  });

  it("conta quem perde a segunda categoria", async () => {
    const id = await category("extra");
    const main = await category("dona");
    const s = await store(main, { extraCategoryId: id });
    const r = await deleteCategory(null, fd({ id }));
    expect(r).toMatchObject({ ok: true, message: expect.stringContaining("1 loja perdeu a segunda categoria") });
    expect((await db.store.findUniqueOrThrow({ where: { id: s } })).extraCategoryId).toBeNull();
  });

  it("destino que a loja já tinha como segunda: não fica com a mesma categoria duas vezes", async () => {
    const id = await category("saindo");
    const target = await category("ficando");
    const s = await store(id, { extraCategoryId: target });
    expect(await deleteCategory(null, fd({ id, moveTo: target }))).toMatchObject({ ok: true, message: expect.stringContaining("1 loja movida") });
    expect(await db.store.findUniqueOrThrow({ where: { id: s }, select: { categoryId: true, extraCategoryId: true } })).toEqual({ categoryId: target, extraCategoryId: null });
  });
});
