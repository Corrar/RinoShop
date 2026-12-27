/** Rede de motoboys: publicar vaga, chamar agora, encerrar e se candidatar. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/dates";
import type { NetworkEvent } from "@/lib/courier/types";
import { after, DAY, dayKey, dealWorld, form, HOUR, key, MIN, must, NOW, refused, signBy, storeBike } from "./courier-deal-kit";

const said: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void said.push(e) }));
vi.mock("@/lib/courier/queue", () => ({ queueDay: async () => true }));
vi.mock("@/lib/courier/day", () => ({ storeUnpaidLock: async () => null }));

const { applyToJob, closeJob, publishJob, withdrawDeal } = await import("@/lib/courier/deal");
const w = dealWorld(`moto-jobs-${randomUUID().slice(0, 8)}`);

beforeEach(async () => {
  said.length = 0;
  await w.network();
});
afterAll(() => w.clean());

const jobs = (storeId: string) => db.courierJob.count({ where: { storeId } });
const deals = (jobId: string) => db.courierDeal.findMany({ where: { jobId }, orderBy: [{ createdAt: "asc" }, { id: "asc" }], include: { signatures: true } });

describe("publicar", () => {
  it("cria uma vaga só, com o link curto, e avisa uma vez", async () => {
    const { store } = await w.store();
    const k = key();
    const a = must(await publishJob(store.id, form({ slots: "2" }), k, NOW));
    expect(a.code).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
    const again = must(await publishJob(store.id, form({ slots: "2" }), k, after(MIN)));
    expect([again.jobId, again.code]).toEqual([a.jobId, a.code]);
    expect(said).toEqual([{ kind: "JOB_OPEN", jobId: a.jobId }]);
    const job = await db.courierJob.findUniqueOrThrow({ where: { id: a.jobId } });
    expect(job).toMatchObject({ kind: "OPEN", slots: 2, closedAt: null, terms: { dailyCents: 8000, perCents: 600, days: [{}] } });
    expect(job.firstAt).toEqual(new Date(dayStart(dayKey(2)).getTime() + 18 * HOUR));
    expect(job.lastAt).toEqual(new Date(dayStart(dayKey(2)).getTime() + 23 * HOUR));
  });

  it("dois toques ao mesmo tempo dão uma vaga; a mesma chave em outra loja é outra vaga", async () => {
    const { store } = await w.store();
    const other = await w.store();
    const k = key();
    const [a, b] = await Promise.all([publishJob(store.id, form(), k, NOW), publishJob(store.id, form(), k, NOW)]);
    expect(must(a).jobId).toBe(must(b).jobId);
    expect(said).toHaveLength(1);
    expect(must(await publishJob(other.store.id, form(), k, NOW)).jobId).not.toBe(must(a).jobId);
  });

  it("formulário errado volta com o campo, e nada é gravado", async () => {
    const { store } = await w.store();
    for (const [more, field] of [
      [{ daily: "8000" }, "daily"], [{ per: "" }, "per"], [{ days: [] }, "days"], [{ days: ["2020-01-01"] }, "days"], [{ days: [dayKey(31)] }, "days"], [{ to: "19:00" }, "to"],
      [{ note: "bônus por entrega" }, "note"], [{ bike: "STORE" }, "storePlate"], [{ slots: "6" }, "slots"],
    ] as const) {
      const r = await publishJob(store.id, form(more), key(), NOW);
      expect(r.ok, field).toBe(false);
      expect(!r.ok && r.errors?.[field]?.[0], field).toBeTruthy();
    }
    expect((await publishJob(store.id, null, key(), NOW)).ok).toBe(false);
    expect((await publishJob(store.id, form(), "", NOW)).ok).toBe(false);
    expect(await jobs(store.id)).toBe(0);
    expect(said).toEqual([]);
  });

  it("loja que não pode contratar não publica", async () => {
    const { store } = await w.store({}, { allowedAt: null });
    expect(refused(await publishJob(store.id, form(), key(), NOW))).toEqual({ code: "NOT_ALLOWED", message: "Pedido enviado. A gente avisa quando liberar." });
    const ok = await w.store();
    await w.network("OFF");
    expect(refused(await publishJob(ok.store.id, form(), key(), NOW)).code).toBe("NOT_ALLOWED");
    expect(await jobs(ok.store.id)).toBe(0);
  });

  it("até 10 vagas abertas; a que venceu ou foi encerrada não conta", async () => {
    const { store } = await w.store();
    const first = must(await publishJob(store.id, form(), key(), NOW));
    for (let i = 0; i < 9; i++) must(await publishJob(store.id, form({ days: [dayKey(4)] }), key(), after(MIN)));
    expect(refused(await publishJob(store.id, form(), key(), after(HOUR)))).toMatchObject({ code: "LIMIT", message: expect.stringContaining("10 vagas abertas") });
    must(await closeJob(store.id, first.jobId, after(HOUR)));
    must(await publishJob(store.id, form(), key(), after(HOUR)));
    expect(refused(await publishJob(store.id, form(), key(), after(HOUR))).code).toBe("LIMIT");
    // 3 dias depois as primeiras saíram do ar sozinhas
    must(await publishJob(store.id, form({ days: [dayKey(6)] }), key(), after(3 * DAY + 2 * MIN)));
  });
});

describe("chamar agora", () => {
  const at = (hour: number, days = 0) => new Date(dayStart(dayKey(days)).getTime() + hour * HOUR);
  const urgent = (from: string, to: string, days = 0) => form({ kind: "URGENT", days: [dayKey(days)], from, to });

  it("começa em até 3 horas; das 22h às 8h, em até 2", async () => {
    const { store } = await w.store();
    must(await publishJob(store.id, urgent("13:00", "18:00"), key(), at(10)));
    expect(refused(await publishJob(store.id, urgent("13:30", "18:00"), key(), at(10))).message).toContain("3 horas");
    expect(refused(await publishJob(store.id, urgent("08:30", "12:00", 1), key(), at(6, 1))).message).toContain("2 horas");
    must(await publishJob(store.id, urgent("08:00", "12:00", 1), key(), at(6, 1)));
    expect(await jobs(store.id)).toBe(2);
  });

  it("no máximo 3 por dia, mesmo encerrando", async () => {
    const { store } = await w.store();
    for (let i = 0; i < 3; i++) must(await closeJob(store.id, must(await publishJob(store.id, urgent("12:00", "18:00"), key(), at(10))).jobId, at(10)));
    expect(refused(await publishJob(store.id, urgent("13:00", "18:00"), key(), at(11)))).toMatchObject({ code: "LIMIT", message: expect.stringContaining("3 chamados") });
    must(await publishJob(store.id, urgent("12:00", "18:00", 1), key(), at(10, 1)));
  });

  it("vale 30 minutos", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { code } = must(await publishJob(store.id, urgent("12:00", "18:00"), key(), at(10)));
    const start = at(12).toISOString();
    expect(refused(await applyToJob(profile.id, code, { starts: [start] }, signBy(user.id, at(10.5)), key(), at(10.5))).code).toBe("EXPIRED");
    const ok = must(await applyToJob(profile.id, code, { starts: [start] }, signBy(user.id, at(10.4)), key(), at(10.4)));
    const d = await db.courierDeal.findUniqueOrThrow({ where: { id: ok.dealId } });
    expect(d.expiresAt).toEqual(new Date(at(10.4).getTime() + 30 * MIN));
  });
});

describe("candidatura", () => {
  const start = (n: number) => new Date(dayStart(dayKey(n)).getTime() + 18 * HOUR).toISOString();

  it("aceita primeiro: proposta com os dias, a moto e a assinatura dele; repetir o toque não muda nada", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form({ days: [dayKey(2), dayKey(3)] }), key(), NOW));
    said.length = 0;
    const k = key();
    const [a, b] = await Promise.all([1, 2].map(() => applyToJob(profile.id, code, { starts: [start(3)] }, signBy(user.id), k, NOW)));
    expect(must(a).dealId).toBe(must(b).dealId);
    expect(said).toEqual([{ kind: "APPLIED", dealId: must(a).dealId }]);
    const [d, ...rest] = await deals(jobId);
    expect(rest).toEqual([]);
    expect(d).toMatchObject({ status: "PROPOSED", waitingFor: "STORE", version: 1, countered: false, storeName: "Pizzaria X", courierName: "João", profileId: profile.id, storeId: store.id });
    expect((d.terms as { days: unknown[] }).days).toEqual([{ start: start(3), end: new Date(Date.parse(start(3)) + 5 * HOUR).toISOString() }]);
    expect(d.signatures).toEqual([expect.objectContaining({ side: "COURIER", version: 1, termsHash: d.termsHash, userId: user.id, confirmedBy: "EMAIL_CODE", tz: "America/Sao_Paulo", readAt: NOW, acceptedAt: NOW })]);
    // nome, CPF, IP e aparelho só cifrados
    expect(JSON.stringify(d)).not.toMatch(/52998224725|João Pereira|203\.0\.113|Celular de teste/);
  });

  it("outro valor é a versão 1 com os números dele, uma vez só", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form(), key(), NOW));
    expect(refused(await applyToJob(profile.id, code, { starts: [start(2)], other: { perCents: 100 } }, signBy(user.id), key(), NOW)).message).toContain("R$ 2 a R$ 50");
    expect((await applyToJob(profile.id, code, { starts: [start(2)], other: { perCents: 700.5 } }, signBy(user.id), key(), NOW)).ok).toBe(false);
    must(await applyToJob(profile.id, code, { starts: [start(2)], other: { perCents: 700 } }, signBy(user.id), key(), NOW));
    const [d] = await deals(jobId);
    expect(d).toMatchObject({ version: 1, countered: true, terms: { dailyCents: 8000, perCents: 700 } });
  });

  it("o mesmo valor não conta como outro; valor que a forma de pagar não usa é recusado", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const daily = must(await publishJob(store.id, form({ pay: "DAILY" }), key(), NOW));
    expect((await applyToJob(profile.id, daily.code, { starts: [start(2)], other: { perCents: 700 } }, signBy(user.id), key(), NOW)).ok).toBe(false);
    must(await applyToJob(profile.id, daily.code, { starts: [start(2)], other: { dailyCents: 8000 } }, signBy(user.id), key(), NOW));
    expect((await deals(daily.jobId))[0].countered).toBe(false);
  });

  it("em Tanto faz ele escolhe a moto, e a proposta sai com uma só", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form({ ...storeBike, bike: "ANY", fuel: "STORE", fuelHelp: "15" }), key(), NOW));
    const apply = (bike?: "COURIER" | "STORE") => applyToJob(profile.id, code, { starts: [start(2)], bike }, signBy(user.id), key(), NOW);
    expect(refused(await apply()).message).toContain("moto");
    must(await apply("STORE"));
    const [d] = await deals(jobId);
    expect(d.terms).toMatchObject({ bike: "STORE", fuel: "STORE", fuelCents: null, storeBike: { plate: "XYZ9A87" } });
    must(await withdrawDeal(d.id, "COURIER", NOW));
    must(await apply("COURIER"));
    expect((await deals(jobId))[1].terms).toMatchObject({ bike: "COURIER", fuelCents: 1500, storeBike: null });
  });

  it("quem não tem moto não pega vaga de moto própria", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider({ hasBike: false, plate: null, bikeModel: "" });
    const { code } = must(await publishJob(store.id, form(), key(), NOW));
    expect(refused(await applyToJob(profile.id, code, { starts: [start(2)] }, signBy(user.id), key(), NOW))).toMatchObject({ code: "NOT_ALLOWED", message: expect.stringContaining("moto") });
  });

  it("dia que não é da vaga, nenhum dia ou caixa desmarcada: recusado", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form(), key(), NOW));
    for (const starts of [[], [start(5)], [start(2), start(5)], ["amanhã"]]) expect((await applyToJob(profile.id, code, { starts }, signBy(user.id), key(), NOW)).ok).toBe(false);
    expect((await applyToJob(profile.id, code, { starts: [start(2)] }, { ...signBy(user.id), read: false as never }, key(), NOW)).ok).toBe(false);
    expect(await deals(jobId)).toEqual([]);
  });

  it("retirar e se candidatar de novo funciona; duas propostas vivas, não", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form(), key(), NOW));
    const apply = (now = NOW) => applyToJob(profile.id, code, { starts: [start(2)] }, signBy(user.id, now), key(), now);
    const first = must(await apply());
    expect(refused(await apply()).message).toContain("já se candidatou");
    must(await withdrawDeal(first.dealId, "COURIER", NOW));
    must(await withdrawDeal(first.dealId, "COURIER", NOW));
    const second = must(await apply());
    expect(second.dealId).not.toBe(first.dealId);
    expect((await deals(jobId)).map((d) => d.status)).toEqual(["WITHDRAWN", "PROPOSED"]);
  });

  it("proposta vencida não prende o lugar da nova", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form(), key(), NOW));
    const first = must(await applyToJob(profile.id, code, { starts: [start(2)] }, signBy(user.id), key(), NOW));
    await db.courierDeal.update({ where: { id: first.dealId }, data: { expiresAt: after(HOUR) } });
    must(await applyToJob(profile.id, code, { starts: [start(2)] }, signBy(user.id, after(HOUR)), key(), after(HOUR)));
    expect((await deals(jobId)).map((d) => d.status)).toEqual(["WITHDRAWN", "PROPOSED"]);
  });

  it("vale até 3 dias e nunca depois do começo", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const soon = must(await publishJob(store.id, form(), key(), NOW));
    const a = must(await applyToJob(profile.id, soon.code, { starts: [start(2)] }, signBy(user.id), key(), NOW));
    expect((await db.courierDeal.findUniqueOrThrow({ where: { id: a.dealId } })).expiresAt.toISOString()).toBe(start(2));
    const late = must(await publishJob(store.id, form({ days: [dayKey(9)] }), key(), NOW));
    const b = must(await applyToJob(profile.id, late.code, { starts: [start(9)] }, signBy(user.id), key(), NOW));
    expect((await db.courierDeal.findUniqueOrThrow({ where: { id: b.dealId } })).expiresAt).toEqual(after(3 * DAY));
    const other = await w.rider();
    expect(refused(await applyToJob(other.profile.id, late.code, { starts: [start(9)] }, signBy(other.user.id, after(3 * DAY)), key(), after(3 * DAY))).code).toBe("EXPIRED");
  });

  it("vaga encerrada, convite, código inventado, teste × real e quem se bloqueou: não abre", async () => {
    const { store, owner } = await w.store();
    const { user, profile } = await w.rider();
    const job = must(await publishJob(store.id, form(), key(), NOW));
    const apply = (p = profile.id, u = user.id, code = job.code) => applyToJob(p, code, { starts: [start(2)] }, signBy(u), key(), NOW);
    expect(refused(await apply(profile.id, user.id, "zzzzzzzz")).code).toBe("NOT_FOUND");
    // a assinatura precisa ser da conta deste cadastro
    expect((await apply(profile.id, owner.id)).ok).toBe(false);
    const real = await w.rider({ isTest: false });
    expect(refused(await apply(real.profile.id, real.user.id)).code).toBe("NOT_FOUND");
    for (const by of ["STORE", "COURIER"] as const) {
      const m = await w.rider();
      await db.courierMute.create({ data: { storeId: store.id, profileId: m.profile.id, by } });
      const r = refused(await apply(m.profile.id, m.user.id));
      // quem foi bloqueado pela loja não fica sabendo
      expect(r.message, by).toBe(by === "STORE" ? "Esta vaga não está mais aberta." : "Você marcou que não quer esta loja.");
    }
    const mine = await db.courierProfile.create({ data: { userId: owner.id, status: "APPROVED", publicName: "Maria", legalName: "Maria Souza", citySlug: "rinopolis", hasBike: true, bikeModel: "CG", plate: "ABC1D23", isTest: true, cnhExpires: new Date("2099-01-01") } });
    expect(refused(await apply(mine.id, owner.id)).code).toBe("NOT_ALLOWED");
    const team = await w.rider();
    await db.storeStaff.create({ data: { storeId: store.id, userId: team.user.id, role: "ATTENDANT", name: "Ana", joinedAt: NOW } });
    expect(refused(await apply(team.profile.id, team.user.id)).message).toContain("equipe");
    must(await closeJob(store.id, job.jobId, NOW));
    expect(refused(await apply()).code).toBe("EXPIRED");
    await db.courierJob.update({ where: { id: job.jobId }, data: { closedAt: null, kind: "INVITE" } });
    expect(refused(await apply()).code).toBe("NOT_FOUND");
    expect(await deals(job.jobId)).toEqual([]);
  });

  it("cadastro pausado, CNH que vence no meio e e-mail sem confirmar: não se candidata", async () => {
    const { store } = await w.store();
    const { code, jobId } = must(await publishJob(store.id, form({ days: [dayKey(2), dayKey(4)] }), key(), NOW));
    const apply = (r: { user: { id: string }; profile: { id: string } }, starts: string[]) => applyToJob(r.profile.id, code, { starts }, signBy(r.user.id), key(), NOW);
    expect(refused(await apply(await w.rider({ status: "PAUSED", statusUntil: after(HOUR), statusReason: "Furto ou golpe" }), [start(2)])).code).toBe("NOT_ALLOWED");
    const cnh = await w.rider({ cnhExpires: new Date(`${dayKey(3)}T00:00:00Z`) });
    expect(refused(await apply(cnh, [start(2), start(4)])).message).toContain("CNH");
    must(await apply(cnh, [start(2)]));
    const unsure = await w.rider();
    await db.user.update({ where: { id: unsure.user.id }, data: { emailConfirmedAt: null } });
    expect(refused(await apply(unsure, [start(2)])).message).toContain("e-mail");
    expect(await deals(jobId)).toHaveLength(1);
  });

  it("30 candidaturas por dia", async () => {
    const { store } = await w.store();
    const { user, profile } = await w.rider();
    const { code } = must(await publishJob(store.id, form(), key(), NOW));
    const apply = (now: Date) => applyToJob(profile.id, code, { starts: [start(2)] }, signBy(user.id, now), key(), now);
    for (let i = 0; i < 30; i++) must(await withdrawDeal(must(await apply(NOW)).dealId, "COURIER", NOW));
    expect(refused(await apply(after(HOUR))).code).toBe("LIMIT");
    must(await apply(after(DAY)));
  });
});

describe("encerrar", () => {
  it("quem esperava resposta sai como não escolhido; outra loja não encerra", async () => {
    const { store } = await w.store();
    const other = await w.store();
    const { user, profile } = await w.rider();
    const { jobId, code } = must(await publishJob(store.id, form(), key(), NOW));
    must(await applyToJob(profile.id, code, { starts: [new Date(dayStart(dayKey(2)).getTime() + 18 * HOUR).toISOString()] }, signBy(user.id), key(), NOW));
    expect(refused(await closeJob(other.store.id, jobId, NOW)).code).toBe("NOT_FOUND");
    expect((await deals(jobId))[0].status).toBe("PROPOSED");
    must(await closeJob(store.id, jobId, after(MIN)));
    must(await closeJob(store.id, jobId, after(HOUR)));
    expect((await deals(jobId))[0].status).toBe("NOT_CHOSEN");
    expect((await db.courierJob.findUniqueOrThrow({ where: { id: jobId } })).closedAt).toEqual(after(MIN));
  });
});
