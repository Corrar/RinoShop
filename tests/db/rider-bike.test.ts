/** Minha moto: os km, os lembretes, de quem são e o que some com a conta. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { eraseAccount } from "@/lib/account-deletion";
import { riderBoard } from "@/lib/courier/app-deliveries";
import { bikeView, removeCare, saveCare, setKm } from "@/lib/courier/bike";
import { addEntry, earningsView, updateEntry } from "@/lib/courier/earnings";
import { courierWorld } from "./courier-fixtures";

vi.mock("@/lib/courier/notify", async (orig) => ({ ...(await orig<typeof import("@/lib/courier/notify")>()), announce: async () => {} }));

const w = courierWorld(`moto-minha-${randomUUID().slice(0, 8)}`);
const NOW = new Date("2027-02-10T15:00:00Z");
beforeAll(() => w.network());
afterAll(async () => {
  await w.clean();
  await db.$disconnect();
});
const me = async () => (await w.rider()).user.id;

describe("km", () => {
  it("começa vazio; a pessoa corrige para mais ou para menos", async () => {
    const id = await me();
    expect(await bikeView(id, NOW)).toMatchObject({ km: null, kmDay: null, perKm: null, care: {} });
    expect(await setKm(id, 18_420, NOW)).toMatchObject({ ok: true });
    expect(await bikeView(id, NOW)).toMatchObject({ km: 18_420, kmDay: "2027-02-10" });
    await setKm(id, 420, NOW);
    expect((await bikeView(id, NOW)).km).toBe(420);
    for (const bad of [-1, 1.5, 1_000_000, NaN, "9" as never]) expect((await setKm(id, bad, NOW)).ok, String(bad)).toBe(false);
  });
  it("o gasto com km atualiza a moto, mas não volta para trás", async () => {
    const id = await me();
    await addEntry(id, { kind: "FUEL", cents: 3_000, day: "2027-02-01", km: 1_000 }, NOW);
    const b = await addEntry(id, { kind: "FUEL", cents: 4_000, day: "2027-02-08", km: 1_200 }, NOW);
    await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-05", km: 1_100 }, NOW);
    expect(await bikeView(id, NOW)).toMatchObject({ km: 1_200, kmDay: "2027-02-08", perKm: 20 });
    expect((await earningsView(id, "mes", "2027-02-10", NOW)).lines[0]).toMatchObject({ kind: "FUEL", km: 1_200 });
    if (b.ok) await updateEntry(id, b.id, { kind: "FUEL", cents: 4_000, day: "2027-02-08", km: 1_400 }, NOW);
    expect(await bikeView(id, NOW)).toMatchObject({ km: 1_400, perKm: 10 });
  });
  it("km só em gasolina e manutenção; valor sem sentido é recusado", async () => {
    const id = await me();
    await addEntry(id, { kind: "INCOME", cents: 4_000, day: "2027-02-08", km: 900 }, NOW);
    expect((await bikeView(id, NOW)).km).toBeNull();
    expect(await addEntry(id, { kind: "FUEL", cents: 4_000, day: "2027-02-08", km: 1_000_000 }, NOW)).toMatchObject({ ok: false, errors: { km: [expect.any(String)] } });
  });
});

describe("lembretes", () => {
  it("guarda, troca e tira um sem mexer no outro", async () => {
    const id = await me();
    expect(await saveCare(id, "OIL", { every: 1_000, last: 5_000 }, NOW)).toMatchObject({ ok: true });
    await saveCare(id, "LICENSE", { due: "2027-09-30" }, NOW);
    // sem km anotado, os da troca viram os da moto
    expect(await bikeView(id, NOW)).toMatchObject({ km: 5_000, care: { OIL: { every: 1_000, last: 5_000 }, LICENSE: { due: "2027-09-30" } } });
    await removeCare(id, "OIL");
    expect((await bikeView(id, NOW)).care).toEqual({ LICENSE: { due: "2027-09-30" } });
  });
  it("recusa tipo e valor errados", async () => {
    const id = await me();
    for (const [kind, input] of [["XX", { every: 1000, last: 1 }], ["OIL", { every: 0, last: 1 }], ["OIL", { every: 1000, last: -1 }], ["OIL", { due: "2027-09-30" }], ["LICENSE", { due: "30/09" }], ["toString", {}]] as const)
      expect((await saveCare(id, kind, input, NOW)).ok, kind).toBe(false);
    expect((await bikeView(id, NOW)).care).toEqual({});
  });
  it("dois salvos juntos não se apagam", async () => {
    const id = await me();
    await Promise.all([saveCare(id, "OIL", { every: 1_000, last: 5_000 }, NOW), saveCare(id, "CHAIN", { every: 500, last: 5_000 }, NOW), saveCare(id, "INSURANCE", { due: "2027-09-30" }, NOW)]);
    expect(Object.keys((await bikeView(id, NOW)).care).sort()).toEqual(["CHAIN", "INSURANCE", "OIL"]);
  });
  it("o Início avisa só quando está perto", async () => {
    const id = await me();
    await saveCare(id, "OIL", { every: 1_000, last: 5_000 }, NOW);
    expect((await riderBoard(id, NOW)).bike).toBeNull();
    await setKm(id, 6_000, NOW);
    expect((await riderBoard(id, NOW)).bike).toBe("Troca de óleo: está na hora");
  });
  it("a manutenção anotada recomeça o lembrete dela", async () => {
    const id = await me();
    await saveCare(id, "OIL", { every: 1_000, last: 5_000 }, NOW);
    await saveCare(id, "CHAIN", { every: 500, last: 5_000 }, NOW);
    expect(await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-10", km: 6_020, care: "OIL" }, NOW)).toMatchObject({ ok: true, message: "Anotado. O lembrete recomeçou." });
    expect((await bikeView(id, NOW)).care).toEqual({ OIL: { every: 1_000, last: 6_020 }, CHAIN: { every: 500, last: 5_000 } });
    expect((await earningsView(id, "mes", "2027-02-10", NOW)).lines[0]).toMatchObject({ note: "Troca de óleo" });
    // sem os km, vale o que a moto tinha no dia; anotação antiga não volta o lembrete
    await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-10", care: "CHAIN" }, NOW);
    await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-01", km: 5_500, care: "OIL" }, NOW);
    expect((await bikeView(id, NOW)).care).toEqual({ OIL: { every: 1_000, last: 6_020 }, CHAIN: { every: 500, last: 6_020 } });
  });
  it("sem lembrete criado, a manutenção não inventa um; tipo errado é recusado", async () => {
    const id = await me();
    expect(await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-10", km: 6_000, care: "OIL" }, NOW)).toMatchObject({ message: "Anotado." });
    expect((await bikeView(id, NOW)).care).toEqual({});
    for (const care of ["LICENSE", "toString"]) expect((await addEntry(id, { kind: "MAINTENANCE", cents: 4_000, day: "2027-02-10", care: care as never }, NOW)).ok).toBe(false);
  });
  it("os km de hoje saem das anotações", async () => {
    const id = await me();
    await setKm(id, 1_000, new Date("2027-01-28T15:00:00Z"));
    await addEntry(id, { kind: "FUEL", cents: 3_000, day: "2027-02-07", km: 1_500 }, NOW);
    expect(await bikeView(id, NOW)).toMatchObject({ km: 1_500, now: { km: 1_650, guess: true, pace: 50 } });
  });
  it("de cada um, e some com a conta", async () => {
    const [a, b] = [await me(), await me()];
    await setKm(a, 10, NOW);
    expect((await bikeView(b, NOW)).km).toBeNull();
    await eraseAccount(a);
    expect(await db.riderBike.count({ where: { userId: a } })).toBe(0);
  });
});
