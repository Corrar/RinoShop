/** Rede de motoboys: dois fechamentos ao mesmo tempo, com transações de verdade no banco. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/dates";
import type { NetworkEvent } from "@/lib/courier/types";
import { after, dayKey, dealWorld, form, HOUR, key, MIN, MISSING, must, NOW, refused, signBy } from "./courier-deal-kit";

const said: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void said.push(e) }));
vi.mock("@/lib/courier/queue", () => ({ queueDay: async () => true }));
vi.mock("@/lib/courier/day", () => ({ storeUnpaidLock: async () => null }));

const { acceptDeal, applyToJob, closeJob, publishJob, sendInvite, undoDeal, withdrawDeal } = await import("@/lib/courier/deal");
const w = dealWorld(`moto-race-${randomUUID().slice(0, 8)}`);
type Rider = Awaited<ReturnType<typeof w.rider>>;
type Shop = Awaited<ReturnType<typeof w.store>>;

beforeAll(() => w.network());
beforeEach(() => void (said.length = 0));
afterAll(() => w.clean());

const start = (n = 2) => new Date(dayStart(dayKey(n)).getTime() + 18 * HOUR).toISOString();
const job = async (s: Shop, more: Record<string, unknown> = {}) => must(await publishJob(s.store.id, form(more), key(), NOW));
const apply = async (r: Rider, code: string, starts = [start()]) => must(await applyToJob(r.profile.id, code, { starts }, signBy(r.user.id), key(), NOW)).dealId;
const invite = async (s: Shop, r: Rider, more: Record<string, unknown> = {}) => must(await sendInvite(s.store.id, r.profile.id, form({ missingAck: MISSING, ...more }), signBy(s.owner.id), key(), NOW)).dealId;
const accept = async (side: "STORE" | "COURIER", userId: string, dealId: string) => {
  const d = await db.courierDeal.findUniqueOrThrow({ where: { id: dealId } });
  const now = after(MIN);
  return () => acceptDeal({ dealId, side, version: d.version, termsHash: d.termsHash, missingAck: [...MISSING] }, signBy(userId, now), now);
};
/** solta todos juntos e devolve os códigos: "ok" ou o motivo */
const together = async (list: (() => Promise<{ ok: boolean; code?: string }>)[]) => (await Promise.all(list.map((f) => f()))).map((r) => (r.ok ? "ok" : refused(r).code));

describe("ao mesmo tempo", () => {
  it("o último lugar é de um só, com vários candidatos", async () => {
    for (let round = 0; round < 3; round++) {
      const s = await w.store();
      const j = await job(s, { slots: "2" });
      const riders = await Promise.all(Array.from({ length: 5 }, () => w.rider()));
      const ids = await Promise.all(riders.map((r) => apply(r, j.code)));
      const out = await together(await Promise.all(ids.map((id) => accept("STORE", s.owner.id, id))));
      expect(out.sort()).toEqual(["FULL", "FULL", "FULL", "ok", "ok"]);
      expect(await db.courierDay.count({ where: { deal: { jobId: j.jobId }, cancelledAt: null } })).toBe(2);
      expect((await db.courierDeal.groupBy({ by: ["status"], where: { jobId: j.jobId }, _count: true, orderBy: { status: "asc" } })).map((g) => [g.status, g._count])).toEqual([["ACCEPTED", 2], ["NOT_CHOSEN", 3]]);
    }
  });

  it("o mesmo motoboy em duas lojas, com horários que se cruzam: um contrato", async () => {
    for (let round = 0; round < 5; round++) {
      const r = await w.rider();
      const [a, b] = [await w.store(), await w.store()];
      const da = await apply(r, (await job(a)).code);
      const jb = await job(b, { from: "20:00", to: "01:00" });
      const db2 = await apply(r, jb.code, [new Date(Date.parse(start()) + 2 * HOUR).toISOString()]);
      said.length = 0;
      const out = await together([await accept("STORE", a.owner.id, da), await accept("STORE", b.owner.id, db2)]);
      expect(out.sort()).toEqual(["BUSY", "ok"]);
      expect(await db.courierDay.count({ where: { profileId: r.profile.id } })).toBe(1);
      expect(await db.courierSignature.count({ where: { deal: { profileId: r.profile.id }, side: "STORE" } })).toBe(1);
      expect(said.map((e) => e.kind)).toEqual(["CLOSED"]);
    }
  });

  it("ele aceita um convite enquanto outra loja o escolhe na vaga", async () => {
    const r = await w.rider();
    const [a, b] = [await w.store(), await w.store()];
    const da = await apply(r, (await job(a)).code);
    const di = await invite(b, r);
    const out = await together([await accept("STORE", a.owner.id, da), await accept("COURIER", r.user.id, di)]);
    expect(out.sort()).toEqual(["BUSY", "ok"]);
  });

  it("os dois tocam no mesmo contrato, um para fechar e outro para retirar: vale um dos dois", async () => {
    for (let round = 0; round < 5; round++) {
      const s = await w.store();
      const r = await w.rider();
      const id = await apply(r, (await job(s)).code);
      const [closed, gone] = await Promise.all([(await accept("STORE", s.owner.id, id))(), withdrawDeal(id, "COURIER", after(MIN))]);
      expect(closed.ok).toBe(!gone.ok);
      expect((await db.courierDeal.findUniqueOrThrow({ where: { id } })).status).toBe(closed.ok ? "ACCEPTED" : "WITHDRAWN");
      expect(await db.courierDay.count({ where: { dealId: id } })).toBe(closed.ok ? 1 : 0);
    }
  });

  it("muitos motoboys em muitas vagas, tudo junto: ninguém trava ninguém e nada fica dobrado", async () => {
    const shops = await Promise.all(Array.from({ length: 4 }, () => w.store()));
    const riders = await Promise.all(Array.from({ length: 5 }, () => w.rider()));
    const list = await Promise.all(shops.map(async (s) => ({ s, j: await job(s) })));
    const ids: { s: Shop; id: string }[] = [];
    for (const { s, j } of list) for (const r of riders) ids.push({ s, id: await apply(r, j.code) });
    const all = await Promise.all(ids.map(({ s, id }) => accept("STORE", s.owner.id, id)));
    const out = await together([...all, ...all, () => closeJob(list[0].s.store.id, list[0].j.jobId, after(MIN))]);
    expect(out.filter((x) => !["ok", "FULL", "BUSY"].includes(x!))).toEqual([]);
    const days = await db.courierDay.findMany({ where: { deal: { jobId: { in: list.map((x) => x.j.jobId) } }, cancelledAt: null }, select: { profileId: true, deal: { select: { jobId: true } } } });
    // cada vaga tem um lugar e cada pessoa, um horário
    expect(new Set(days.map((d) => d.profileId)).size).toBe(days.length);
    expect(new Set(days.map((d) => d.deal.jobId)).size).toBe(days.length);
    expect(days.length).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it("desfazer dos dois lados juntos: um registro e um aviso", async () => {
    const s = await w.store();
    const r = await w.rider();
    const id = await invite(s, r);
    must(await (await accept("COURIER", r.user.id, id))());
    said.length = 0;
    expect((await Promise.all([undoDeal(id, "STORE", after(2 * MIN)), undoDeal(id, "COURIER", after(2 * MIN))])).map((x) => x.ok)).toEqual([true, true]);
    expect(said).toEqual([{ kind: "UNDONE", dealId: id }]);
  });

  it("se a trava falhasse, a recusa do banco por horário dobrado vira o mesmo recado", async () => {
    const s = await w.store();
    const r = await w.rider();
    const id = await apply(r, (await job(s)).code);
    const fn = `moto_teste_${randomUUID().slice(0, 8)}`;
    await db.$executeRawUnsafe(`CREATE FUNCTION ${fn}() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'conflicting key value violates exclusion constraint "CourierDay_no_overlap"' USING ERRCODE = '23P01'; END $$ LANGUAGE plpgsql`);
    await db.$executeRawUnsafe(`CREATE TRIGGER ${fn} BEFORE INSERT ON "CourierDay" FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    try {
      expect(refused(await (await accept("STORE", s.owner.id, id))()).code).toBe("BUSY");
    } finally {
      await db.$executeRawUnsafe(`DROP TRIGGER ${fn} ON "CourierDay"`);
      await db.$executeRawUnsafe(`DROP FUNCTION ${fn}()`);
    }
    expect(await db.courierDeal.findUniqueOrThrow({ where: { id }, include: { signatures: true } })).toMatchObject({ status: "PROPOSED", signatures: [{ side: "COURIER" }] });
  });
});
