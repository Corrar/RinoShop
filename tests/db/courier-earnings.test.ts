/** Ganhos e gastos do motoboy: o que conta como recebido, o que falta receber, as anotações e de quem elas são. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { eraseAccount } from "@/lib/account-deletion";
import { addEntry, earningsView, removeEntry, updateEntry } from "@/lib/courier/earnings";
import { ENTRIES_PER_DAY, ENTRY_MAX_CENTS, type EntryInput } from "@/lib/courier/earnings-text";
import { markPaid, markReceived } from "@/lib/courier/day";
import { courierWorld } from "./courier-fixtures";
import { closedDeal, delivery, riderSide, shopSide, type Rider, type Shop } from "./courier-day-kit";

vi.mock("@/lib/courier/notify", async (orig) => ({ ...(await orig<typeof import("@/lib/courier/notify")>()), announce: async () => {} }));

const w = courierWorld(`moto-ganhos-${randomUUID().slice(0, 8)}`);
const NOW = new Date("2027-02-10T15:00:00Z"); // quarta, meio-dia em SP
const utc = (s: string) => new Date(`${s}:00Z`);
const fuel = (more: Partial<EntryInput> = {}): EntryInput => ({ kind: "FUEL", cents: 3_000, day: "2027-02-10", note: "", ...more });

let sp: Shop, ms: Shop;
beforeAll(async () => {
  await w.network();
  sp = await w.store();
  ms = await w.store({ name: "Lanches do Lago", city: "Três Lagoas", state: "MS" });
});
afterAll(async () => {
  await w.clean();
  await db.$disconnect();
});

/** dia trabalhado e com o acerto fechado: R$ 100, com R$ 11 de INSS */
const worked = (start: Date, more = {}) => {
  const end = new Date(start.getTime() + 5 * 3_600_000);
  return { start, doorOkAt: start, endedAt: end, agreedAt: end, totalCents: 10_000, inssCents: 1_100, dueAt: utc("2027-02-11T02:59"), ...more };
};
const month = (r: Rider, ref = "2027-02-10", now = NOW) => earningsView(r.user.id, "mes", ref, now);

describe("o que veio da rede", () => {
  it("recebido entra líquido, no dia em que a pessoa confirmou, no relógio da loja", async () => {
    const r = await w.rider();
    const receivedAt = utc("2027-02-01T03:30"); // 00h30 de 1º/02 em SP, 23h30 de 31/01 em MS
    await closedDeal(sp, r, [worked(utc("2027-01-30T21:00"), { receivedAt })]);
    await closedDeal(ms, r, [worked(utc("2027-01-31T21:00"), { receivedAt, totalCents: 5_000, inssCents: null })], { terms: { tz: "America/Campo_Grande" } });
    const [jan, feb] = [await month(r, "2027-01-15"), await month(r)];
    expect([jan.receivedCents, feb.receivedCents]).toEqual([5_000, 8_900]);
    expect(feb.lines).toEqual([expect.objectContaining({ type: "RECEIVED", day: "2027-02-01", workDay: "2027-01-30", cents: 8_900, inssCents: 1_100, store: "Pizzaria X", cancelFee: false })]);
    expect(jan.lines).toEqual([expect.objectContaining({ day: "2027-01-31", workDay: "2027-01-31", store: "Lanches do Lago" })]);
    expect([feb.dueCents, feb.due]).toEqual([0, []]);
  });

  it("a loja marcou que pagou, mas a pessoa não confirmou: continua a receber, com aviso, e fora do lucro", async () => {
    const r = await w.rider();
    const { day } = await closedDeal(sp, r, [worked(utc("2027-02-08T21:00"))]);
    await markPaid(day.id, shopSide(sp), NOW);
    const before = await month(r);
    expect(before).toMatchObject({ receivedCents: 0, profitCents: 0, dueCents: 8_900, lateCents: 0, lines: [] });
    expect(before.due).toEqual([expect.objectContaining({ id: day.id, storeSaysPaid: true, late: false, dueDay: "2027-02-10", workDay: "2027-02-08" })]);
    // depois do prazo, a loja que marcou não é cobrada como atrasada: falta só a confirmação
    expect(await month(r, "2027-02-10", utc("2027-02-20T12:00"))).toMatchObject({ dueCents: 8_900, lateCents: 0 });
    await markReceived(day.id, riderSide(r), NOW);
    expect(await month(r)).toMatchObject({ receivedCents: 8_900, profitCents: 8_900, dueCents: 0, due: [] });
  });

  it("vencido aparece em qualquer período; a queixa vale mesmo com a loja dizendo que pagou", async () => {
    const r = await w.rider();
    const { days } = await closedDeal(sp, r, [
      worked(utc("2026-12-10T21:00"), { dueAt: utc("2026-12-11T02:59") }),
      worked(utc("2026-12-12T21:00"), { dueAt: utc("2026-12-13T02:59"), paidAt: utc("2026-12-13T12:00"), unpaidAt: utc("2026-12-14T12:00"), unpaidReply: "PAID" }),
      worked(utc("2027-02-09T21:00"), { dueAt: NOW }),
    ]);
    const v = await earningsView(r.user.id, "dia", "2027-02-10", NOW);
    expect(v).toMatchObject({ dueCents: 26_700, lateCents: 17_800, receivedCents: 0, profitCents: 0 });
    // no último instante do prazo ainda não venceu
    expect(v.due.map((d) => [d.id, d.late, d.storeSaysPaid, d.complained])).toEqual([[days[0].id, true, false, false], [days[1].id, true, true, true], [days[2].id, false, false, false]]);
  });

  it("taxa por desmarcar em cima da hora: a receber sem acerto, e ganho só depois de recebida", async () => {
    const r = await w.rider();
    const fee = { cancelledAt: utc("2027-02-05T20:00"), cancelledBy: "STORE" as const, cancelKind: "LATE", lateFeeCents: 3_000, totalCents: 3_000, dueAt: utc("2027-02-06T02:59") };
    const { days } = await closedDeal(sp, r, [{ start: utc("2027-02-05T21:00"), ...fee }]);
    expect(await month(r)).toMatchObject({ dueCents: 3_000, lateCents: 3_000, profitCents: 0, toSettle: 0, due: [{ cancelFee: true }] });
    await markReceived(days[0].id, riderSide(r), NOW);
    expect(await month(r)).toMatchObject({ dueCents: 0, receivedCents: 3_000, lines: [{ type: "RECEIVED", cancelFee: true }] });
  });

  it("sem acerto fechado não há valor: conta à parte; desmarcado, falta e valor zero não entram", async () => {
    const r = await w.rider();
    await closedDeal(sp, r, [
      worked(utc("2027-02-01T21:00"), { agreedAt: null, dueAt: null, closeVersion: 1, closedBy: "STORE" }),
      { start: utc("2027-02-02T21:00"), cancelledAt: NOW, cancelKind: "FREE" },
      { start: utc("2027-02-03T21:00"), noShowAt: NOW },
      worked(utc("2027-02-04T21:00"), { totalCents: 1_100 }),
      { start: utc("2027-02-20T21:00") },
    ]);
    expect(await month(r)).toMatchObject({ toSettle: 1, dueCents: 0, due: [], receivedCents: 0, lines: [] });
  });

  it("um não vê o ganho do outro", async () => {
    const [a, b] = [await w.rider(), await w.rider()];
    await closedDeal(sp, a, [worked(utc("2027-02-08T21:00"), { receivedAt: NOW })]);
    await addEntry(a.user.id, fuel(), NOW);
    expect(await month(b)).toMatchObject({ receivedCents: 0, expenseCents: 0, dueCents: 0, lines: [], due: [] });
  });
});

describe("anotações", () => {
  it("lucro = recebido + ganho por fora - gastos", async () => {
    const r = await w.rider();
    await closedDeal(sp, r, [worked(utc("2027-02-08T21:00"), { receivedAt: utc("2027-02-09T12:00") }), worked(utc("2027-02-09T21:00"))]);
    for (const [kind, cents] of [["FUEL", 3_000], ["FUEL", 500], ["MAINTENANCE", 2_000], ["OTHER", 100], ["INCOME", 4_000]] as const) expect(await addEntry(r.user.id, fuel({ kind, cents }), NOW)).toMatchObject({ ok: true });
    await addEntry(r.user.id, fuel({ day: "2027-01-31", cents: 9_999 }), NOW);
    const v = await month(r);
    expect(v).toMatchObject({ receivedCents: 8_900, incomeCents: 4_000, expenseCents: 5_600, profitCents: 7_300, dueCents: 8_900, byKind: { FUEL: 3_500, MAINTENANCE: 2_000, OTHER: 100, INCOME: 4_000 } });
    expect(v.lines.map((l) => l.day)).toEqual([...v.lines.map((l) => l.day)].sort().reverse());
    expect(v.lines).toHaveLength(6);
  });

  it("entregador fixo, sem cadastro na rede: só as anotações, com ganho por fora, e as entregas que fez", async () => {
    const u = await w.user("Carlos Lima");
    const staff = await db.storeStaff.create({ data: { storeId: ms.store.id, userId: u.id, role: "COURIER", name: "Carlos", joinedAt: NOW } });
    // 23h30 de 31/01 em MS: é de janeiro
    await delivery(ms.store.id, staff.id, { status: "COMPLETED", completedAt: utc("2027-02-01T03:30") });
    await delivery(ms.store.id, staff.id, { status: "COMPLETED", completedAt: utc("2027-02-01T04:30") });
    await delivery(ms.store.id, staff.id);
    await addEntry(u.id, fuel({ kind: "INCOME", cents: 12_000 }), NOW);
    await addEntry(u.id, fuel(), NOW);
    const v = await earningsView(u.id, "mes", "2027-02-10", NOW);
    expect(v).toMatchObject({ tz: "America/Campo_Grande", receivedCents: 0, dueCents: 0, toSettle: 0, incomeCents: 12_000, expenseCents: 3_000, profitCents: 9_000, deliveries: 1 });
    expect((await earningsView(u.id, "mes", "2027-01-10", NOW)).deliveries).toBe(1);
  });

  it("hoje é no relógio da cidade da pessoa", async () => {
    const at = utc("2027-02-01T03:30");
    const [inSp, inMs] = [await w.rider(), await w.rider({ citySlug: "tres-lagoas" })];
    expect((await earningsView(inSp.user.id, "mes", null, at)).range.from).toBe("2027-02-01");
    expect(await earningsView(inMs.user.id, "mes", null, at)).toMatchObject({ today: "2027-01-31", range: { from: "2027-01-01" } });
    expect(await addEntry(inSp.user.id, fuel({ day: "2027-02-01" }), at)).toMatchObject({ ok: true });
    expect(await addEntry(inMs.user.id, fuel({ day: "2027-02-01" }), at)).toMatchObject({ ok: false, errors: { day: [expect.any(String)] } });
  });

  it("endereço com data ruim cai em hoje", async () => {
    const r = await w.rider();
    for (const ref of ["2027-02-30", "x", "9999-12-31"]) expect((await earningsView(r.user.id, "dia", ref, NOW)).range.from).toBe("2027-02-10");
  });

  it("recusa valor, data, tipo e texto fora do limite, e não grava", async () => {
    const r = await w.rider();
    const bad: [Record<string, unknown>, string][] = [
      [{ cents: 0 }, "cents"], [{ cents: -5 }, "cents"], [{ cents: 10.5 }, "cents"], [{ cents: Number.NaN }, "cents"], [{ cents: ENTRY_MAX_CENTS + 1 }, "cents"], [{ cents: "3000" }, "cents"],
      [{ day: "2027-02-11" }, "day"], [{ day: "2026-02-09" }, "day"], [{ day: "2027-02-30" }, "day"], [{ day: null }, "day"],
      [{ kind: "TOLL" }, "kind"], [{ kind: "toString" }, "kind"], [{ note: "a".repeat(121) }, "note"],
    ];
    for (const [more, field] of bad) {
      const res = await addEntry(r.user.id, { ...fuel(), ...more } as EntryInput, NOW);
      expect(res, JSON.stringify(more)).toMatchObject({ ok: false, errors: { [field]: [expect.any(String)] } });
    }
    expect(await db.courierEntry.count({ where: { userId: r.user.id } })).toBe(0);
    expect(await addEntry(r.user.id, fuel({ cents: ENTRY_MAX_CENTS, day: "2026-02-10", note: "  troca   de óleo " }), NOW)).toMatchObject({ ok: true });
    expect(await db.courierEntry.findFirst({ where: { userId: r.user.id } })).toMatchObject({ note: "troca de óleo", day: new Date("2026-02-10T00:00:00Z") });
  });

  it("limite por dia, também com vários toques ao mesmo tempo; no dia seguinte volta", async () => {
    const r = await w.rider();
    await db.courierEntry.createMany({ data: Array.from({ length: ENTRIES_PER_DAY - 1 }, () => ({ userId: r.user.id, kind: "FUEL", cents: 100, day: new Date("2027-02-10T00:00:00Z"), createdAt: NOW })) });
    const res = await Promise.all([1, 2, 3].map(() => addEntry(r.user.id, fuel(), NOW)));
    expect(res.filter((x) => x.ok)).toHaveLength(1);
    expect(res.find((x) => !x.ok)).toMatchObject({ code: "LIMIT" });
    expect(await addEntry(r.user.id, fuel(), utc("2027-02-11T03:00"))).toMatchObject({ ok: true });
  });

  it("só o dono muda ou apaga a própria anotação", async () => {
    const [a, b] = [await w.rider(), await w.rider()];
    const made = await addEntry(a.user.id, fuel(), NOW);
    if (!made.ok) throw new Error(made.message);
    const row = () => db.courierEntry.findUnique({ where: { id: made.id } });
    const before = await row();
    expect(await updateEntry(b.user.id, made.id, fuel({ cents: 1 }), NOW)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await removeEntry(b.user.id, made.id)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    // o id vem do navegador: um filtro no lugar do texto não pode valer
    expect(await removeEntry(a.user.id, { not: "" } as unknown as string)).toMatchObject({ ok: false, code: "NOT_FOUND" });
    expect(await row()).toEqual(before);
    expect(await updateEntry(a.user.id, made.id, fuel({ kind: "OTHER", cents: 700, day: "2027-02-11" }), NOW)).toMatchObject({ ok: false, errors: { day: [expect.any(String)] } });
    expect(await updateEntry(a.user.id, made.id, fuel({ kind: "OTHER", cents: 700, day: "2027-02-09", note: "capa" }), NOW)).toMatchObject({ ok: true });
    expect(await row()).toMatchObject({ userId: a.user.id, kind: "OTHER", cents: 700, note: "capa", day: new Date("2027-02-09T00:00:00Z") });
    expect(await removeEntry(a.user.id, made.id)).toMatchObject({ ok: true });
    expect(await row()).toBeNull();
  });
});

describe("excluir a conta apaga as anotações", () => {
  it("de quem só entrega", async () => {
    const r = await w.rider();
    await addEntry(r.user.id, fuel(), NOW);
    expect(await eraseAccount(r.user.id)).toMatchObject({ ok: true });
    expect(await db.courierEntry.count({ where: { userId: r.user.id } })).toBe(0);
  });
  it("de quem também tem loja: a conta fica sem dados, e nada novo é anotado nela", async () => {
    const { owner } = await w.store({}, null);
    expect(await addEntry(owner.id, fuel(), NOW)).toMatchObject({ ok: true });
    expect(await eraseAccount(owner.id)).toMatchObject({ ok: true });
    expect(await db.user.count({ where: { id: owner.id } })).toBe(1);
    expect(await db.courierEntry.count({ where: { userId: owner.id } })).toBe(0);
    expect(await addEntry(owner.id, fuel(), NOW)).toMatchObject({ ok: false });
    // o e-mail mudou: a limpeza do arquivo não acha mais esta conta pelo prefixo
    await db.store.deleteMany({ where: { ownerId: owner.id } });
    await db.user.deleteMany({ where: { id: owner.id } });
  });
});
