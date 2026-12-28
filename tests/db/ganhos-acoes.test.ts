/** Botões de /motoboy/ganhos: a conta vem da sessão, e id de outra pessoa não existe. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me }));
const { saveEntryAction, removeEntryAction } = await import("@/app/motoboy/ganhos/actions");

const w = courierWorld(`moto-anota-${randomUUID().slice(0, 8)}`);
type Rider = Awaited<ReturnType<typeof w.rider>>;
let ana: Rider, bia: Rider;
beforeAll(async () => {
  await w.network();
  [ana, bia] = [await w.rider(), await w.rider()];
});
beforeEach(() => void (me = ana.user));
afterAll(async () => {
  await w.clean();
  await db.$disconnect();
});
const input = (cents = 3_850) => ({ kind: "FUEL" as const, cents, day: localDayKey(new Date()), note: "Posto" });
const entries = (r: Rider) => db.courierEntry.findMany({ where: { userId: r.user.id } });

describe("anotações", () => {
  it("cria, edita e apaga na conta de quem está logado", async () => {
    expect(await saveEntryAction(null, input())).toMatchObject({ ok: true });
    const [e] = await entries(ana);
    expect(e).toMatchObject({ kind: "FUEL", cents: 3_850, note: "Posto" });
    expect(await saveEntryAction(e.id, { ...input(4_000), kind: "MAINTENANCE" })).toMatchObject({ ok: true });
    expect(await entries(ana)).toEqual([expect.objectContaining({ id: e.id, kind: "MAINTENANCE", cents: 4_000 })]);
    expect(await removeEntryAction(e.id)).toMatchObject({ ok: true });
    expect(await entries(ana)).toEqual([]);
  });

  it("não mexe na anotação de outra pessoa", async () => {
    await saveEntryAction(null, input());
    const [e] = await entries(ana);
    me = bia.user;
    expect((await saveEntryAction(e.id, input(1))).ok).toBe(false);
    expect((await removeEntryAction(e.id)).ok).toBe(false);
    expect(await entries(ana)).toEqual([e]);
  });

  it("valor errado volta com o erro no campo", async () => {
    const r = await saveEntryAction(null, input(0));
    expect(r.ok).toBe(false);
    expect(r.errors?.cents?.[0]).toBeTruthy();
  });

  it("sem sessão, ou quem não é entregador, não grava nada", async () => {
    const before = await db.courierEntry.count();
    me = null;
    expect((await saveEntryAction(null, input())).ok).toBe(false);
    expect((await removeEntryAction("x")).ok).toBe(false);
    me = await w.user("Rui Prado");
    expect((await saveEntryAction(null, input())).ok).toBe(false);
    expect(await db.courierEntry.count()).toBe(before);
  });
});
