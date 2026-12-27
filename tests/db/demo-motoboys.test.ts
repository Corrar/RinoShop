/**
 * Demonstração da rede: criar duas vezes não repete nada, e criar + apagar devolve o banco como estava, com a
 * loja e a conta vizinhas intactas. A trava do endereço é de mentira só aqui (o banco do CI tem outro nome).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierWorld } from "./courier-fixtures";

const guard = vi.hoisted(() => ({ calls: 0, refuse: false }));
vi.mock("../../scripts/demo-guard", () => ({
  guardDemo: () => {
    guard.calls++;
    if (guard.refuse) throw new Error("Parado: teste.");
  },
}));
// no script ninguém recebe aviso: o que ficaria para depois da resposta é descartado
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => {} }));

const { createDemo, newPassword } = await import("../../scripts/demo-motoboys");
const { removeDemo } = await import("../../scripts/demo-motoboys-remover");
const { DEMO_EVENT, tableCounts } = await import("../../scripts/demo-base");
const { courierRecord } = await import("@/lib/courier/reviews");
const { storeCanHire } = await import("@/lib/courier/gate");
const { storeJobView, storeRiders, storeToday, deskDays } = await import("@/lib/courier/queries-store");
const { adminCourier, adminQueue } = await import("@/lib/courier/queries-admin");

const { canAskPerson } = await import("@/lib/courier/auto-check/state");

const w = courierWorld(`demo-vizinho-${randomUUID().slice(0, 8)}`);
const settings = () => db.settings.findUniqueOrThrow({ where: { id: "global" }, omit: { updatedAt: true } });
const shop = (slug: string) => db.store.findUniqueOrThrow({ where: { slug } });
const rider = (name: string) => db.courierProfile.findFirstOrThrow({ where: { user: { email: `demo-moto-${name}@exemplo.invalid` } } });

let neighbour: { store: object; profile: object };
const readNeighbour = async (storeId: string, profileId: string) => ({
  store: await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { courierEntry: true, owner: true } }),
  profile: await db.courierProfile.findUniqueOrThrow({ where: { id: profileId }, include: { user: true } }),
});
let ids: [string, string];
let before: Record<string, number>;
let savedSettings: object;

beforeAll(async () => {
  await removeDemo();
  await w.network("SIGNUP", ["tres-lagoas"], "");
  const s = await w.store();
  const r = await w.rider();
  ids = [s.store.id, r.profile.id];
  neighbour = await readNeighbour(...ids);
  before = await tableCounts(db);
  savedSettings = await settings();
}, 120_000);
afterAll(async () => {
  guard.refuse = false;
  await removeDemo();
  await w.clean();
  await db.$disconnect();
}, 120_000);

describe("demonstração da rede de motoboys", () => {
  it("cria pelos serviços o que as telas precisam mostrar", async () => {
    expect(await createDemo({ password: "senha-de-teste-123" })).toBe("created");
    const now = new Date();
    expect(await settings()).toMatchObject({ courierNetwork: "ON", courierCities: expect.arrayContaining(["rinopolis", "tres-lagoas"]) });

    // tudo no mundo de teste, com e-mail confirmado e sem endereço que exista
    const users = await db.user.findMany({ where: { email: { startsWith: "demo-moto-" } } });
    expect(users.every((u) => u.email.endsWith("@exemplo.invalid") && u.emailConfirmedAt)).toBe(true);
    expect(await db.store.count({ where: { slug: { startsWith: "demo-moto-" }, isTest: false } })).toBe(0);
    expect(await db.courierProfile.count({ where: { user: { email: { startsWith: "demo-moto-" } }, isTest: false } })).toBe(0);

    const [joao, caio, diego, wesley, marcos, thiago, renan] = await Promise.all(["joao", "caio", "diego", "wesley", "marcos", "thiago", "renan"].map(rider));
    expect([joao, caio, diego, wesley, marcos, thiago, renan].map((p) => p.status)).toEqual(["APPROVED", "APPROVED", "APPROVED", "APPROVED", "PENDING", "FIX", "PAUSED"]);
    const record = await courierRecord([joao.id, caio.id], now);
    expect(record.get(joao.id)).toMatchObject({ days: 11, stores: 2, noShows: 0 });
    expect(record.get(joao.id)!.reviewed).toBeGreaterThanOrEqual(3);
    expect(record.get(caio.id)).toMatchObject({ days: 0 });

    const [a, b, c] = await Promise.all(["demo-moto-pizzaria", "demo-moto-lanches", "demo-moto-marmitaria"].map(shop));
    for (const s of [a, b, c]) expect((await storeCanHire(s.id, now)).ok).toBe(true);
    // sem o curso, e mesmo assim podem ser chamados: um em Rinópolis, outro em Três Lagoas
    const listed = async (id: string) => (await storeRiders(id, now)).groups.flatMap((g) => g.riders);
    for (const [s, p] of [[a, diego], [c, wesley]] as const) {
      expect(p.items).toMatchObject({ course: "NO" });
      const card = (await listed(s.id)).find((r) => r.id === p.id)!;
      expect(card.missing).toContain("course");
    }

    const job = await db.courierJob.findFirstOrThrow({ where: { storeId: a.id, kind: "OPEN" } });
    const { candidates } = (await storeJobView(a.id, job.id, now))!;
    expect(candidates).toHaveLength(3);
    expect(candidates.filter((x) => x.countered)).toHaveLength(1);
    expect(await db.courierDeal.count({ where: { storeId: { in: [a.id, c.id] }, status: "PROPOSED", waitingFor: "COURIER", expiresAt: { gt: now } } })).toBe(2);

    const board = await storeToday(a.id, now);
    expect(board.today.map((d) => [d.courierName, d.stage]).sort()).toEqual([["Caio", "ARRIVED"], ["João", "WORKING"]]);
    expect(board.pending.find((d) => d.courierName === "Diego")).toMatchObject({ stage: "SETTLE", settle: { by: "STORE", agreed: false } });
    expect(board.pending.find((d) => d.courierName === "João")).toMatchObject({ stage: "PAY", pay: { paidAt: expect.any(String), receivedAt: null } });
    expect((await deskDays(a.id, now)).map((d) => [d.name, d.arrived, d.ok]).sort()).toEqual([["Caio", true, false], ["João", true, true]]);
    const today = board.today.find((d) => d.stage === "WORKING")!;
    const { staffId } = await db.courierDay.findUniqueOrThrow({ where: { id: today.id } });
    expect(await db.order.count({ where: { courierId: staffId, status: { in: ["ACCEPTED", "READY"] } } })).toBe(2);

    const other = await storeToday(b.id, now);
    expect(other.pending.find((d) => d.unpaid)).toMatchObject({ courierName: "Diego", unpaid: { reply: null } });
    expect(await db.courierDay.count({ where: { profileId: joao.id, deal: { storeId: b.id }, noShowReply: "CAME" } })).toBe(1);

    const queue = await adminQueue(now);
    expect(queue.stores.map((x) => x.slug)).toContain("demo-moto-acai");
    // na fila, e com o motivo de o agente ter deixado para uma pessoa
    expect(queue.toCheck.find((x) => x.profileId === marcos.id)).toMatchObject({ why: "TAMPER" });
    // Caio entrou pelo agente e dá para desfazer; o João foi uma pessoa que aprovou
    const [byAgent, byPerson] = await Promise.all([caio, joao].map((p) => adminCourier(p.id, now)));
    expect([byAgent!.canUndo, byPerson!.canUndo]).toEqual([true, false]);
    // a data do selo é a da entrada, não a de quando a demonstração foi criada
    expect(now.getTime() - caio.checkedAt!.getTime()).toBeGreaterThan(3.5 * 86_400_000);
    // Thiago recebeu a correção do agente, pode pedir uma pessoa, e só a CNH caiu
    expect(await canAskPerson(thiago.id)).toBe(true);
    expect(thiago.statusReason).toBe("A foto da CNH está escura. Mande outra, inteira e nítida.");
    expect((await db.courierFile.findMany({ where: { profileId: thiago.id } })).map((f) => f.kind)).not.toContain("CNH");
    expect(await db.courierCase.count({ where: { profileId: renan.id, kind: "IDENTITY", status: { not: "CLOSED" } } })).toBe(1);
  }, 120_000);

  it("rodar de novo não repete nada", async () => {
    const counts = await tableCounts(db);
    expect(await createDemo({ password: newPassword() })).toBe("exists");
    expect(await tableCounts(db)).toEqual(counts);
  }, 60_000);

  it("se parou no meio, começa do zero em vez de completar por cima", async () => {
    const counts = await tableCounts(db);
    const mark = await db.courierEvent.findFirstOrThrow({ where: { kind: DEMO_EVENT } });
    await db.courierEvent.update({ where: { id: mark.id }, data: { data: { ...(mark.data as object), done: false } } });
    expect(await createDemo({ password: "senha-de-teste-123" })).toBe("created");
    expect(await tableCounts(db)).toEqual(counts);
  }, 120_000);

  it("apagar devolve a contagem de todas as tabelas, as configurações e não toca nos vizinhos", async () => {
    const gone = await removeDemo();
    expect(gone.Store).toBeGreaterThanOrEqual(3);
    expect(gone.CourierDeal).toBeGreaterThan(0);
    expect(await tableCounts(db)).toEqual(before);
    expect(await settings()).toEqual(savedSettings);
    expect(await readNeighbour(...ids)).toEqual(neighbour);
    // apagar de novo não acha nada
    expect(await removeDemo()).toEqual({});
  }, 60_000);

  // as horas de hoje saem do relógio: na virada do dia também precisa funcionar (horas de Rinópolis)
  it.each([["21h", "T00:00:00Z", ["das 18h às 0h", "das 21h às 0h"]], ["23h50", "T02:50:00Z", ["das 18h às 0h", "das 21h às 0h"]], ["0h10", "T03:10:00Z", null]])("cria também às %s", async (_hora, utc, hours) => {
    const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${day}${utc}`) });
    try {
      expect(await createDemo({ password: "senha-de-teste-123" })).toBe("created");
      const { today } = await storeToday((await shop("demo-moto-pizzaria")).id, new Date());
      expect(today.map((d) => [d.courierName, d.stage]).sort()).toEqual([["Caio", "ARRIVED"], ["João", "WORKING"]]);
      // à noite as horas são fixas: ninguém vira a madrugada
      if (hours) expect(today.map((d) => d.when.split(", ").at(-1)).sort()).toEqual(hours);
      await removeDemo();
      expect(await tableCounts(db)).toEqual(before);
    } finally {
      vi.useRealTimers();
    }
  }, 60_000);

  it("os dois passam pela trava antes de mexer no banco", async () => {
    guard.refuse = true;
    const calls = guard.calls;
    await expect(createDemo({ password: "senha-de-teste-123" })).rejects.toThrow("Parado");
    await expect(removeDemo()).rejects.toThrow("Parado");
    expect(guard.calls).toBe(calls + 2);
    expect(await tableCounts(db)).toEqual(before);
  });
});
