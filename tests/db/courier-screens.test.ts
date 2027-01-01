/** Rede de motoboys: o que cada tela lê (queries-courier.ts e queries-store.ts) e, principalmente, o que ela não pode ler. */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { dayStart } from "@/lib/dates";
import { jobFormSchema, jobTermsFrom, parseJobTerms } from "@/lib/courier/terms";
import { bannedIn } from "@/lib/courier/rules";
import type { ItemKey } from "@/lib/courier/types";
import { after, DAY, dayKey, dealWorld, form, HOUR, key, MIN, MISSING, must, NOW, PIX, refused, signBy, storeBike } from "./courier-deal-kit";

vi.mock("@/lib/courier/notify", () => ({ announce: () => {} }));
vi.mock("@/lib/courier/queue", () => ({ queueDay: async () => true }));

const { acceptDeal, applyToJob, closeJob, counterDeal, declineDeal, publishJob, sendInvite, undoDeal, withdrawDeal } = await import("@/lib/courier/deal");
const { correctMember } = await import("@/lib/courier/check");
const day = await import("@/lib/courier/day");
const C = await import("@/lib/courier/queries-courier");
const S = await import("@/lib/courier/queries-store");
const { jobShifts } = await import("@/lib/courier/week");
const w = dealWorld(`moto-telas-${randomUUID().slice(0, 8)}`);

beforeEach(() => w.network());
afterAll(() => w.clean());

type Pair = Awaited<ReturnType<typeof w.store>> & Awaited<ReturnType<typeof w.rider>>;
const pair = async (rider: Parameters<typeof w.rider>[0] = {}, store: Parameters<typeof w.store>[0] = {}): Promise<Pair> => ({ ...(await w.store(store)), ...(await w.rider(rider)) });
const start = (n = 2, h = 18) => new Date(dayStart(dayKey(n)).getTime() + h * HOUR);
const starts = (...n: number[]) => (n.length ? n : [2]).map((x) => start(x).toISOString());
const publish = async (s: Pair, more: Record<string, unknown> = {}, now = NOW) => must(await publishJob(s.store.id, form(more), key(), now));
const apply = async (r: Pick<Pair, "user" | "profile">, code: string, i: Partial<Parameters<typeof applyToJob>[2]> = {}, now = NOW) =>
  must(await applyToJob(r.profile.id, code, { starts: starts(), ...i }, signBy(r.user.id, now), key(), now)).dealId;
const invite = async (p: Pair, more: Record<string, unknown> = {}, now = NOW) => must(await sendInvite(p.store.id, p.profile.id, form({ missingAck: MISSING, ...more }), signBy(p.owner.id, now), key(), now)).dealId;
async function accept(p: Pair, dealId: string, side: "STORE" | "COURIER", now = after(MIN), missingAck: ItemKey[] = [...MISSING]) {
  const d = await db.courierDeal.findUniqueOrThrow({ where: { id: dealId } });
  return must(await acceptDeal({ dealId, side, version: d.version, termsHash: d.termsHash, missingAck }, signBy(side === "STORE" ? p.owner.id : p.user.id, now), now));
}
const closed = async (p: Pair, more: Record<string, unknown> = {}) => {
  const id = await invite(p, more);
  await accept(p, id, "COURIER", after(MIN), []);
  return { id, days: await db.courierDay.findMany({ where: { dealId: id }, orderBy: { startsAt: "asc" } }) };
};
const boss = (p: Pair) => ({ userId: p.owner.id, side: "STORE" as const });
const rider = (p: Pair) => ({ userId: p.user.id, side: "COURIER" as const });

/** tudo o que não pode sair antes de fechar */
const RIDER_SECRETS = /52998224725|529\.982\.247|João Pereira|18900000002|\(18\) 90000-0002|ABC1D23|1995-03-10|chave-pix/;
const STORE_SECRETS = /11144477735|111\.444\.777|11222333000181|11\.222\.333|Maria Souza|18900000001|\(18\) 90000-0001|XYZ9A87/;
const SEALED = /v1\.[\w-]+\.|sealed|evidence/i;
const text = (x: unknown) => JSON.stringify(x);

describe("antes de fechar, nenhuma tela entrega documento, nome completo, telefone, placa nem Pix do outro", () => {
  it("loja: lista, cartão, vaga, candidato, contrato, convite", async () => {
    const p = await pair();
    const job = await publish(p);
    const dealId = await apply(p, job.code);
    const other = await pair();
    const inv = await invite({ ...p, ...other, store: p.store, owner: p.owner });
    const seen = [
      await S.storeEntry(p.store.id, NOW), await S.storeRiders(p.store.id, NOW), must(await S.riderCard(p.store.id, p.profile.id, NOW)), await S.storeJobs(p.store.id, NOW), await S.storeJobView(p.store.id, job.jobId, NOW),
      await S.storeDealView(dealId, p.store.id, NOW), await S.storeContract(dealId, p.store.id), await S.storeDealView(inv, p.store.id, NOW), await S.storeContract(inv, p.store.id),
      must(await S.previewInvite(p.store.id, p.profile.id, form(), NOW)), await S.storeToday(p.store.id, NOW), await S.deskDays(p.store.id, NOW), await S.lastJobForm(p.store.id),
    ];
    for (const x of seen) {
      expect(x).toBeTruthy();
      expect(text(x)).not.toMatch(RIDER_SECRETS);
      expect(text(x)).not.toMatch(SEALED);
      expect(bannedIn(text(x).replace(/jornada/g, ""))).toEqual([]);
    }
    const draft = (await S.storeContract(dealId, p.store.id))!;
    expect(draft).toMatchObject({ closed: false, code: null, number: expect.any(Number), notice: expect.stringContaining("Minuta para revisão") });
    expect(draft.text).toMatch(/MOTOBOY: João P\S*, CPF \S*\*/);
  });

  it("motoboy: vagas, link, proposta, contrato, convite", async () => {
    const p = await pair();
    const job = await publish(p, { ...storeBike, bike: "ANY" });
    const dealId = await apply(p, job.code, { bike: "STORE" });
    const inv = await invite(p, { days: [dayKey(4)], ...storeBike, missingAck: ["course"] });
    const pre = await publish(p, { ...storeBike, days: [dayKey(6)] });
    const seen = [
      await C.jobsForCourier(p.profile.id, NOW), await C.jobByCode(job.code, { userId: p.user.id }, NOW), await C.courierDeals(p.profile.id, NOW), await C.courierDealView(dealId, p.profile.id, NOW),
      await C.courierDealView(inv, p.profile.id, NOW), await C.courierContract(dealId, p.profile.id), await C.courierContract(inv, p.profile.id), must(await C.previewApply(p.profile.id, pre.code, { starts: starts(6) }, NOW)),
      await C.courierToday(p.profile.id, NOW),
    ];
    for (const x of seen) {
      expect(x).toBeTruthy();
      expect(text(x)).not.toMatch(STORE_SECRETS);
      expect(text(x)).not.toMatch(SEALED);
    }
    // o endereço e o histórico da loja, ele vê antes de aceitar
    expect(await C.courierDealView(inv, p.profile.id, NOW)).toMatchObject({ store: { address: "Rua A, 1, Centro", phone: null, record: { days: 0, toPay: 0 } }, askSafety: true, deal: { state: "ANSWER", canCounter: true, canWithdraw: false } });
    expect((await C.courierContract(inv, p.profile.id))!.text).toContain("Rua A, 1, Centro");
    expect(text(await C.courierProfileView(p.profile.id, NOW))).not.toMatch(/52998224725|chave-pix|1995-03-10|v1\./);
  });

  it("id de outra pessoa não abre nada", async () => {
    const [p, x] = [await pair(), await pair()];
    const job = await publish(p);
    const { id } = await closed(p);
    expect(await S.storeJobView(x.store.id, job.jobId, NOW)).toBeNull();
    expect(await S.storeDealView(id, x.store.id, NOW)).toBeNull();
    expect(await S.storeContract(id, x.store.id)).toBeNull();
    expect(await C.courierDealView(id, x.profile.id, NOW)).toBeNull();
    expect(await C.courierContract(id, x.profile.id)).toBeNull();
    expect(await C.courierDeals(x.profile.id, NOW)).toEqual({ waiting: [], booked: [], past: [] });
    expect(await S.storeToday(x.store.id, NOW)).toEqual({ today: [], pending: [], next: [] });
  });
});

describe("depois de fechar", () => {
  it("os dois leem o mesmo contrato, com o código certo; telefone e placa aparecem; Pix ainda não", async () => {
    const p = await pair();
    const { id } = await closed(p);
    const [a, b] = [(await S.storeContract(id, p.store.id))!, (await C.courierContract(id, p.profile.id))!];
    expect(a).toEqual(b);
    expect(a.closed).toBe(true);
    expect(createHash("sha256").update(a.text, "utf8").digest("hex")).toBe(a.code);
    expect(a.text).toContain("CPF 529.982.247-25");
    const s = (await S.storeDealView(id, p.store.id, NOW))!;
    expect(s).toMatchObject({ deal: { state: "CLOSED" }, courier: { phone: "18900000002", plate: "ABC1D23" }, pix: null, seenMissing: [...MISSING], notice: null });
    expect((await C.courierDealView(id, p.profile.id, NOW))!.store).toMatchObject({ phone: "18900000001", slug: p.store.slug });
    for (const x of [s, await C.courierDealView(id, p.profile.id, NOW)]) expect(text(x)).not.toMatch(/52998224725|chave-pix|v1\.|João Pereira/);
    // continua abrindo com a rede desligada e a loja pausada
    await w.network("OFF");
    await db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: NOW } });
    expect((await S.storeContract(id, p.store.id))!.code).toBe(a.code);
    expect((await C.courierDeals(p.profile.id, NOW)).booked).toHaveLength(1);
    expect((await S.storeToday(p.store.id, NOW)).next).toHaveLength(1);
    expect(await S.courierMenu(p.store.id, p.store)).toBe(true);
  });

  it("desmarcado logo depois de fechar: o contrato com os dados dele também sai da tela, e fica anotado", async () => {
    const p = await pair();
    const quick = await closed(p, { days: [dayKey(2)] });
    must(await day.cancelDay(quick.days[0].id, boss(p), "OTHER", after(5 * MIN)));
    expect(await S.storeContract(quick.id, p.store.id)).toBeNull();
    expect(await C.courierContract(quick.id, p.profile.id)).toBeNull();
    expect(await db.courierEvent.findMany({ where: { dealId: quick.id } })).toMatchObject([{ kind: "UNDONE", data: { by: "STORE" } }]);
    // desmarcado mais tarde, ou com outro dia ainda marcado, o contrato continua guardado para os dois
    const later = await closed(p, { days: [dayKey(4)] });
    must(await day.cancelDay(later.days[0].id, boss(p), "OTHER", after(30 * MIN)));
    expect(await S.storeContract(later.id, p.store.id)).toMatchObject({ closed: true });
    const two = await closed(p, { days: [dayKey(6), dayKey(7)] });
    must(await day.cancelDay(two.days[0].id, boss(p), "OTHER", after(5 * MIN)));
    expect(await S.storeContract(two.id, p.store.id)).toMatchObject({ closed: true });
  });

  it("proposta em pé de quem tirou a moto do cadastro: sem contrato para mostrar, e nenhuma tela cai", async () => {
    const p = await pair();
    const id = await invite(p);
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { hasBike: false, bikeModel: "", plate: null } });
    expect(await S.storeContract(id, p.store.id)).toBeNull();
    expect(await C.courierContract(id, p.profile.id)).toBeNull();
    expect(await S.storeDealView(id, p.store.id, NOW)).toMatchObject({ deal: { state: "WAITING" } });
  });

  it("desfeito em 15 minutos: telefone e placa voltam a sumir", async () => {
    const p = await pair();
    const { id } = await closed(p);
    expect((await S.storeDealView(id, p.store.id, after(5 * MIN)))!.deal.undoUntil).toBe(after(16 * MIN).toISOString());
    expect((await S.storeDealView(id, p.store.id, after(20 * MIN)))!.deal.undoUntil).toBeNull();
    must(await undoDeal(id, "STORE", after(5 * MIN)));
    expect(await S.storeDealView(id, p.store.id, after(6 * MIN))).toMatchObject({ deal: { state: "CANCELLED" }, courier: { phone: null, plate: null }, pix: null });
    expect((await C.courierDealView(id, p.profile.id, after(6 * MIN)))!.store!.phone).toBeNull();
    expect((await C.courierDeals(p.profile.id, after(6 * MIN))).past).toHaveLength(1);
  });

  it("o dia inteiro: cada botão aparece quando o serviço aceita, e a Pix só com valor a pagar", async () => {
    const p = await pair({ pixChangedAt: after(-DAY) });
    const { id, days } = await closed(p);
    const d = days[0].id;
    const both = async (now: Date) => {
      const [s, c] = [(await S.storeDealView(id, p.store.id, now))!, (await C.courierDealView(id, p.profile.id, now))!];
      const on = (v: Record<string, boolean>) => Object.keys(v).filter((k) => v[k]).sort();
      return { stage: s.days[0].stage, store: on(s.days[0].can), courier: on(c.days[0].can), s, c };
    };
    expect(await both(NOW)).toMatchObject({ stage: "BOOKED", store: ["cancel"], courier: ["askReplace", "cancel", "going"] });
    const at = (h: number) => start(2, h);
    must(await day.sayGoing(d, rider(p), true, at(15)));
    expect(await both(at(16))).toMatchObject({ stage: "BOOKED", store: ["cancel", "door"], courier: ["arrive", "askReplace", "cancel"] });
    expect(await C.courierToday(p.profile.id, at(16))).toMatchObject([{ id: d, dealId: id, storeName: "Pizzaria X", address: "Rua A, 1, Centro", phone: "18900000001", slug: null }]);
    must(await day.arrive(d, rider(p), at(17.9)));
    expect(await S.deskDays(p.store.id, at(17.9))).toEqual([{ dayId: d, name: "João", photo: null, when: expect.stringContaining("das 18h às 23h"), arrived: true, ok: false }]);
    expect(await S.arrivedCount(p.store.id, at(17.9))).toBe(1);
    expect(await S.doorView(d, at(17.9))).toEqual({ dayId: d, name: "João", photo: null, when: expect.any(String), phone: "18900000002", arrived: true, ok: false, plate: "ABC1D23", canCheck: true, firstTime: true, newPhoto: false, cnhName: null, advice: true });
    must(await day.checkDoor(d, boss(p), { same: true, vio: true }, at(18)));
    expect(await S.arrivedCount(p.store.id, at(18))).toBe(0);
    expect(await both(at(19))).toMatchObject({ stage: "WORKING", store: ["cancel", "end"], courier: ["cancel", "end"] });
    expect((await C.courierToday(p.profile.id, at(19)))[0].slug).toBe(p.store.slug);
    must(await day.endDay(d, rider(p), at(23)));
    expect(await both(at(23))).toMatchObject({ stage: "SETTLE", store: ["settle"], courier: ["settle"], s: { pix: null, days: [{ settle: { version: 0, appCount: 0, totalCents: null } }] } });
    must(await day.sendSettlement(d, rider(p), { deliveries: 12, far: 0, extraCents: 0, extraNote: "", inssCents: null, version: 0 }, at(23.1)));
    const sent = await both(at(23.2));
    expect(sent).toMatchObject({ store: ["agree", "settle"], courier: ["settle"], s: { pix: null, days: [{ settle: { version: 1, by: "COURIER", deliveries: 12, totalCents: 15200, netCents: 15200, agreed: false, silent: false, sentAt: at(23.1).toISOString() }, pay: null }] } });
    expect((await both(new Date(at(23.1).getTime() + 48 * HOUR))).s.days[0].settle!.silent).toBe(true);
    must(await day.agreeSettlement(d, boss(p), { version: 1 }, at(23.3)));
    expect(await both(at(23.4))).toMatchObject({
      stage: "PAY", store: ["paid"], courier: ["received"], s: { pix: { key: PIX, name: "João Pereira", changedAt: after(-DAY).toISOString() }, days: [{ pay: { cents: 15200, late: false, dueAt: expect.any(String) } }] },
    });
    // só a loja recebe a chave, e só nesta tela
    for (const x of [await C.courierDealView(id, p.profile.id, at(23.4)), await S.storeToday(p.store.id, at(23.4)), await S.doorView(d, at(23.4))]) expect(text(x)).not.toContain(PIX);
    const late = start(3, 9);
    expect(await both(late)).toMatchObject({ courier: ["received", "unpaid"] });
    expect((await S.storeToday(p.store.id, late)).pending).toMatchObject([{ id: d, courierName: "João", phone: "18900000002" }]);
    must(await day.markUnpaid(d, rider(p), late));
    expect(await both(late)).toMatchObject({ store: ["answerUnpaid", "paid"], courier: ["received"], s: { days: [{ unpaid: { reply: null } }] } });
    must(await day.markPaid(d, boss(p), late));
    must(await day.markReceived(d, rider(p), late));
    expect(await both(late)).toMatchObject({ stage: "DONE", store: [], courier: [], s: { pix: null, review: { open: true, mine: null, theirs: null } } });
    expect((await C.courierDeals(p.profile.id, late)).past.map((x) => [x.id, x.state, x.next])).toEqual([[id, "DONE", null]]);
  });

  it("queixa de pagamento de um dia antigo: a loja acha o dia para responder, enquanto a trava espera a resposta", async () => {
    const p = await pair();
    const { days } = await closed(p);
    const d = days[0].id;
    const then = days[0].endsAt;
    await db.courierDay.update({ where: { id: d }, data: { arrivedAt: then, doorOkAt: days[0].startsAt, endedAt: then } });
    const at = (n: number) => new Date(then.getTime() + n * DAY);
    expect((await S.storeToday(p.store.id, at(50))).pending).toEqual([]);
    must(await day.markUnpaid(d, rider(p), at(50)));
    expect(await day.storeUnpaidLock(p.store.id, at(54))).toContain("Falta responder");
    expect((await S.storeToday(p.store.id, at(54))).pending).toMatchObject([{ id: d, dealId: expect.any(String), can: { answerUnpaid: true } }]);
    must(await day.answerUnpaid(d, boss(p), "DISAGREE", at(54)));
    expect((await S.storeToday(p.store.id, at(54))).pending).toEqual([]);
  });

  it("falta, resposta dele, e a loja que desmarca em cima da hora", async () => {
    const p = await pair();
    const a = await closed(p);
    const miss = start(2, 18.5);
    expect((await S.storeDealView(a.id, p.store.id, miss))!.days[0].can).toMatchObject({ noShow: true, door: true });
    must(await day.markNoShow(a.days[0].id, boss(p), miss));
    const seen = (await C.courierProfileView(p.profile.id, miss))!;
    expect(seen.absences).toEqual([{ dayId: a.days[0].id, dealId: a.id, storeName: "Pizzaria X", when: expect.stringContaining("das 18h às 23h"), reply: null, canAnswer: true, answerUntil: new Date(miss.getTime() + 48 * HOUR).toISOString() }]);
    expect((await C.courierDealView(a.id, p.profile.id, miss))!.days[0]).toMatchObject({ stage: "NO_SHOW", open: true, can: { answerNoShow: true } });
    must(await day.answerNoShow(a.days[0].id, rider(p), "CAME", miss));
    // falta respondida: o combinado vai para "Já passaram" com a etapa do dia
    expect((await C.courierDeals(p.profile.id, miss)).past.map((x) => [x.state, x.next, x.last?.stage])).toEqual([["CLOSED", null, "NO_SHOW"]]);
    expect((await C.courierProfileView(p.profile.id, miss))!.absences[0]).toMatchObject({ reply: "CAME", canAnswer: false });
    const b = await closed(p, { days: [dayKey(4)], late: "40,00" });
    must(await day.cancelDay(b.days[0].id, boss(p), "NO_SERVICE", start(4, 17)));
    // desmarcado, mas com valor devido: continua pendente, com Pix e telefone
    expect((await S.storeToday(p.store.id, start(4, 17))).pending.map((x) => [x.id, x.pay])).toEqual([[b.days[0].id, { cents: 4000, late: true, dueAt: expect.any(String), paidAt: null, receivedAt: null }]]);
    expect(await S.storeDealView(b.id, p.store.id, start(4, 17))).toMatchObject({ deal: { state: "CANCELLED" }, pix: { key: PIX }, courier: { phone: "18900000002" } });
    expect((await C.courierDeals(p.profile.id, start(4, 17))).booked.map((x) => x.id)).toContain(b.id);
  });

  it("as respostas do outro só aparecem depois das minhas, ou em 7 dias", async () => {
    const p = await pair();
    const { id, days } = await closed(p);
    await db.courierDay.update({ where: { id: days[0].id }, data: { doorOkAt: start(2), endedAt: start(2, 23) } });
    await db.courierReview.create({ data: { dealId: id, by: "STORE", asAgreed: true, goodWork: false, again: true } });
    const view = async (now: Date) => (await C.courierDealView(id, p.profile.id, now))!.review;
    expect(await view(start(2, 20))).toMatchObject({ open: false, theirs: null });
    // ainda não recebeu, e o prazo é até o fim do dia: não dá para dizer se a loja pagou
    expect(await view(start(2, 23.5))).toMatchObject({ open: false, theirs: null });
    expect(await view(start(3))).toMatchObject({ open: true, mine: null, theirs: null });
    expect(await view(start(10))).toMatchObject({ open: false, theirs: { goodWork: false } });
    await db.courierReview.create({ data: { dealId: id, by: "COURIER", asAgreed: true, goodWork: true, again: true } });
    expect(await view(start(3))).toMatchObject({ open: false, mine: { goodWork: true }, theirs: { goodWork: false } });
  });

  it("com 8 dias da mesma dupla em 30, o aviso aparece nas duas telas", async () => {
    const p = await pair();
    const { id } = await closed(p, { days: [2, 3, 4, 5, 6, 7, 8, 9].map(dayKey) });
    expect((await S.storeDealView(id, p.store.id, NOW))!.notice).toContain("Vocês combinaram 8 dias");
    expect((await C.courierDealView(id, p.profile.id, NOW))!.notice).toContain("Vocês combinaram 8 dias");
  });

  it("motoboy que saiu da rede: o combinado continua abrindo, sem os dados dele", async () => {
    const p = await pair();
    const { id } = await closed(p);
    await db.courierDeal.update({ where: { id }, data: { profileId: null } });
    await db.courierDay.updateMany({ where: { dealId: id }, data: { profileId: null } });
    expect(await S.storeDealView(id, p.store.id, NOW)).toMatchObject({ courier: null, pix: null, missing: [], notice: null, deal: { courierName: "João" } });
    expect((await S.storeToday(p.store.id, NOW)).next).toMatchObject([{ courierName: "João", phone: null, photo: null }]);
  });
});

describe("vagas do motoboy", () => {
  const codes = async (id: string, now = NOW) => (await C.jobsForCourier(id, now)).jobs.map((j) => j.code);

  it("da cidade dele e das que também atende; some a de outro mundo, a sua, a bloqueada, a de loja pausada, a vencida e a cheia", async () => {
    const p = await pair();
    const job = await publish(p);
    const far = await pair({}, { city: "Três Lagoas", state: "MS" });
    const msJob = await publish(far);
    expect(await codes(p.profile.id)).toContain(job.code);
    expect(await codes(p.profile.id)).not.toContain(msJob.code);
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { alsoCities: ["tres-lagoas"] } });
    expect(await codes(p.profile.id)).toEqual(expect.arrayContaining([job.code, msJob.code]));
    const real = await w.rider({ isTest: false });
    expect(await codes(real.profile.id)).not.toContain(job.code);
    const mute = { storeId_profileId_by: { storeId: p.store.id, profileId: p.profile.id, by: "STORE" as const } };
    await db.courierMute.create({ data: mute.storeId_profileId_by });
    expect(await codes(p.profile.id)).not.toContain(job.code);
    await db.courierMute.delete({ where: mute });
    await db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: NOW } });
    expect(await codes(p.profile.id)).not.toContain(job.code);
    await db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: null } });
    const team = await w.rider();
    await db.storeStaff.create({ data: { storeId: p.store.id, userId: team.user.id, role: "ATTENDANT", name: "Ana", joinedAt: NOW } });
    expect(await codes(team.profile.id)).not.toContain(job.code);
    expect(await codes(p.profile.id, start())).not.toContain(job.code);
    const o = await pair();
    const third = await w.rider();
    await accept({ ...o, store: p.store, owner: p.owner }, await apply(o, job.code), "STORE");
    expect(await codes(third.profile.id)).not.toContain(job.code);
    // quem fechou continua vendo a sua
    expect((await C.jobsForCourier(o.profile.id, after(2 * MIN))).jobs.find((j) => j.code === job.code)!.deal).toMatchObject({ state: "CLOSED" });
  });

  it("a vaga que combina com os dias dele vem marcada e primeiro; sem dias, nenhuma vem marcada", async () => {
    const p = await pair();
    const job = await publish(p);
    const mine = async () => (await C.jobsForCourier(p.profile.id, NOW)).jobs;
    expect((await mine()).some((j) => j.fits)).toBe(false);
    const found = (await mine()).find((j) => j.code === job.code)!;
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { week: jobShifts(found.terms.days[0], found.terms.tz) } });
    const jobs = await mine();
    expect(jobs.find((j) => j.code === job.code)!.fits).toBe(true);
    expect(jobs.findIndex((j) => !j.fits) === -1 || jobs.findLastIndex((j) => j.fits) < jobs.findIndex((j) => !j.fits)).toBe(true);
    const rider = (await S.storeRiders(p.store.id, NOW)).groups.flatMap((g) => g.riders).find((r) => r.id === p.profile.id)!;
    expect(rider.week).toEqual(jobShifts(found.terms.days[0], found.terms.tz));
  });

  it("em conferência só vê; pausado não vê; ocupado aparece no dia", async () => {
    const p = await pair();
    const job = await publish(p, { note: "Falar com a Ana" });
    const wait = await w.rider({ status: "PENDING" });
    const list = await C.jobsForCourier(wait.profile.id, NOW);
    expect(list).toMatchObject({ canApply: false, message: expect.stringContaining("vai conferir") });
    // a observação é texto livre da loja: só para quem já foi conferido, como na página da vaga
    expect(text(list)).not.toContain("Falar com");
    expect((await C.jobsForCourier(p.profile.id, NOW)).jobs.find((j) => j.code === job.code)!.terms.note).toBe("Falar com a Ana");
    expect(await codes(wait.profile.id)).toContain(job.code);
    const off = await w.rider({ status: "PAUSED" });
    expect(await codes(off.profile.id)).toEqual([]);
    await closed(await pair().then((x) => ({ ...x, user: p.user, profile: p.profile })));
    expect((await C.jobsForCourier(p.profile.id, NOW)).jobs.find((j) => j.code === job.code)!.days).toMatchObject([{ free: true, busy: true }]);
    await w.network("SIGNUP");
    expect(await codes(p.profile.id)).toEqual([]);
  });

  it("o link: convite, código errado, rede desligada e loja de teste não abrem", async () => {
    const p = await pair();
    const job = await publish(p, { note: "Falar com a Ana" });
    const inv = await db.courierDeal.findUniqueOrThrow({ where: { id: await invite(p) }, include: { job: true } });
    const me = { userId: p.user.id };
    expect(await C.jobByCode(inv.job!.code, me, NOW)).toBeNull();
    for (const bad of ["naoexiste", "", "' OR 1=1", null as never]) expect(await C.jobByCode(bad, me, NOW)).toBeNull();
    expect(await C.jobByCode(job.code, null, NOW)).toBeNull();
    expect(await C.jobByCode(job.code, { userId: (await w.rider({ isTest: false })).user.id }, NOW)).toBeNull();
    expect(await C.jobByCode(job.code, { userId: p.owner.id }, NOW)).toMatchObject({ state: "OPEN", me: null, store: null });
    expect(await C.jobByCode(job.code, me, NOW)).toMatchObject({ state: "OPEN", me: { canApply: true, message: null, deal: null, askSafety: true }, store: { address: "Rua A, 1, Centro" }, terms: { note: "Falar com a Ana" } });
    await w.network("OFF");
    expect(await C.jobByCode(job.code, me, NOW)).toBeNull();
  });

  it("de loja de verdade, qualquer pessoa lê a vaga, sem endereço, observação nem telefone", async () => {
    const p = await pair({ isTest: false }, { isTest: false });
    const job = await publish(p, { note: "Falar com a Ana" });
    const open = (await C.jobByCode(job.code, null, NOW))!;
    expect(open).toMatchObject({ storeName: "Pizzaria X", city: "Rinópolis", state: "OPEN", me: null, store: null, terms: { note: "" }, summary: { pay: "R$ 80 a diária + R$ 6 por entrega" } });
    expect(text(open)).not.toMatch(/Rua A|Falar com|18900000001/);
    const wait = await w.rider({ isTest: false, status: "PENDING" });
    expect(await C.jobByCode(job.code, { userId: wait.user.id }, NOW)).toMatchObject({ store: null, me: { canApply: false, message: expect.stringContaining("vai conferir") } });
    must(await closeJob(p.store.id, job.jobId, NOW));
    expect(await C.jobByCode(job.code, null, NOW)).toMatchObject({ state: "ENDED" });
  });

  it("vaga cheia diz que já foi preenchida; a prévia recusa o que o serviço recusaria", async () => {
    const p = await pair();
    const job = await publish(p, { days: [dayKey(2), dayKey(3)] });
    const pre = (i: Parameters<typeof C.previewApply>[2], who = p) => C.previewApply(who.profile.id, job.code, i, NOW);
    const ok = must(await pre({ starts: starts(2), other: { perCents: 700 } }));
    expect(ok.contract).toMatchObject({ number: null, closed: false });
    expect(ok.contract.text).toContain("R$ 7 por entrega");
    expect(ok.contract.text).not.toContain("Nº 0");
    expect((await pre({ starts: [] })).ok).toBe(false);
    expect((await pre({ starts: starts(2), other: { perCents: 1 } })).ok).toBe(false);
    await accept(p, await apply(p, job.code, { starts: starts(2, 3) }), "STORE");
    const o = await pair();
    expect(refused(await pre({ starts: starts(2) }, o)).code).toBe("FULL");
    expect(await C.jobByCode(job.code, { userId: o.user.id }, NOW)).toMatchObject({ state: "FULL", days: [{ free: false }, { free: false }] });
  });
});

describe("correção de um dado do cadastro com proposta aceita em pé", () => {
  const fix = async (p: Pair, now: Date) => {
    const admin = await w.user("Dona do Vitraa", "ADMIN");
    must(await correctMember(admin.id, p.profile.id, { birth: "1994-03-10" }, "Ano trocado no envio.", now));
  };
  const page = async (id: string, p: Pair, now: Date) => [(await C.courierDealView(id, p.profile.id, now))!, (await S.storeDealView(id, p.store.id, now))!] as const;

  it("candidatura: as duas telas sabem por que voltou, e a loja que nunca assinou não lê que assinou", async () => {
    const p = await pair();
    const job = await publish(p);
    const id = await apply(p, job.code);
    expect((await page(id, p, after(MIN))).map((v) => v.again)).toEqual([false, false]);
    await fix(p, after(2 * MIN));
    const [his, hers] = await page(id, p, after(3 * MIN));
    expect([his.again, his.deal.state, hers.again, hers.deal.state, hers.signed]).toEqual([true, "ANSWER", true, "WAITING", false]);
    await accept(p, id, "COURIER", after(4 * MIN), []);
    const [, now2] = await page(id, p, after(5 * MIN));
    expect(now2).toMatchObject({ again: false, signed: false, deal: { state: "ANSWER", version: 2 } });
  });

  it("convite com outro valor: volta igual; a loja já tinha assinado a primeira versão", async () => {
    const p = await pair();
    const id = await invite(p);
    must(await counterDeal(p.profile.id, id, { version: 1, perCents: 700 }, signBy(p.user.id, after(MIN)), after(MIN)));
    await fix(p, after(2 * MIN));
    const [his, hers] = await page(id, p, after(3 * MIN));
    expect([his.again, hers.again, hers.signed]).toEqual([true, true, true]);
  });

  it("quem retirou fica certo nas duas telas, mesmo com a proposta que partiu dele", async () => {
    const p = await pair();
    const job = await publish(p);
    const id = await apply(p, job.code);
    await fix(p, after(MIN));
    must(await withdrawDeal(id, "STORE", after(2 * MIN)));
    const [his, hers] = await page(id, p, after(3 * MIN));
    expect([his.deal, hers.deal].map((d) => [d.state, d.endedBy])).toEqual([["WITHDRAWN", "STORE"], ["WITHDRAWN", "STORE"]]);
    expect([his.again, hers.again]).toEqual([false, false]);
  });
});

describe("telas da loja", () => {
  const cardOf = async (p: Pair, now: Date) => (await S.storeRiders(p.store.id, now)).groups.flatMap((g) => g.riders).find((r) => r.id === p.profile.id);

  it("foto: o endereço só vai quando a loja abre a foto", async () => {
    const p = await pair();
    const { sealFile, readCourierFile } = await import("@/lib/courier/files");
    await db.courierFile.create({ data: { profileId: p.profile.id, kind: "PHOTO", type: "image/webp", size: 4, data: sealFile(p.profile.id, "PHOTO", new Uint8Array([1, 2, 3, 4])) } });
    const url = `/api/motoboy/${p.profile.id}/arquivo/PHOTO`;
    const opens = async (now: Date) => (await readCourierFile(p.profile.id, "PHOTO", { id: p.owner.id, role: "MERCHANT" }, now)) !== null;
    /** o que cada tela manda, e se a rota abriria */
    const seen = async (now = NOW) => ({ list: (await cardOf(p, now))?.photo, deal: (await S.storeDealView(id, p.store.id, now))?.courier?.photo, opens: await opens(now) });
    const { id, days } = await closed(p);
    expect(await seen()).toEqual({ list: url, deal: url, opens: true });
    expect((await S.storeToday(p.store.id, NOW)).next[0].photo).toBe(url);
    // fora da rede, a loja que tem dia marcado com ele ainda vê
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { status: "PAUSED" } });
    expect(await seen()).toEqual({ list: undefined, deal: url, opens: true });
    // o dia passou: a rota não abre mais, e nenhuma tela manda o endereço
    const later = after(4 * DAY);
    expect(await seen(later)).toEqual({ list: undefined, deal: null, opens: false });
    expect((await S.storeToday(p.store.id, later)).pending.map((d) => d.photo)).toEqual([null]);
    expect((await S.pastDeals(p.store.id, [], later)).map((d) => [d.id, d.photo])).toEqual([[id, null]]);
    // na porta, o dia de hoje abre para dono e atendente
    const door = new Date(days[0].startsAt.getTime() - HOUR);
    expect([(await S.deskDays(p.store.id, door))[0].photo, (await S.doorView(days[0].id, door))!.photo]).toEqual([url, url]);
    // loja pausada na rede, com ele de volta: sem dia marcado, não abre
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { status: "APPROVED" } });
    expect((await seen(later)).deal).toBe(url);
    await db.courierStore.update({ where: { storeId: p.store.id }, data: { pausedAt: NOW } });
    expect(await seen(later)).toEqual({ list: undefined, deal: null, opens: false });
  });

  it("cartão com os itens e o MEI (nunca o número); o dia com os valores combinados", async () => {
    const p = await pair({ meiCnpj: "11222333000181" });
    const card = await cardOf(p, NOW);
    expect(card).toMatchObject({ mei: true });
    expect(card!.items.find((i) => i.key === "course")).toMatchObject({ state: "NO", text: "não tem" });
    expect(text(card)).not.toContain("11222333000181");
    const { id } = await closed(p);
    expect((await S.storeToday(p.store.id, NOW)).next[0]).toMatchObject({ dealId: id, terms: { dailyCents: 8_000, perCents: 600 } });
  });

  it("entrada: sem pedido, esperando, liberada", async () => {
    const { store } = await w.store({}, {});
    await db.courierStore.delete({ where: { storeId: store.id } });
    expect(await S.storeEntry(store.id, NOW)).toEqual({ mode: "ON", state: "NONE", canHire: false, message: "Peça primeiro a entrada da loja na rede de motoboys.", emailConfirmed: true, signerName: "Maria Souza" });
    const asked = await w.store({}, { allowedAt: null });
    expect(await S.storeEntry(asked.store.id, NOW)).toMatchObject({ state: "ASKED", canHire: false, message: "Pedido enviado. A gente avisa quando liberar." });
    expect(await S.storeEntry((await w.store()).store.id, NOW)).toMatchObject({ state: "ALLOWED", canHire: true, message: null });
    expect(await S.storeRiders(asked.store.id, NOW)).toEqual({ city: "Rinópolis", message: "Pedido enviado. A gente avisa quando liberar.", groups: [] });
    expect(await S.courierMenu(store.id, store)).toBe(true);
    await w.network("SIGNUP");
    expect(await S.courierMenu(store.id, store)).toBe(false);
  });

  it("lista: quem já trabalhou, os da cidade, os que também atendem; e quem não entra", async () => {
    const p = await pair();
    const here = await w.rider(), also = await w.rider({ citySlug: "piacatu", alsoCities: ["rinopolis"] });
    const out = await Promise.all([
      w.rider({ available: false }), w.rider({ isTest: false }), w.rider({ status: "PENDING" }), w.rider({ status: "PAUSED" }), w.rider({ citySlug: "piacatu" }), w.rider({ cnhExpires: new Date("2020-01-01") }), w.rider(), w.rider(),
    ]);
    await db.courierMute.create({ data: { storeId: p.store.id, profileId: out[6].profile.id, by: "COURIER" } });
    await db.storeStaff.create({ data: { storeId: p.store.id, userId: out[7].user.id, role: "ATTENDANT", name: "Ana", joinedAt: NOW } });
    const back = await w.rider({ status: "PAUSED", statusUntil: after(-MIN) });
    const { days } = await closed(p);
    await db.courierDay.update({ where: { id: days[0].id }, data: { doorOkAt: start(2) } });
    const list = await S.storeRiders(p.store.id, NOW);
    const ids = (k: string) => list.groups.find((g) => g.key === k)?.riders.map((r) => r.id) ?? [];
    expect(ids("WORKED")).toEqual([p.profile.id]);
    expect(ids("CITY")).toEqual(expect.arrayContaining([here.profile.id, back.profile.id]));
    expect(ids("ALSO")).toContain(also.profile.id);
    const all = list.groups.flatMap((g) => g.riders.map((r) => r.id));
    for (const x of out) expect(all).not.toContain(x.profile.id);
    expect(list.groups.flatMap((g) => g.riders).find((r) => r.id === also.profile.id)).toMatchObject({
      name: "João", city: "Piacatu", alsoServes: ["Rinópolis"], hasBike: true, missing: [...MISSING], missingText: "Falta: curso de motofrete. Não informou: placa vermelha, vistoria.", photo: null, record: { days: 0, reviewed: 0 },
    });
  });

  it("dentro do grupo a ordem é a mesma o dia todo e muda no dia seguinte", async () => {
    const { store } = await w.store();
    await Promise.all(Array.from({ length: 8 }, () => w.rider()));
    const order = async (now: Date) => (await S.storeRiders(store.id, now)).groups.find((g) => g.key === "CITY")!.riders.map((r) => r.id);
    const first = await order(NOW);
    expect(await order(after(5 * HOUR))).toEqual(first);
    const next = await order(after(DAY));
    expect([...next].sort()).toEqual([...first].sort());
    expect(next).not.toEqual(first);
  });

  it("perfil: itens com a situação de cada um, sem nascimento, documento nem telefone; 30 por hora", async () => {
    const p = await pair();
    await db.courierProfile.update({ where: { id: p.profile.id }, data: { items: { cpf: "CHECKED", cnh: "CHECKED", catA: "DECLARED", course: "NO" } } });
    await db.courierFile.create({ data: { profileId: p.profile.id, kind: "PHOTO", type: "image/webp", size: 1, data: Buffer.from("x") } });
    const { rider: r } = must(await S.riderCard(p.store.id, p.profile.id, NOW));
    expect(r).toMatchObject({ photo: `/api/motoboy/${p.profile.id}/arquivo/PHOTO`, muted: false, invite: null });
    expect(r.items.find((i) => i.key === "catA")).toEqual({ key: "catA", label: "tempo na categoria A", state: "DECLARED", text: "ele declarou" });
    expect(r.items.find((i) => i.key === "course")!.text).toBe("não tem");
    expect(r.items.find((i) => i.key === "redPlate")!.text).toBe("não sabe");
    const get = (id: string) => S.riderCard(p.store.id, id, NOW);
    expect(refused(await get((await w.rider({ isTest: false })).profile.id)).code).toBe("NOT_FOUND");
    expect(refused(await get((await w.rider({ status: "PENDING" })).profile.id)).code).toBe("NOT_FOUND");
    await db.courierMute.create({ data: { storeId: p.store.id, profileId: p.profile.id, by: "STORE" } });
    expect(must(await get(p.profile.id)).rider).toMatchObject({ muted: true, invite: "Você marcou para não chamar mais João." });
    await db.courierMute.create({ data: { storeId: p.store.id, profileId: p.profile.id, by: "COURIER" } });
    expect(refused(await get(p.profile.id)).code).toBe("NOT_FOUND");
    for (let i = 0; i < 25; i++) await get("nada");
    expect(refused(await get("nada")).code).toBe("LIMIT");
  });

  it("a vaga: candidatos, outro valor, o que falta, quem ficou ocupado, e a mensagem do grupo", async () => {
    const p = await pair();
    const [b, c] = [await w.rider(), await w.rider()];
    const job = await publish(p, { slots: "2", days: [dayKey(2)] });
    const first = await apply(b, job.code, { other: { perCents: 700 } });
    const second = await apply(c, job.code, {}, after(MIN));
    // o terceiro já trabalhou com a loja: vem antes
    const old = await closed(p, { days: [dayKey(9)] });
    await db.courierDay.updateMany({ where: { dealId: old.id }, data: { doorOkAt: NOW } });
    const third = await apply(p, job.code, {}, after(2 * MIN));
    const see = async () => (await S.storeJobView(p.store.id, job.jobId, after(3 * MIN)))!;
    const v = await see();
    expect(v.candidates.map((x) => x.id)).toEqual([third, first, second]);
    expect(v.candidates[1]).toMatchObject({ otherValue: "R$ 7 por entrega", missing: [...MISSING], problem: null, state: "ANSWER" });
    expect(v.candidates[2].otherValue).toBeNull();
    expect(v.job).toMatchObject({ state: "OPEN", candidates: 3, places: [{ taken: 0 }] });
    expect(v.quiet).toBe(false);
    expect(v.groupText.split("\n")).toEqual([
      "Vaga para motoboy em Rinópolis", expect.stringMatching(/^Pizzaria X · \S+, \d\d\/\d\d, das 18h às 23h$/), "R$ 80 a diária + R$ 6 por entrega",
      "Moto própria, gasolina por sua conta. Pagamento no fim do dia.", expect.stringMatching(new RegExp(`^Para se candidatar: http.*/m/${job.code}$`)),
    ]);
    await db.courierProfile.update({ where: { id: b.profile.id }, data: { status: "PAUSED" } });
    expect((await see()).candidates.find((x) => x.id === first)!.problem).toBe("João não pode aceitar trabalho agora.");
    await accept({ ...p, ...c }, second, "STORE", after(3 * MIN));
    const now = await see();
    expect([now.candidates.length, now.chosen.map((x) => x.id), now.job.places[0].taken]).toEqual([2, [second], 1]);
    expect((await S.storeJobs(p.store.id, after(3 * MIN))).open.map((j) => [j.id, j.candidates])).toEqual([[job.jobId, 2]]);
    must(await closeJob(p.store.id, job.jobId, after(4 * MIN)));
    const end = await S.storeJobs(p.store.id, after(4 * MIN));
    expect([end.open, end.ended.map((j) => j.state)]).toEqual([[], ["ENDED"]]);
  });

  it("Chamar agora há 10 minutos sem ninguém", async () => {
    const p = await pair();
    const at = start(0, 17);
    const job = must(await publishJob(p.store.id, form({ kind: "URGENT", days: [dayKey(0)] }), key(), at));
    const quiet = async (ms: number) => (await S.storeJobView(p.store.id, job.jobId, new Date(at.getTime() + ms)))!.quiet;
    expect([await quiet(9 * MIN), await quiet(10 * MIN), await quiet(31 * MIN)]).toEqual([false, true, false]);
  });

  it("convites em pé, com outro valor e de substituto; recusado sai", async () => {
    const p = await pair();
    const a = await invite(p);
    must(await counterDeal(p.profile.id, a, { version: 1, perCents: 900 }, signBy(p.user.id), NOW));
    const b = await invite(p, { days: [dayKey(3)] });
    const list = async () => (await S.storeJobs(p.store.id, NOW)).invites.map((d) => [d.id, d.state]);
    expect(await list()).toEqual(expect.arrayContaining([[a, "ANSWER"], [b, "WAITING"]]));
    must(await declineDeal(b, "COURIER", NOW));
    expect(await list()).toEqual([[a, "ANSWER"]]);
    const c = await closed(p, { days: [dayKey(5)] });
    const sub = await w.rider();
    const r = must(await day.replaceDay(c.days[0].id, boss(p), sub.profile.id, NOW)) as { dealId: string };
    expect(await list()).toContainEqual([r.dealId, "ANSWER"]);
    // enquanto a loja não assina, o substituto não vê nada
    const his = async () => [(await C.courierDeals(sub.profile.id, NOW)).waiting.length, await C.courierDealView(r.dealId, sub.profile.id, NOW), await C.courierContract(r.dealId, sub.profile.id)];
    expect(await his()).toEqual([0, null, null]);
    await accept(p, r.dealId, "STORE", NOW);
    expect(await C.courierDealView(r.dealId, sub.profile.id, NOW)).toMatchObject({ deal: { state: "ANSWER", kind: null } });
    expect(await list()).toContainEqual([r.dealId, "WAITING"]);
  });

  it("Repetir o último devolve o mesmo combinado, em todas as formas; a moto da loja fica lembrada", async () => {
    const { store } = await w.store();
    expect(await S.lastJobForm(store.id)).toEqual({ form: null, storeBike: null });
    const cases = [
      form({ ...storeBike, storeRedPlate: "DECLARED", per: "6,50", min: "100", far: "9,00", snack: "on", cash: "on", cashMax: "50,00", note: "Portão dos fundos" }),
      form({ ...storeBike, bike: "ANY", fuel: "STORE", fuelHelp: "10,00", needsBag: "on" }),
      form({ from: "20:30", to: "01:15", pay: "DAILY", per: "", cardMachine: "on", late: "30,00" }),
      form({ pay: "DELIVERY", daily: "", fuel: "STORE", fuelHelp: "15,00", payWhen: "WEEK", slots: "3" }),
    ];
    for (const [i, input] of cases.entries()) {
      const job = must(await publishJob(store.id, input, key(), after(i * 1000)));
      const last = await S.lastJobForm(store.id);
      const read = must(jobTermsFrom(jobFormSchema.parse({ ...last.form, days: [dayKey(2)] }), store, NOW));
      expect(read.terms).toEqual(parseJobTerms((await db.courierJob.findUniqueOrThrow({ where: { id: job.jobId } })).terms));
      expect(last.storeBike).toMatchObject({ storeModel: "Honda Biz", storePlate: "XYZ9A87", storeDocOk: "YES" });
    }
    expect((await S.lastJobForm(store.id)).form!.slots).toBe("3");
  });

  it("prévia do convite: mesmo contrato, com o motoboy encoberto; e recusa o que o envio recusaria", async () => {
    const p = await pair();
    const pre = (more = {}) => S.previewInvite(p.store.id, p.profile.id, form(more), NOW);
    const ok = must(await pre({ note: "Portão dos fundos" }));
    expect(ok).toMatchObject({ courierName: "João", missing: [...MISSING], contract: { closed: false, number: null } });
    expect(ok.contract.text).toContain('Combinado a mais: "Portão dos fundos".');
    expect(ok.contract.text).toContain("Maria Souza, CPF 111.444.777-35");
    expect(must(await pre(storeBike)).missing).toEqual(["course"]);
    expect(refused(await pre({ ...storeBike, bike: "ANY" })).message).toContain("moto");
    expect((await pre({ daily: "1" })).ok).toBe(false);
    await closed(p);
    expect(refused(await pre()).code).toBe("BUSY");
    expect(await db.courierDeal.count({ where: { storeId: p.store.id } })).toBe(1);
  });

  it("porta: conselhos nos 3 primeiros dias, moto da loja sem placa, e nada fora do dia", async () => {
    const p = await pair();
    const { days } = await closed(p, { days: [2, 3, 4, 5].map(dayKey), ...storeBike, missingAck: ["course"] });
    const door = (i: number, at: Date) => S.doorView(days[i].id, at);
    expect(await door(0, start(1))).toBeNull();
    expect(await door(0, start(2, 9))).toMatchObject({ canCheck: false, firstTime: true, advice: true, plate: null });
    await db.courierDay.updateMany({ where: { id: { in: days.slice(0, 2).map((d) => d.id) } }, data: { doorOkAt: start(2) } });
    expect(await door(2, start(4))).toMatchObject({ canCheck: true, firstTime: false, advice: true });
    await db.courierDay.update({ where: { id: days[2].id }, data: { doorOkAt: start(4) } });
    expect(await door(3, start(5))).toMatchObject({ firstTime: false, advice: false });
    expect(await door(0, start(5))).toBeNull();
    must(await day.cancelDay(days[3].id, boss(p), "OTHER", start(5, 9)));
    expect(await door(3, start(5))).toBeNull();
    expect(text(await door(2, start(4)))).not.toMatch(/8000|R\$|52998|chave-pix/);
  });

  it("dono que vai excluir a conta: dias marcados e acertos sem recebimento confirmado, de todas as lojas dele", async () => {
    const p = await pair();
    expect(await S.storePending(p.owner.id, NOW)).toEqual({ booked: 0, open: 0 });
    const { days } = await closed(p, { days: [2, 3, 4, 5].map(dayKey) });
    expect(await S.storePending(p.owner.id, NOW)).toEqual({ booked: 4, open: 0 });
    const put = (i: number, data: object) => db.courierDay.update({ where: { id: days[i].id }, data });
    await put(0, { doorOkAt: start(2), endedAt: start(2, 23) });
    await put(1, { cancelledAt: start(3, 17), cancelledBy: "STORE", cancelKind: "LATE", lateFeeCents: 2_000 });
    await put(2, { doorOkAt: start(4), endedAt: start(4, 23), receivedAt: start(4, 23) });
    expect(await S.storePending(p.owner.id, start(4, 23.5))).toEqual({ booked: 1, open: 2 });
    expect(await S.storePending(p.user.id, NOW)).toEqual({ booked: 0, open: 0 });
  });

  it("porta: trocou a foto depois da última conferência, pede a CNH de novo; apelido traz só o primeiro nome da CNH", async () => {
    const { promotePhoto } = await import("@/lib/courier/check");
    const p = await pair({ publicName: "Tião", legalName: "Sebastião Pereira" });
    const { days } = await closed(p, { days: [2, 3, 4].map(dayKey) });
    const file = (kind: "PHOTO" | "PHOTO_NEW", createdAt: Date) => db.courierFile.create({ data: { profileId: p.profile.id, kind, type: "image/webp", size: 1, data: Buffer.from([1]), createdAt } });
    await file("PHOTO", NOW);
    const door = (i: number, at: Date) => S.doorView(days[i].id, at);
    const first = (await door(0, start(2)))!;
    expect(first).toMatchObject({ firstTime: true, newPhoto: false, cnhName: "Sebastião" });
    expect(text(first)).not.toContain("Pereira");
    await db.courierDay.update({ where: { id: days[0].id }, data: { doorOkAt: start(2) } });
    expect(await door(1, start(3))).toMatchObject({ firstTime: false, newPhoto: false });
    // mandou antes daquela conferência, mas a foto nova só passou a valer depois
    await file("PHOTO_NEW", start(2, 12));
    await db.$transaction((tx) => promotePhoto(tx, p.profile.id, start(2, 23)));
    expect(await door(1, start(3))).toMatchObject({ firstTime: false, newPhoto: true });
    await db.courierDay.update({ where: { id: days[1].id }, data: { doorOkAt: start(3) } });
    expect(await door(2, start(4))).toMatchObject({ newPhoto: false });
  });

  it("depois da meia-noite: quem começa 0h30 já aparece às 23h", async () => {
    const p = await pair();
    const { days } = await closed(p, { days: [dayKey(3)], from: "00:30", to: "05:00" });
    const at = start(2, 23);
    expect(await S.doorView(days[0].id, at)).toMatchObject({ canCheck: true });
    expect(await S.deskDays(p.store.id, at)).toHaveLength(1);
    expect((await C.courierToday(p.profile.id, at)).map((d) => d.can.arrive)).toEqual([true]);
    expect(await C.courierToday(p.profile.id, start(2, 18))).toEqual([]);
  });
});
