/** Escola no painel: salvar o curso leva às turmas, quem vê a aba Matrículas e o que o dono e o atendente enxergam nela. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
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
  usePathname: () => "/painel/pedidos/matriculas",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("@/lib/auth", async (orig) => {
  const requireUser = async () => {
    if (!me) throw new Redirect("/entrar");
    return me;
  };
  return {
    ...(await orig<object>()),
    getCurrentUser: async () => me,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser();
      const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, include: { category: true, subscription: { include: { plan: true } } } });
      if (!store) throw new Redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});

const { saveProduct } = await import("@/app/painel/produtos/actions");
const { saveClassAction } = await import("@/app/painel/produtos/class-actions");
const { enrollmentTab } = await import("@/lib/queries/enrollment-tab");
const { default: OwnerPage } = await import("@/app/painel/pedidos/matriculas/page");
const { default: TeamPage } = await import("@/app/equipe/[slug]/matriculas/page");

const TAG = `cpan-${randomUUID().slice(0, 8)}`;
let owner: U, helper: U;
let storeId = "";
const user = (name: string, role: "MERCHANT" | "CUSTOMER"): Promise<U> => db.user.create({ data: { name, email: `${TAG}-${randomUUID().slice(0, 6)}@teste.vitraa`, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const CLASS = { format: "CLASS", enrollFee: 5000, material: null, months: null, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null };
const save = async (fields: Record<string, string>) => {
  const blank = emptyCharge("other", "fixed");
  const charge = JSON.stringify(chargeWire({ ...blank, fixed: { ...blank.fixed, price: "250,00" } }, "other"));
  const fd = new FormData();
  for (const [k, v] of Object.entries({ id: "", name: "Inglês", description: "", charge, promoPrice: "", imageUrl: "", section: "Cursos", tags: "", options: "[]", available: "on", availableBefore: "on", ver: "loja", ...fields })) fd.set(k, v);
  try {
    return JSON.stringify(await saveProduct(null, fd));
  } catch (e) {
    if (e instanceof Redirect) return e.message;
    throw e;
  }
};
const ownerPage = async (sp = {}) => renderToStaticMarkup(await OwnerPage({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));
const teamPage = async () => renderToStaticMarkup(await TeamPage({ params: Promise.resolve({ slug: TAG }), searchParams: Promise.resolve({}) }));

beforeAll(async () => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  owner = await user("Dono Exemplo", "MERCHANT");
  helper = await user("Atendente Exemplo", "CUSTOMER");
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner.id, categoryId: c.id, name: "Escola Exemplo", offersServices: true, status: "ACTIVE" } })).id;
  await db.storeStaff.create({ data: { storeId, userId: helper.id, name: "Atendente Exemplo", role: "ATTENDANT", joinedAt: new Date() } });
  me = owner;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: { in: [owner.id, helper.id] } } });
  await db.$disconnect();
});

describe("escola no painel", () => {
  let id = "";
  it("sem curso, a loja não vê a aba Matrículas", async () => expect(await enrollmentTab(storeId)).toBeNull());

  it("curso de turmas sem nenhuma turma: salvar leva para criar a primeira", async () => {
    const to = await save({ course: JSON.stringify(CLASS) });
    id = (await db.product.findFirstOrThrow({ where: { storeId, name: "Inglês" } })).id;
    expect(to).toBe(`/painel/produtos/${id}?turmas=nova&salvo=curso`);
    expect(await enrollmentTab(storeId)).toBe(0);
  });
  it("com turma, salvar volta a abrir a loja; o flexível também", async () => {
    const r = await saveClassAction(id, { name: "Básico 1", days: [2, 4], start: "19:00", end: "20:00", seats: 15 });
    expect(r).toMatchObject({ ok: true, classes: [{ name: "Básico 1", seats: 15, taken: 0 }] });
    expect(await save({ id, course: JSON.stringify(CLASS) })).toBe(`/loja/${TAG}?produto=${id}`);
    expect(await save({ name: "Conversação", course: JSON.stringify({ ...CLASS, format: "FLEX", lessonsMonth: 8 }) })).toMatch(new RegExp(`^/loja/${TAG}\\?produto=`));
  });

  it("dono e atendente veem o pedido; só o dono apaga o encerrado", async () => {
    const classId = (await db.courseClass.findFirstOrThrow({ where: { storeId } })).id;
    const row = (studentName: string, status: string, more = {}) =>
      db.enrollment.create({ data: { storeId, productId: id, classId, kind: "ENROLL", status, tokenHash: randomUUID(), idemKey: `k-${randomUUID()}`, courseName: "Inglês", classText: "Básico 1", studentName, customerPhone: "18990000000", monthly: 25000, ...more } });
    await row("Ana Exemplo", "NEW", { guardianName: "Cátia Exemplo", note: "Prefere sentar na frente." });
    const old = await row("Davi Exemplo", "DECLINED");
    expect(await enrollmentTab(storeId)).toBe(1);

    const html = await ownerPage();
    for (const t of ["Ana Exemplo", "Cátia Exemplo", "Prefere sentar na frente.", "Confirmar matrícula", "Recusar", "Encerradas"]) expect(html).toContain(t);
    expect(await ownerPage({ matricula: old.id })).toContain("Apagar");

    me = helper;
    const team = await teamPage();
    expect(team).toContain("Ana Exemplo");
    expect(team).toContain(`/equipe/${TAG}/matriculas`);
    expect(team).not.toContain("Apagar");
    me = owner;
  });
  it("quem não é da equipe não entra", async () => {
    me = { id: "outra-pessoa", role: "CUSTOMER", name: "Outra" };
    await expect(teamPage()).rejects.toThrow("/equipe");
    me = owner;
  });
});
