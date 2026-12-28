/** Quem entra no app do motoboy: o da rede, o fixo da loja, quem já trabalhou, e para onde vai quem não é nada disso. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
class Redirect extends Error {}
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: (to: string) => { throw new Redirect(to); } }));
vi.mock("@/lib/auth", () => ({
  requireUser: async (_roles?: string[], next?: string) => {
    if (!me) throw new Redirect(`/entrar?next=${encodeURIComponent(next ?? "")}`);
    return me;
  },
  getCurrentUser: async () => me,
}));
const { requireRider, riderOf } = await import("@/lib/courier/app-access");
const { removeStaff } = await import("@/lib/staff");

const w = courierWorld(`moto-app-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000;
const now = new Date();
const at = (h: number) => new Date(now.getTime() + h * HOUR);
const staff = (storeId: string, userId: string, more: { role?: "COURIER" | "ATTENDANT"; endsAt?: Date | null; removedAt?: Date; joinedAt?: Date | null } = {}) =>
  db.storeStaff.create({ data: { storeId, userId, role: "COURIER", name: "João da moto", joinedAt: now, ...more } });

beforeEach(() => void (me = null));
afterAll(() => w.clean());

describe("riderOf", () => {
  it("fixo em duas lojas, sem cadastro na rede: as duas entram, com os dados que as telas usam", async () => {
    const [a, b, u] = [await w.store(), await w.store(), await w.user("Rui Alves")];
    const first = await staff(a.store.id, u.id, { joinedAt: at(-48) });
    const second = await staff(b.store.id, u.id);
    const r = await riderOf(u.id, now);
    expect(r.profile).toBeNull();
    expect(r.worked).toBe(true);
    expect(r.jobs.map((j) => j.staffId)).toEqual([first.id, second.id]);
    expect(r.jobs[0].store).toEqual({ id: a.store.id, slug: a.store.slug, name: "Pizzaria X", logoUrl: a.store.logoUrl, brandColor: a.store.brandColor, city: "Rinópolis", state: "SP", whatsapp: "18900000001", phone: a.store.phone });
  });

  it("da rede sem dia aberto: tem cadastro, sem loja e sem ter trabalhado", async () => {
    const { user, profile } = await w.rider();
    expect(await riderOf(user.id, now)).toMatchObject({ profile: { id: profile.id }, jobs: [], worked: false });
  });

  it("dia que acabou: a loja só continua enquanto falta entregar um pedido; o histórico de ter trabalhado fica", async () => {
    const [{ store }, { user }] = [await w.store(), await w.rider()];
    const s = await staff(store.id, user.id, { endsAt: at(-1) });
    expect(await riderOf(user.id, now)).toMatchObject({ jobs: [], worked: true });
    await db.order.create({ data: { storeId: store.id, channel: "APP", mode: "DELIVERY", status: "READY", items: [], itemCount: 1, subtotal: 2000, total: 2000, customerName: "Cliente Silva", customerPhone: "18991200000", courierId: s.id } });
    expect((await riderOf(user.id, now)).jobs.map((j) => j.staffId)).toEqual([s.id]);
    expect((await riderOf(user.id, at(24))).jobs).toEqual([]);
  });

  it("atendente, retirado e loja excluída não dão loja", async () => {
    const [a, b, c, u] = [await w.store(), await w.store(), await w.store({ deletedAt: now }), await w.user("Rui Alves")];
    await staff(a.store.id, u.id, { role: "ATTENDANT" });
    expect(await riderOf(u.id, now)).toEqual({ profile: null, jobs: [], worked: false });
    await staff(b.store.id, u.id, { removedAt: at(-1) });
    await staff(c.store.id, u.id);
    expect(await riderOf(u.id, now)).toMatchObject({ jobs: [], worked: true });
  });

  it("fixo com anotação, retirado pela loja (a linha solta a conta): ainda abre o app e alcança o que anotou", async () => {
    const [{ store }, u] = [await w.store(), await w.user("Rui Alves")];
    const s = await staff(store.id, u.id);
    await db.courierEntry.create({ data: { userId: u.id, kind: "FUEL", cents: 3000, day: new Date("2027-01-09T00:00:00Z") } });
    await removeStaff(store.id, s.id);
    expect(await db.storeStaff.count({ where: { userId: u.id } })).toBe(0);
    me = u;
    expect(await requireRider("/motoboy/ganhos")).toMatchObject({ profile: null, jobs: [], worked: true });
  });
});

describe("requireRider", () => {
  it("sem conta: entrar, e volta para a mesma tela", async () => {
    await expect(requireRider("/motoboy/ganhos")).rejects.toThrow("/entrar?next=%2Fmotoboy%2Fganhos");
  });

  it("abriu o app sem conta: boas-vindas; o aviso de um pedido continua indo direto para entrar", async () => {
    await expect(requireRider("/motoboy/entregas")).rejects.toThrow(/^\/motoboy\/comecar$/);
    await expect(requireRider("/motoboy/entregas?pedido=abc")).rejects.toThrow("/entrar?next=%2Fmotoboy%2Fentregas%3Fpedido%3Dabc");
  });

  it("conta que não entrega nem tem cadastro: vai para o começo", async () => {
    me = await w.user("Rui Alves");
    await expect(requireRider("/motoboy/entregas")).rejects.toThrow(/^\/motoboy\/comecar$/);
  });

  it("quem tem cadastro, trabalha ou já trabalhou entra", async () => {
    const [{ user }, { store }, fixed] = [await w.rider({ status: "DRAFT" }), await w.store(), await w.user("Rui Alves")];
    me = user;
    expect(await requireRider("/motoboy/perfil")).toMatchObject({ user: { id: user.id }, profile: { status: "DRAFT" }, jobs: [] });
    await staff(store.id, fixed.id);
    me = fixed;
    expect((await requireRider("/motoboy/perfil")).jobs).toHaveLength(1);
    await db.storeStaff.updateMany({ where: { userId: fixed.id }, data: { removedAt: now } });
    expect(await requireRider("/motoboy/perfil")).toMatchObject({ jobs: [], worked: true });
  });
});
