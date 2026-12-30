/** Painel › Produtos › novo e editar: a página leva a profissão da loja, só com o que é da própria loja. */
import { randomUUID } from "node:crypto";
import { isValidElement, type ReactNode } from "react";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Profession } from "@/lib/trade-fill";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));

import EditPage from "@/app/painel/produtos/[id]/page";
import NewPage from "@/app/painel/produtos/novo/page";

let ownerId = "";
const ids: string[] = [];
let returnId = "";
type FormProps = { profession: Profession | null; storeId: string; sectionPicked?: boolean };

/** as propriedades do formulário dentro da página */
function form(node: ReactNode): FormProps {
  const walk = (n: unknown): FormProps | null => {
    if (Array.isArray(n)) return n.map(walk).find(Boolean) ?? null;
    if (!isValidElement<Record<string, unknown>>(n)) return null;
    return "profession" in n.props ? (n.props as unknown as FormProps) : walk(n.props.children);
  };
  const found = walk(node);
  if (!found) throw new Error("a página não levou a profissão ao formulário");
  return found;
}
const use = async (id: string) => {
  me = { store: (await db.store.findUniqueOrThrow({ where: { id }, include: { category: true } })) as unknown as Record<string, unknown> };
};

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Ficha Vitest", email: `ficha-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const make = async (slug: string, name: string, serviceKind: string | null) => {
    const categoryId = (await db.category.findUniqueOrThrow({ where: { slug } })).id;
    ids.push((await db.store.create({ data: { slug: `ficha-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId, name, serviceKind } })).id);
  };
  await make("servicos", "Nutricionista Vitest", "health");
  await make("servicos", "Nutricionista Vizinha", "health");
  await make("lanches", "Lanches Vitest", null);
  const item = (storeId: string, name: string, price: number) => db.product.create({ data: { storeId, name, price, section: "Consultas" } });
  await item(ids[0], "Consulta nutricional", 18_000);
  returnId = (await item(ids[0], "Retorno", 9000)).id;
  await item(ids[1], "Avaliação corporal", 7000);
  await item(ids[1], "Consulta nutricional", 100);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: ids } } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});
const novo = async (q: Record<string, string> = {}) => form(await NewPage({ params: Promise.resolve({}), searchParams: Promise.resolve(q) }));

describe("a profissão chega ao formulário", () => {
  it("novo: só falta o que esta loja não tem, e a consulta é a dela", async () => {
    await use(ids[0]);
    const p = await novo();
    expect(p.storeId).toBe(ids[0]);
    expect(p.sectionPicked).toBe(false);
    expect(p.profession!.missing.map((s) => s.name)).toEqual(["Avaliação corporal"]);
    expect(p.profession!.consult).toBe(18_000);
    expect((await novo({ secao: "Consultas" })).sectionPicked).toBe(true);
  });

  it("editar o retorno: compara com a consulta da própria loja", async () => {
    await use(ids[0]);
    const p = form(await EditPage({ params: Promise.resolve({ id: returnId }), searchParams: Promise.resolve({}) }));
    expect(p.profession!.consult).toBe(18_000);
  });

  it("quem vende comida não recebe profissão", async () => {
    await use(ids[2]);
    expect((await novo()).profession).toBeNull();
  });
});
