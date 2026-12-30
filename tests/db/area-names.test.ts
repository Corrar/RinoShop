/** A área de itens tem um nome em cada loja (itemsTitle): a aba do navegador, o Plano, o relatório e a equipe dizem o mesmo do menu. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createAddonGroup } from "@/lib/addons-server";
import { db } from "@/lib/db";

const state = vi.hoisted(() => ({ storeId: "", userId: "" }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  getCurrentUser: async () => (state.userId ? db.user.findUnique({ where: { id: state.userId } }) : null),
  requireUser: async () => db.user.findUniqueOrThrow({ where: { id: state.userId } }),
  requireMerchant: async () => {
    const store = await db.store.findUniqueOrThrow({ where: { id: state.storeId }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
    return { user: store.owner, store };
  },
}));

const items = await import("@/app/painel/produtos/page");
const { default: PlanPage } = await import("@/app/painel/plano/page");
const { default: ReportPage } = await import("@/app/painel/pedidos/relatorio/page");
const team = await import("@/app/equipe/[slug]/produtos/page");

const TAG = `area-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let clerkId = "";
let n = 0;
async function open(category: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: category }, select: { id: true } });
  const s = await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name: "Loja Exemplo", status: "ACTIVE", ...data } });
  await db.storeStaff.create({ data: { storeId: s.id, userId: clerkId, name: "Rui Lopes", role: "ATTENDANT" } });
  // com adicional em uso, a tela da equipe mostra os dois botões: itens e adicionais
  const p = await db.product.create({ data: { storeId: s.id, name: "Item exemplo", price: 1000 } });
  await createAddonGroup(s.id, { name: "Extras", min: 0, max: 1, choices: [{ name: "Extra", price: 100 }] }, [p.id]);
  Object.assign(state, { storeId: s.id, userId: clerkId });
  return s.slug;
}
const none = { params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never;
const at = (slug: string) => ({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }) as never;
const text = (html: string) => html.replace(/<svg.*?<\/svg>/gs, "").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
/** o texto dos links que levam a esta tela */
const links = (html: string, href: string) => [...html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].filter((m) => m[1] === href).map((m) => text(m[2]).replace(/^\||\|$/g, ""));

beforeAll(async () => {
  const user = (name: string, role: "MERCHANT" | "CUSTOMER") => db.user.create({ data: { name, email: `${TAG}-${role}@teste.local`, passwordHash: "x", role } }).then((u) => u.id);
  [ownerId, clerkId] = [await user("Lia Prado", "MERCHANT"), await user("Rui Lopes", "CUSTOMER")];
});
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, clerkId] } } });
  await db.$disconnect();
});

describe("o nome da área", () => {
  it.each([
    ["mercados", {}, "Produtos"],
    ["pizzarias", {}, "Cardápio"],
    ["moda", {}, "Peças"],
    ["saude", { name: "Nutricionista Lia Prado" }, "Serviços"],
    ["pet", { offersServices: true }, "Serviços"],
  ])("%s %j: %s em todas as telas", async (category, data, area) => {
    const slug = await open(category, data);
    expect(await items.generateMetadata()).toEqual({ title: area });
    expect(await team.generateMetadata(at(slug))).toEqual({ title: area });
    expect(text(renderToStaticMarkup(await PlanPage(none)))).toContain(`|${area}|`);
    const report = async () => links(renderToStaticMarkup(await ReportPage(none)), "/painel/produtos");
    expect(await report()).toEqual([`Revisar ${area.toLowerCase()}`]);
    await db.order.create({ data: { storeId: state.storeId, channel: "APP", status: "COMPLETED", items: [{ productId: "x", name: "Item exemplo", price: 1000, qty: 1 }], itemCount: 1, subtotal: 1000, total: 1000 } });
    expect(await report()).toEqual([area]);
    const own = links(renderToStaticMarkup(await team.default(at(slug))), `/equipe/${slug}/produtos`);
    expect(own).toEqual([area, area]);
  });

  it("equipe sem conta aberta: o título não quebra a volta para entrar", async () => {
    const slug = await open("saude");
    state.userId = "";
    expect(await team.generateMetadata(at(slug))).toEqual({ title: "Produtos" });
  });
});
