/** Prazos da seção 16 do desenho da rede de motoboys, um minuto antes e um depois, e a saída de quem exclui a conta. */
import { randomUUID } from "node:crypto";
import type { CourierFileKind } from "@prisma/client";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { DOCS_LATE } from "@/lib/courier/notify";
import { eraseCourier, purgeCourier } from "@/lib/courier/purge";
import { submitProfile } from "@/lib/courier/profile";
import { cpfHash, open, seal } from "@/lib/courier/secret";
import { REJECT_REASONS } from "@/lib/courier/rules";
import { courierWorld, CPF, CPF_2 } from "./courier-fixtures";
import { makeDay, makeDeal, makeJob, PROPOSAL } from "./courier-ops-kit";



const w = courierWorld(`moto-faxina-${randomUUID().slice(0, 8)}`);
const NOW = new Date("2031-06-15T12:00:00Z");
const MIN = 60_000;
const DAY = 86_400_000;
const NEW = { status: "PENDING", checkedAt: null } as const;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
/** o mesmo dia e hora, no calendário; `min`: minutos a mais de idade */
const months = (n: number, min: number) => {
  const d = new Date(NOW);
  d.setUTCMonth(d.getUTCMonth() - n);
  return new Date(d.getTime() - min * MIN);
};

afterAll(async () => {
  await db.courierBan.deleteMany({ where: { cpfHash: { in: [cpfHash(CPF), cpfHash(CPF_2)] } } });
  await w.clean();
  await db.$disconnect();
});

const file = (profileId: string, kind: CourierFileKind, createdAt: Date) =>
  db.courierFile.create({ data: { profileId, kind, type: "image/webp", size: 3, data: new Uint8Array([1, 2, 3]), createdAt } });
const kinds = async (profileId: string) => (await db.courierFile.findMany({ where: { profileId }, select: { kind: true }, orderBy: { kind: "asc" } })).map((f) => f.kind);
const profile = (id: string) => db.courierProfile.findUnique({ where: { id } });

describe("documentos: 4 dias", () => {
  const REF = seal("{}", "reference");

  it("quem espera conferência e perde os documentos volta para corrigir; um minuto antes, nada muda", async () => {
    const { profile: old } = await w.rider({ ...NEW, submittedAt: ago(4 * DAY), refSealed: REF });
    const { profile: fresh } = await w.rider({ ...NEW, submittedAt: ago(4 * DAY), refSealed: REF });
    for (const kind of ["CNH", "SELFIE", "PHOTO"] as const) {
      await file(old.id, kind, ago(4 * DAY + MIN));
      await file(fresh.id, kind, ago(4 * DAY - MIN));
    }
    const res = await purgeCourier(NOW);
    expect(res.failed).toBe(0);
    expect(res.files).toBeGreaterThanOrEqual(3);
    expect(await kinds(old.id)).toEqual([]);
    expect(await profile(old.id)).toMatchObject({ status: "FIX", statusReason: DOCS_LATE, submittedAt: null, refSealed: null });
    expect(await kinds(fresh.id)).toEqual(["CNH", "SELFIE", "PHOTO"]);
    expect(await profile(fresh.id)).toMatchObject({ status: "PENDING", refSealed: REF });
  });

  it("na rede: a foto fica; CNH e foto novas que ninguém conferiu saem, e a pessoa continua no ar", async () => {
    const { profile: p } = await w.rider({ submittedAt: ago(5 * DAY) });
    await file(p.id, "PHOTO", ago(300 * DAY));
    await file(p.id, "PHOTO_NEW", ago(4 * DAY + MIN));
    await file(p.id, "CNH", ago(4 * DAY + MIN));
    await purgeCourier(NOW);
    expect(await kinds(p.id)).toEqual(["PHOTO"]);
    expect(await profile(p.id)).toMatchObject({ status: "APPROVED", submittedAt: null, statusReason: DOCS_LATE });
  });

  it("na rede, com arquivo mais novo ainda na fila: só o velho sai", async () => {
    const { profile: p } = await w.rider({ submittedAt: ago(5 * DAY) });
    await file(p.id, "CNH", ago(4 * DAY + MIN));
    await file(p.id, "PHOTO_NEW", ago(DAY));
    await purgeCourier(NOW);
    expect(await kinds(p.id)).toEqual(["PHOTO_NEW"]);
    expect((await profile(p.id))?.submittedAt).toEqual(ago(5 * DAY));
  });

  it("pausado: o motivo da pausa não é trocado", async () => {
    const { profile: p } = await w.rider({ status: "PAUSED", statusReason: "Em análise", submittedAt: ago(5 * DAY) });
    await file(p.id, "CNH", ago(4 * DAY + MIN));
    await purgeCourier(NOW);
    expect(await profile(p.id)).toMatchObject({ status: "PAUSED", statusReason: "Em análise", submittedAt: null });
  });

  it("rascunho parado: arquivos, foto e referência saem, e os 30 dias do rascunho não recomeçam", async () => {
    const at = ago(4 * DAY + MIN);
    const { profile: p } = await w.rider({ status: "DRAFT", checkedAt: null, refSealed: REF, updatedAt: at });
    const { profile: keep } = await w.rider({ status: "DRAFT", checkedAt: null, refSealed: REF, updatedAt: ago(4 * DAY - MIN) });
    await file(p.id, "CNH", at);
    await file(p.id, "PHOTO", at);
    await purgeCourier(NOW);
    expect(await kinds(p.id)).toEqual([]);
    expect(await profile(p.id)).toMatchObject({ status: "DRAFT", refSealed: null, updatedAt: at });
    expect((await profile(keep.id))?.refSealed).toBe(REF);
  });
});

describe("cadastros", () => {
  it("rascunho: 30 dias", async () => {
    const [old, fresh] = await Promise.all([ago(30 * DAY + MIN), ago(30 * DAY - MIN)].map((updatedAt) => w.rider({ status: "DRAFT", checkedAt: null, updatedAt })));
    await purgeCourier(NOW);
    expect(await profile(old.profile.id)).toBeNull();
    expect(await profile(fresh.profile.id)).not.toBeNull();
    // só o cadastro sai: a conta continua
    expect(await db.user.count({ where: { id: old.user.id } })).toBe(1);
  });

  it("recusado: 6 meses, menos com caso aberto; quem está na rede não sai", async () => {
    const at = months(6, 1);
    const [old, disputed, fixing, member] = [
      await w.rider({ status: "REJECTED", checkedAt: null, updatedAt: at }),
      await w.rider({ status: "REJECTED", checkedAt: null, updatedAt: at }),
      await w.rider({ status: "FIX", checkedAt: null, updatedAt: at }),
      await w.rider({ updatedAt: at }),
    ];
    const fresh = await w.rider({ status: "REJECTED", checkedAt: null, updatedAt: months(6, -1) });
    await db.courierCase.create({ data: { kind: "APPEAL", target: "COURIER", profileId: disputed.profile.id, reason: "OTHER" } });
    await purgeCourier(NOW);
    expect(await Promise.all([old, disputed, fixing, member, fresh].map(async (r) => (await profile(r.profile.id)) !== null))).toEqual([false, true, false, true, true]);
  });
});

describe("vaga, proposta e contrato", () => {
  it("vaga e proposta sem contrato: 90 dias; vaga que ainda vai acontecer fica", async () => {
    const { store } = await w.store();
    const { profile: p } = await w.rider();
    const past = (createdAt: Date) => ({ createdAt, closedAt: null });
    const old = await makeJob(store.id, ago(80 * DAY), "OPEN", past(ago(90 * DAY + MIN)));
    const fresh = await makeJob(store.id, ago(80 * DAY), "OPEN", past(ago(90 * DAY - MIN)));
    const future = await makeJob(store.id, new Date(NOW.getTime() + DAY), "OPEN", past(ago(90 * DAY + MIN)));
    const signed = await makeJob(store.id, ago(80 * DAY), "OPEN", past(ago(90 * DAY + MIN)));
    const a = await makeDeal(store.id, p.id, ago(80 * DAY), { ...PROPOSAL, status: "DECLINED", jobId: old.id, createdAt: ago(90 * DAY + MIN) });
    const b = await makeDeal(store.id, p.id, ago(80 * DAY), { ...PROPOSAL, status: "DECLINED", createdAt: ago(90 * DAY - MIN) });
    const c = await makeDeal(store.id, p.id, ago(80 * DAY), { status: "DONE", jobId: signed.id, createdAt: ago(90 * DAY + MIN), acceptedAt: ago(90 * DAY) });
    await purgeCourier(NOW);
    const jobs = (await db.courierJob.findMany({ where: { storeId: store.id }, select: { id: true } })).map((j) => j.id).sort();
    expect(jobs).toEqual([fresh.id, future.id, signed.id].sort());
    const deals = (await db.courierDeal.findMany({ where: { storeId: store.id }, select: { id: true } })).map((d) => d.id).sort();
    expect(deals).toEqual([b.id, c.id].sort());
    expect(a.jobId).toBe(old.id);
  });

  it("contrato, aceites e dias: 5 anos depois do último dia", async () => {
    const { store } = await w.store();
    const { profile: p } = await w.rider();
    const start = months(61, 0);
    let n = 0;
    const mk = async (lastDayAt: Date | null, acceptedAt = start) => {
      const d = await makeDeal(store.id, p.id, start, { status: "DONE", lastDayAt, acceptedAt });
      await makeDay(d, new Date(start.getTime() + n++ * DAY));
      await db.courierSignature.create({ data: { dealId: d.id, side: "STORE", version: 1, termsHash: "t", confirmedBy: "GOOGLE", readAt: start, acceptedAt: start, tz: "America/Sao_Paulo", evidenceSealed: "v1.x" } });
      return d;
    };
    const old = await mk(months(60, 1));
    const fresh = await mk(months(60, -1));
    // desfeito antes de ter dia: conta do aceite
    const noDay = await mk(null, months(60, 1));
    await purgeCourier(NOW);
    expect(await db.courierDeal.findMany({ where: { id: { in: [old.id, fresh.id, noDay.id] } }, select: { id: true } })).toEqual([{ id: fresh.id }]);
    expect(await db.courierDay.count({ where: { dealId: old.id } })).toBe(0);
    expect(await db.courierSignature.count({ where: { dealId: old.id } })).toBe(0);
  });
});

describe("casos, registros e CPF bloqueado", () => {
  it("caso: 2 anos depois de encerrado; aberto fica", async () => {
    const mk = (closedAt: Date | null) =>
      db.courierCase.create({ data: { kind: "REPORT", target: "STORE", reason: "OTHER", status: closedAt ? "CLOSED" : "OPEN", closedAt, createdAt: months(60, 0) } });
    const rows = [await mk(months(24, 1)), await mk(months(24, -1)), await mk(null)];
    await purgeCourier(NOW);
    const left = await db.courierCase.findMany({ where: { id: { in: rows.map((r) => r.id) } }, select: { id: true } });
    expect(left.map((c) => c.id).sort()).toEqual([rows[1].id, rows[2].id].sort());
    await db.courierCase.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
  });

  it("registro de quem abriu documento: 12 meses", async () => {
    const mk = (createdAt: Date) => db.courierEvent.create({ data: { kind: "FILE_OPEN", createdAt } });
    const [old, fresh] = [await mk(months(12, 1)), await mk(months(12, -1))];
    await purgeCourier(NOW);
    expect(await db.courierEvent.findMany({ where: { id: { in: [old.id, fresh.id] } }, select: { id: true } })).toEqual([{ id: fresh.id }]);
    await db.courierEvent.deleteMany({ where: { id: fresh.id } });
  });

  it("valores propostos, acerto, pedido de troca e contrato desfeito: ficam enquanto o contrato existe, e saem com ele", async () => {
    const { store } = await w.store();
    const { profile: p } = await w.rider();
    const kept = await makeDeal(store.id, p.id, months(13, 0), { status: "DONE", lastDayAt: months(13, 0) });
    const old = await makeDeal(store.id, p.id, months(61, 0), { status: "DONE", lastDayAt: months(61, 0) });
    const PROOF = ["DEAL_COUNTERED", "SETTLEMENT", "REPLACE_ASKED", "UNDONE", "SIGN_AGAIN"];
    const log = (dealId: string, kinds: string[], createdAt: Date) => db.courierEvent.createMany({ data: kinds.map((kind) => ({ kind, dealId, createdAt })) });
    await log(kept.id, [...PROOF, "CONTRACT_OPEN"], months(13, 0));
    await log(old.id, PROOF, months(61, 0));
    await purgeCourier(NOW);
    const left = await db.courierEvent.findMany({ where: { dealId: { in: [kept.id, old.id] } }, select: { dealId: true, kind: true } });
    expect(left.map((e) => [e.dealId, e.kind]).sort()).toEqual(PROOF.map((k) => [kept.id, k]).sort());
  });

  it("CPF bloqueado sai no fim do prazo; o de caso, quando ele encerra", async () => {
    const id = `sumiu-${randomUUID().slice(0, 8)}`;
    const ban = (cpf: string, reason: string, until: Date) => db.courierBan.create({ data: { cpfHash: cpfHash(cpf), reason, until } });
    await ban(CPF, "FRAUD", new Date(NOW.getTime() + MIN));
    await ban(CPF_2, `CASE:${id}`, new Date(NOW.getTime() + 80 * DAY));
    const c = await db.courierCase.create({ data: { kind: "IDENTITY", target: "COURIER", profileId: id, reason: "FAKE_ID", autoPaused: true } });
    const left = async () => (await db.courierBan.findMany({ where: { cpfHash: { in: [cpfHash(CPF), cpfHash(CPF_2)] } }, select: { reason: true }, orderBy: { reason: "desc" } })).map((b) => b.reason);
    await purgeCourier(NOW);
    expect(await left()).toEqual(["FRAUD", `CASE:${id}`]);
    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED", closedAt: NOW } });
    await purgeCourier(new Date(NOW.getTime() + MIN));
    expect(await left()).toEqual([]);
    await db.courierCase.delete({ where: { id: c.id } });
  });
});

it("uma parte que falha não segura as outras, e o registro não leva conteúdo", async () => {
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { profile: p } = await w.rider({ ...NEW, submittedAt: ago(5 * DAY) });
  await file(p.id, "CNH", ago(5 * DAY));
  const { profile: draft } = await w.rider({ status: "DRAFT", checkedAt: null, updatedAt: ago(31 * DAY) });
  const jam = vi.spyOn(db.courierEvent, "deleteMany").mockRejectedValueOnce(new Error("conteúdo da linha 52998224725"));
  const res = await purgeCourier(NOW);
  expect(res.failed).toBe(1);
  expect(await kinds(p.id)).toEqual([]);
  expect(await profile(draft.id)).toBeNull();
  expect(JSON.stringify(log.mock.calls)).not.toContain("52998224725");
  jam.mockRestore();
  log.mockRestore();
});

describe("eraseCourier", () => {
  const erase = (userId: string, now = NOW) => db.$transaction((tx) => eraseCourier(tx, userId, now));
  const start = new Date(NOW.getTime() + 3 * DAY);
  const sealed = { cpfHash: cpfHash(CPF), cpfSealed: seal(CPF, "cpf") };

  it("dias futuros cancelados, perfil e arquivos fora, nome trocado, contrato continua abrindo", async () => {
    const { store } = await w.store();
    const { user, profile: p } = await w.rider(sealed);
    await db.user.update({ where: { id: user.id }, data: { emailConfirmedAt: NOW } });
    await file(p.id, "PHOTO", NOW);
    const deal = await makeDeal(store.id, p.id, start, { contractSealed: seal("texto do contrato", "contract") });
    const day = await makeDay(deal, start);
    const done = await makeDay(deal, ago(10 * DAY), { endedAt: ago(10 * DAY) });
    const offer = await makeDeal(store.id, p.id, start, PROPOSAL);
    await db.courierEvent.createMany({ data: [{ kind: "WAITLIST", actorId: user.id }, { kind: "SENT", profileId: p.id, actorId: user.id }] });

    const res = await erase(user.id);
    expect(res.dayIds).toEqual([day.id]);
    expect(await profile(p.id)).toBeNull();
    expect(await db.courierFile.count({ where: { profileId: p.id } })).toBe(0);
    expect(await db.courierDay.findUnique({ where: { id: day.id } })).toMatchObject({ cancelledBy: "COURIER", profileId: null, cancelledAt: NOW });
    expect((await db.courierDay.findUnique({ where: { id: done.id } }))?.cancelledAt).toBeNull();
    const kept = await db.courierDeal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(kept.courierName).toBe("Motoboy que saiu");
    expect(open(kept.contractSealed, "contract")).toBe("texto do contrato");
    expect(await db.courierDeal.findUnique({ where: { id: offer.id } })).toMatchObject({ status: "WITHDRAWN", courierName: "Motoboy que saiu" });
    expect(await db.courierEvent.count({ where: { actorId: user.id } })).toBe(0);
    expect(await db.courierEvent.count({ where: { profileId: p.id, kind: "SENT" } })).toBe(1);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).emailConfirmedAt).toBeNull();
    expect(await db.courierBan.count({ where: { cpfHash: cpfHash(CPF) } })).toBe(0);
  });

  it("conta sem cadastro: só a lista de aviso e o e-mail confirmado", async () => {
    const u = await w.user("Ana Lima");
    await db.courierEvent.create({ data: { kind: "WAITLIST", actorId: u.id } });
    expect(await erase(u.id)).toEqual({ dayIds: [], orderIds: [] });
    expect(await db.courierEvent.count({ where: { actorId: u.id } })).toBe(0);
  });

  const bans: [string, object, object | null, number | null][] = [
    ["caso grave aberto: 90 dias", {}, { kind: "REPORT", reason: "THEFT", autoPaused: true }, 90],
    ["relato comum aberto: não bloqueia", {}, { kind: "REPORT", reason: "UNSAFE_BIKE" }, null],
    ["caso grave encerrado sem retirada: não bloqueia", {}, { kind: "IDENTITY", reason: "FAKE_ID", status: "CLOSED", closedAt: NOW }, null],
    ["recusado por documento falso: 2 anos", { status: "REJECTED", statusReason: REJECT_REASONS.FAKE }, null, 731],
    ["recusado por documento ilegível: não bloqueia", { status: "REJECTED", statusReason: REJECT_REASONS.UNREADABLE }, null, null],
  ];
  it.each(bans)("%s", async (_, more, kase, days) => {
    const { user, profile: p } = await w.rider({ ...sealed, ...more });
    if (kase) await db.courierCase.create({ data: { target: "COURIER", profileId: p.id, reason: "OTHER", kind: "REPORT", ...kase } });
    await erase(user.id);
    const ban = await db.courierBan.findUnique({ where: { cpfHash: sealed.cpfHash } });
    expect(ban && Math.round((ban.until.getTime() - NOW.getTime()) / DAY)).toBe(days);
    await db.courierBan.deleteMany({ where: { cpfHash: sealed.cpfHash } });
    await db.courierCase.deleteMany({ where: { profileId: p.id } });
  });

  it("saiu com suspeita de documento montado, antes de uma pessoa decidir: 90 dias, e a faxina não solta antes; já decidido, não bloqueia", async () => {
    const leave = async (events: [string, object][]) => {
      const { user, profile: p } = await w.rider({ ...sealed, status: "PENDING", submittedAt: NOW });
      for (const [i, [kind, data]] of events.entries()) await db.courierEvent.create({ data: { kind, profileId: p.id, data, createdAt: ago((10 - i) * MIN) } });
      await erase(user.id);
      await purgeCourier(NOW);
      const ban = await db.courierBan.findUnique({ where: { cpfHash: sealed.cpfHash } });
      await db.courierBan.deleteMany({ where: { cpfHash: sealed.cpfHash } });
      return ban && Math.round((ban.until.getTime() - NOW.getTime()) / DAY);
    };
    for (const why of ["TAMPER", "ORDERS"]) expect(await leave([["AUTO_PERSON", { why }]]), why).toBe(90);
    expect(await leave([["AUTO_PERSON", { why: "TAMPER" }], ["AUTO_PERSON", { why: "SUSPECT" }]])).toBe(90);
    expect(await leave([["AUTO_PERSON", { why: "FAILED" }]])).toBeNull();
    expect(await leave([["AUTO_PERSON", { why: "TAMPER" }], ["CHECK", { action: "FIX" }]])).toBeNull();
    expect(await leave([["AUTO_PERSON", { why: "TAMPER" }], ["CHECK", { action: "APPROVE" }]])).toBeNull();
  });

  it("bloqueio que já existia e acaba depois (quem foi tirado da rede por fraude) continua valendo", async () => {
    const { user, profile: p } = await w.rider(sealed);
    const until = new Date(NOW.getTime() + 700 * DAY);
    await db.courierBan.create({ data: { cpfHash: sealed.cpfHash, reason: "FRAUD", until } });
    await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: p.id, reason: "VIOLENCE" } });
    await erase(user.id);
    expect(await db.courierBan.findUnique({ where: { cpfHash: sealed.cpfHash } })).toMatchObject({ reason: "FRAUD", until });
  });
});

it("quem apaga a conta no meio de um caso grave: o CPF é recusado num cadastro novo, e aceito no dia 91", async () => {
  await w.network("ON");
  const { user, profile: p } = await w.rider({ cpfHash: cpfHash(CPF_2), cpfSealed: seal(CPF_2, "cpf") });
  const c = await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: p.id, reason: "VIOLENCE", autoPaused: true } });
  await db.$transaction((tx) => eraseCourier(tx, user.id, NOW));
  // a faxina passa todo dia e não solta antes: o caso continua aberto
  await purgeCourier(new Date(NOW.getTime() + 89 * DAY));

  const again = await w.rider({ status: "DRAFT", checkedAt: null, cpfSealed: seal(CPF_2, "cpf"), refSealed: seal("{}", "reference"), cnhExpires: new Date("2035-01-01T00:00:00Z") });
  await db.user.update({ where: { id: again.user.id }, data: { emailConfirmedAt: NOW } });
  // o limite por aparelho fica no banco de uma rodada para a outra
  const ip = `teste-${randomUUID()}`;
  const send = async (now: Date) => {
    await db.courierFile.deleteMany({ where: { profileId: again.profile.id } });
    for (const kind of ["CNH", "SELFIE", "PHOTO"] as const) await file(again.profile.id, kind, now);
    return submitProfile(again.user.id, { truth: "on", documents: "on", terms: "on", liability: "on" }, ip, now);
  };
  expect(await send(new Date(NOW.getTime() + 89 * DAY))).toMatchObject({ ok: false, message: "Não deu para concluir. Fale com a gente." });
  expect(await send(new Date(NOW.getTime() + 91 * DAY))).toMatchObject({ ok: true });
  await db.courierCase.delete({ where: { id: c.id } });
});
