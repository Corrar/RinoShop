/** Portas do Assistente no Início e no menu, e quem trabalha na loja sem ser dono fica de fora. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
class Redirect extends Error {}
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<object>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/painel",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/auth", async (orig) => {
  const requireUser = async (roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar?next=${next}`);
    if (roles && !roles.includes(me.role)) throw new Redirect("/");
    return me;
  };
  return {
    ...(await orig<object>()),
    getCurrentUser: async () => me,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser(["MERCHANT", "ADMIN"], "/painel");
      const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, include: { category: true, subscription: { include: { plan: true } } } });
      if (!store) throw new Redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});

const { default: HomePage } = await import("@/app/painel/page");
const { default: PainelLayout } = await import("@/app/painel/layout");
const { default: GuidePage } = await import("@/app/painel/assistente/page");
const { addGuideItems } = await import("@/app/painel/assistente/actions");

const TAG = `porta-${randomUUID().slice(0, 8)}`;
let owner: U, ana: U, stranger: U;
let storeId = "";
const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.local`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const home = async () => renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
const doors = (html: string) => html.match(/href="\/painel\/assistente"/g)?.length ?? 0;
const save = () => addGuideItems({ picks: [{ name: "Corte", description: "", section: "", fix: { mode: "fixed", price: 4000 }, asks: [], answers: {}, minutes: null, leadDays: null }], asService: null });

beforeAll(async () => {
  [owner, ana, stranger] = await Promise.all([user("Dona", "MERCHANT"), user("Ana"), user("Estranho", "MERCHANT")]);
  const c = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: c.id, name: "Porta Vitest", city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } })).id;
  await db.storeStaff.create({ data: { storeId, userId: ana.id, name: "Ana", role: "ATTENDANT", joinedAt: new Date() } });
});
beforeEach(async () => {
  me = owner;
  await db.product.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { catalogOnRequest: false, sellsVehicles: false } });
});
afterAll(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.storeStaff.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("Início", () => {
  it("convida só enquanto a loja não tem nada para vender", async () => {
    const html = await home();
    expect(doors(html)).toBe(1);
    expect(html).toContain("Conte o que você faz e eu monto com você.");
    // sob consulta e garagem não precisam de produtos
    for (const data of [{ catalogOnRequest: true }, { sellsVehicles: true }]) {
      await db.store.update({ where: { id: storeId }, data: { catalogOnRequest: false, sellsVehicles: false, ...data } });
      expect(doors(await home()), JSON.stringify(data)).toBe(0);
    }
    await db.store.update({ where: { id: storeId }, data: { sellsVehicles: false } });
    await db.product.create({ data: { storeId, name: "Corte", price: 4000 } });
    expect(doors(await home())).toBe(0);
  });
});

describe("menu", () => {
  it("Assistente vem depois de Produtos, com a dica curta, no menu e no Criar", async () => {
    const html = renderToStaticMarkup(await PainelLayout({ children: null } as never));
    expect(html).toContain(">Assistente<");
    expect(html).toContain('title="Conte o que você faz e eu monto com você"');
    // menu do computador, folha "Mais" e folha "Criar"
    expect(doors(html)).toBe(3);
    const side = [...html.matchAll(/<a[^>]*title="[^"]*"[^>]*href="([^"]+)"|<a[^>]*href="([^"]+)"[^>]*title="[^"]*"/g)].map((m) => m[1] ?? m[2]);
    expect(side.indexOf("/painel/assistente")).toBe(side.indexOf("/painel/produtos") + 1);
  });
});

describe("quem não é dono", () => {
  it("funcionário e gente de fora não abrem nem gravam; outro lojista não mexe nesta loja", async () => {
    for (const [who, to] of [[ana, "/"], [null, "/entrar"], [stranger, "/cadastro/empresa"]] as const) {
      me = who;
      await expect(save(), String(who?.name)).rejects.toThrow(to);
      await expect((async () => (GuidePage as () => Promise<unknown>)())(), String(who?.name)).rejects.toThrow(Redirect);
    }
    expect(await db.product.count({ where: { storeId } })).toBe(0);
    me = owner;
    expect(await save()).toEqual({ ok: true, added: 1, skipped: [] });
  });
});
