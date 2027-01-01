/** Anotar, repetir e corrigir o que foi combinado por fora. Lojas inventadas, só deste teste */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { addDays } from "@/lib/calendar-grid";
import { localDayKey } from "@/lib/dates";

let me = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: { id: me } }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
const { blockTime, changeNote } = await import("@/app/painel/agenda/actions");

const TAG = `nota-${randomUUID().slice(0, 8)}`;
const DAY = addDays(localDayKey(new Date()), 3);
const at = (o: object = {}) => ({ day: DAY, start: 480, end: 540, note: "Joana", ...o });
const rows = (storeId = me) => db.agendaBlock.findMany({ where: { storeId }, orderBy: { start: "asc" } });
let ownerId = "", other = "", n = 0;
const make = async () => {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name: "Loja", status: "ACTIVE", state: "SP" } })).id;
};
beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  other = await make();
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("anotação da agenda", () => {
  it("repetir com a mesma chave não anota duas vezes", async () => {
    me = await make();
    const key = randomUUID();
    expect((await blockTime(at({ key }))).ok).toBe(true);
    expect(await blockTime(at({ key }))).toMatchObject({ ok: true, id: key });
    expect(await rows()).toHaveLength(1);
  });
  it("a chave de outra loja não entra nem conta o que há lá", async () => {
    const key = randomUUID();
    me = other;
    await blockTime(at({ key, note: "Segredo" }));
    me = await make();
    const r = await blockTime(at({ key }));
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("Segredo");
    expect(await rows(other)).toMatchObject([{ note: "Segredo" }]);
  });
  it("corrigir muda a mesma linha, guarda a profissional e vale até com a agenda cheia", async () => {
    me = await make();
    await db.agendaBlock.createMany({ data: Array.from({ length: 100 }, () => ({ storeId: me, day: DAY, endDay: DAY, start: 480, end: 1020, proId: "ana", note: "Obra" })) });
    const [{ id }] = await rows();
    expect(await changeNote(id, at({ start: 600, end: 1020, note: "Obra da Bia" }))).toMatchObject({ ok: true });
    expect(await rows()).toHaveLength(100);
    expect(await db.agendaBlock.findUnique({ where: { id } })).toMatchObject({ start: 600, end: 1020, note: "Obra da Bia", proId: "ana" });
  });
  it("não muda a de outra loja, nem aceita dia que passou ou nome vazio", async () => {
    me = other;
    const [{ id }] = await rows();
    me = await make();
    expect((await changeNote(id, at())).ok).toBe(false);
    me = other;
    for (const bad of [at({ day: "2020-01-01" }), at({ note: " " }), at({ end: 480 }), null]) expect((await changeNote(id, bad)).ok).toBe(false);
    expect(await rows(other)).toMatchObject([{ note: "Segredo" }]);
  });
});
