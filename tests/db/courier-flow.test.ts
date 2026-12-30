/**
 * A rede de motoboys do começo ao fim, só pelos serviços que as telas chamam: do cadastro às avaliações.
 * Avisos, fila e trava de pagamento são os de verdade; de mentira, só quem entrega (push, e-mail e a fila da Vercel).
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import type { ItemKey } from "@/lib/courier/types";
import { courierWorld, type TestUser } from "./courier-fixtures";
import { dayOf, dealOf, delivery, riderSide, shopSide, type Rider, type Shop } from "./courier-day-kit";
import { DAY, form, HOUR, key, MIN, must, PIX, refused, signBy, storeBike } from "./courier-deal-kit";
import { subscribe } from "./courier-ops-kit";

const out = vi.hoisted(() => ({
  push: [] as { to: string; title: string; body: string; url: string }[],
  mail: [] as { to: string; subject: string; text: string }[],
  queue: [] as { topic: string; dayId?: string; delay: number }[],
}));
vi.mock("web-push", () => {
  class WebPushError extends Error {}
  const sendNotification = async (s: { endpoint: string }, body: string) => void out.push.push({ to: s.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => {
    out.mail.push({ to, subject, text });
    return true;
  },
}));
// a folga entre e-mails não interessa aqui
vi.mock("@/lib/email-pace", async () => {
  const { sendEmail } = await import("@/lib/email");
  return { pacedMailer: () => sendEmail };
});
vi.mock("@vercel/queue", async (orig) => ({
  ...(await orig<typeof import("@vercel/queue")>()),
  Queue: class {
    async send(topic: string, message: { dayId?: string }, o: { delaySeconds: number }) {
      out.queue.push({ topic, dayId: message.dayId, delay: o.delaySeconds });
    }
  },
}));

const profile = await import("@/lib/courier/profile");
const { saveCourierFile } = await import("@/lib/courier/files");
const { decideProfile } = await import("@/lib/courier/check");
const deals = await import("@/lib/courier/deal");
const day = await import("@/lib/courier/day");
const { saveReview } = await import("@/lib/courier/reviews");
const { storeCanHire } = await import("@/lib/courier/gate");
const { DAY_TOPIC, handleDay, queueDay } = await import("@/lib/courier/queue");
const store = await import("@/lib/courier/queries-store");
const rider = await import("@/lib/courier/queries-courier");
const { adminQueue } = await import("@/lib/courier/queries-admin");
const { advanceDelivery, assignCourier, courierDeliveries } = await import("@/lib/staff");

const w = courierWorld(`moto-fluxo-${randomUUID().slice(0, 8)}`);
/**
 * Avisos e entrega do pedido usam o relógio de verdade. O turno começa daqui a 1h50: a porta já abriu (2 h antes)
 * e ainda falta o lembrete de 1 h. O que vem depois do turno usa a hora do turno.
 */
const START = new Date(Math.floor(Date.now() / MIN) * MIN + 110 * MIN);
const END = new Date(START.getTime() + 5 * HOUR);
const at = (ms: number, from = START) => new Date(from.getTime() + ms);
const hhmm = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const shift = { days: [localDayKey(START)], from: hhmm(START), to: hhmm(END) };
/** CPFs de exemplo com os dígitos certos, um por motoboy (o CPF não repete na rede) */
const CPFS = ["12345678909", "98765432100", "11122233396"];
const SHEET = { cpf: "MATCH", cnh: "MATCH", face: "MATCH", phone: "MATCH", catA: "MATCH", ear: "MATCH", plate: "MATCH", course: "UNABLE", redPlate: "UNABLE", inspection: "UNABLE" } as const;
/** curso, placa vermelha e vistoria faltam em todos: nada aqui pode parar por isso */
const MISSING: ItemKey[] = ["course", "redPlate", "inspection"];

let admin: TestUser;
let photo: Buffer;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("VERCEL_DEPLOYMENT_ID", "dpl_teste");
  photo = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#c8371f" } }).jpeg().toBuffer();
  admin = await w.user("Dona do Vitraa", "ADMIN");
  await subscribe(admin.id);
});
beforeEach(() => w.network());
afterAll(async () => {
  await w.clean();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

/** o aviso sai depois da resposta da tela: espera ele chegar. Expressão: procura no título e no texto */
const told = (u: TestUser, title: string | RegExp) =>
  vi.waitFor(() => {
    const n = out.push.find((p) => p.to === u.id && (typeof title === "string" ? p.title === title : title.test(`${p.title}\n${p.body}`)));
    if (!n) throw new Error(`sem aviso "${title}"; chegaram: ${out.push.filter((p) => p.to === u.id).map((p) => p.title).join(" | ")}`);
    return n;
  }, 5_000);
const mailTo = (u: TestUser, subject: RegExp) => vi.waitFor(() => expect(out.mail.filter((m) => m.to === u.email).map((m) => m.subject)).toEqual(expect.arrayContaining([expect.stringMatching(subject)])), 5_000);

async function confirmEmail(u: TestUser) {
  must(await profile.sendEmailCode(u.id));
  const code = out.mail.findLast((m) => m.to === u.email)!.text.match(/\b\d{6}\b/)![0];
  must(await profile.confirmEmailCode(u.id, code));
}

/** cadastro completo e aprovado */
async function joinRider(cpf: string, publicName: string): Promise<Rider> {
  const user = await w.user(`${publicName} Pereira`);
  await subscribe(user.id);
  const now = new Date();
  must(await profile.savePart(user.id, 1, { birth: "1995-03-10", catA: "yes", twoYears: "yes", ear: "yes", expires: "2031-08-20", citySlug: "rinopolis" }, now));
  must(
    await profile.savePart(
      user.id, 2,
      { legalName: `${publicName} Pereira`, publicName, cpf, phone: "(18) 90000-0002", hasBike: "yes", bikeBrand: "Honda", bikeModel: "CG 160", bikeColor: "preta", bikeYear: "2019", plate: "abc-1d23", hasBag: "yes", course: "NO", redPlate: "UNKNOWN", inspection: "UNKNOWN", dailyFrom: "", deliveryFrom: "" },
      now,
    ),
  );
  const { id } = await db.courierProfile.findUniqueOrThrow({ where: { userId: user.id }, select: { id: true } });
  for (const kind of ["CNH", "SELFIE", "PHOTO"] as const) must(await saveCourierFile(id, kind, photo));
  const boxes = { truth: "on", documents: "on", terms: "on", liability: "on" };
  // sem o e-mail confirmado não envia
  expect((await profile.submitProfile(user.id, boxes, `10.${randomUUID()}`, now)).ok).toBe(false);
  await confirmEmail(user);
  must(await profile.submitProfile(user.id, boxes, `10.${randomUUID()}`, now));
  expect((await adminQueue(new Date())).toCheck.map((x) => x.profileId)).toContain(id);
  must(await decideProfile(admin.id, { profileId: id, action: "APPROVE", sheet: SHEET, cnhExpires: "2031-08-20" }, new Date()));
  await told(user, "Você está na rede");
  must(await profile.setPix(user.id, PIX));
  must(await deals.saveSafety(id, { contactName: "", contactPhone: "", insurance: "NO", inss: "UNKNOWN" }));
  return { user, profile: await db.courierProfile.findUniqueOrThrow({ where: { id } }) };
}

/** loja que pediu entrada e entrou */
async function joinStore(name: string): Promise<Shop> {
  const s = await w.store({ isTest: false, name }, null);
  await subscribe(s.owner.id);
  await confirmEmail(s.owner);
  must(await profile.askStoreEntry(s.store.id, s.owner.id, { signerName: "Maria Souza", signerCpf: "111.444.777-35", terms: "on" }));
  // nada contra ela: entra na hora, sem esperar o dono do Vitraa
  must(await storeCanHire(s.store.id, new Date()));
  await told(s.owner, new RegExp(`${name} entrou na rede`));
  return s;
}

/** convite da loja, aceito e fechado pelo motoboy, no mesmo dia do turno */
async function invite(shop: Shop, r: Rider) {
  const input = form(shift);
  const seen = must(await store.previewInvite(shop.store.id, r.profile.id, input, new Date()));
  expect(seen.missing).toEqual(MISSING);
  const { dealId } = must(await deals.sendInvite(shop.store.id, r.profile.id, { ...input, missingAck: seen.missing }, signBy(shop.owner.id, new Date()), key(), new Date()));
  await told(r.user, `${shop.store.name} te convidou`);
  return dealId;
}
async function accept(r: Rider, dealId: string) {
  const { deal } = (await rider.courierDealView(dealId, r.profile.id, new Date()))!;
  return deals.acceptDeal({ dealId, side: "COURIER", version: deal.version, termsHash: deal.termsHash }, signBy(r.user.id, new Date()), new Date());
}

/** contrato fechado: os dois são avisados, com cópia por e-mail, e quem assinou a menos de 3 h já disse que vai: nenhum lembrete entra na fila */
async function closedFor(shop: Shop, r: Rider, dealId: string) {
  const d = await db.courierDeal.findUniqueOrThrow({ where: { id: dealId }, include: { days: true, signatures: true } });
  expect([d.status, d.days.length, d.signatures.map((s) => s.side).sort()]).toEqual(["ACCEPTED", 1, ["COURIER", "STORE"]]);
  await told(shop.owner, `Contrato fechado com ${r.profile.publicName}`);
  await told(r.user, `Contrato fechado com ${shop.store.name}`);
  await mailTo(shop.owner, /Contrato fechado/);
  await mailTo(r.user, /Contrato fechado/);
  const dayId = d.days[0].id;
  expect(d.days[0].goingAt).toEqual(d.acceptedAt);
  expect(out.queue.filter((q) => q.dayId === dayId)).toEqual([]);
  // os dois leem o mesmo contrato, com o mesmo código
  const [mine, theirs] = [await store.storeContract(dealId, shop.store.id), await rider.courierContract(dealId, r.profile.id)];
  expect(mine).toMatchObject({ closed: true, code: d.contractHash });
  expect(theirs?.code).toBe(mine!.code);
  return dayId;
}

/** chegou, foi conferido na porta e ganhou o acesso às entregas */
async function door(shop: Shop, r: Rider, dayId: string) {
  const now = new Date();
  must(await day.arrive(dayId, riderSide(r), now));
  await told(shop.owner, `${r.profile.publicName} chegou`);
  // antes da porta ele não é da equipe
  expect(await db.storeStaff.count({ where: { storeId: shop.store.id, userId: r.user.id } })).toBe(0);
  must(await day.checkDoor(dayId, shopSide(shop), { same: true, vio: true }, now));
  return (await dayOf(dayId)).staffId!;
}
/** pedido do app levado por ele até "Entregue" */
async function carry(shop: Shop, r: Rider, staffId: string) {
  const { id } = await delivery(shop.store.id, null);
  await assignCourier(shop.store.id, id, staffId);
  expect((await courierDeliveries(staffId, shop.store.id)).open.map((o) => o.id)).toContain(id);
  expect(await advanceDelivery(r.user.id, id, "ACCEPTED")).toBe("READY");
  // na porta, o cliente diz o código
  const { code } = await db.orderHandoff.findUniqueOrThrow({ where: { orderId: id } });
  expect(await advanceDelivery(r.user.id, id, "READY", code)).toBe("COMPLETED");
}

/** encerra o dia, a loja manda a conta e o motoboy confere */
async function settle(shop: Shop, r: Rider, dayId: string, total: number, extra = { extraCents: 0, extraNote: "" }) {
  must(await day.endDay(dayId, shopSide(shop), END));
  const { settle: table } = (await store.storeDealView((await dayOf(dayId)).dealId, shop.store.id, END))!.days[0];
  expect(table).toMatchObject({ appCount: 2, by: null, agreed: false });
  must(await day.sendSettlement(dayId, shopSide(shop), { deliveries: table!.appCount, far: 0, ...extra, inssCents: null, version: table!.version }, END));
  await told(r.user, "Confira o acerto");
  // sem os dois confirmarem não há o que pagar
  expect((await day.markPaid(dayId, shopSide(shop), END)).ok).toBe(false);
  const seen = (await rider.courierDealView((await dayOf(dayId)).dealId, r.profile.id, END))!.days[0].settle!;
  expect(seen).toMatchObject({ by: "STORE", totalCents: total });
  must(await day.agreeSettlement(dayId, riderSide(r), { version: seen.version }, END));
  await told(shop.owner, "Acerto conferido");
}
async function pay(shop: Shop, r: Rider, dayId: string, now = at(10 * MIN, END)) {
  const { dealId } = await dayOf(dayId);
  expect((await store.storeDealView(dealId, shop.store.id, now))!.pix?.key).toBe(PIX);
  must(await day.markPaid(dayId, shopSide(shop), now));
  must(await day.markReceived(dayId, riderSide(r), now));
  await told(shop.owner, "Pagamento confirmado");
  // pago: a loja deixa de ver o Pix dele
  expect((await store.storeDealView(dealId, shop.store.id, now))!.pix).toBeNull();
}
async function review(shop: Shop, r: Rider, dealId: string, now = at(HOUR, END)) {
  const good = { asAgreed: true, goodWork: true, again: true };
  must(await saveReview(dealId, "STORE", good, now));
  must(await saveReview(dealId, "COURIER", good, now));
  expect(await db.courierReview.count({ where: { dealId } })).toBe(2);
  expect((await rider.courierDealView(dealId, r.profile.id, now))!.days[0]).toMatchObject({ stage: "DONE", open: false });
}

describe("a rede inteira, só pelos serviços", () => {
  it("convite: do cadastro às avaliações", async () => {
    const shop = await joinStore("Pizzaria Um");
    const r = await joinRider(CPFS[0], "João");

    const dealId = await invite(shop, r);
    // só a assinatura da loja não fecha nada
    expect((await dealOf(dealId)).status).toBe("PROPOSED");
    expect(must(await accept(r, dealId)).closed).toBe(true);
    const dayId = await closedFor(shop, r, dealId);

    // como se tivesse assinado dias antes: sem "Vou", o lembrete de 1 hora entra na fila
    await db.courierDay.update({ where: { id: dayId }, data: { goingAt: null } });
    expect(await queueDay(dayId)).toBe(true);
    const wait = Math.round((START.getTime() - HOUR - Date.now()) / 1000);
    expect(out.queue.filter((q) => q.dayId === dayId)).toEqual([{ topic: DAY_TOPIC, dayId, delay: expect.any(Number) }]);
    expect(Math.abs(out.queue.find((q) => q.dayId === dayId)!.delay - wait)).toBeLessThanOrEqual(1);
    // a fila entrega a mensagem na hora certa: um lembrete só, mesmo repetida, e a loja fica sabendo
    expect(await handleDay(dayId, at(-HOUR))).toBe("sent");
    await told(r.user, /Você ainda não confirmou\. Você vai\?/);
    await told(shop.owner, "João ainda não confirmou");
    expect(await handleDay(dayId, at(-HOUR))).toBe("skipped");
    must(await day.sayGoing(dayId, riderSide(r), true, at(-50 * MIN)));

    const staffId = await door(shop, r, dayId);
    await carry(shop, r, staffId);
    await carry(shop, r, staffId);
    // R$ 80 + 2 × R$ 6
    await settle(shop, r, dayId, 9_200);
    await pay(shop, r, dayId);
    await review(shop, r, dealId);
    expect((await dealOf(dealId)).status).toBe("DONE");
  });

  it("vaga aberta, com outro valor e a moto da loja", async () => {
    const shop = await joinStore("Pizzaria Dois");
    const r = await joinRider(CPFS[1], "Pedro");

    const { jobId, code } = must(await deals.publishJob(shop.store.id, form({ ...shift, ...storeBike, bike: "ANY" }), key(), new Date()));
    await told(r.user, /Pizzaria Dois/);
    expect((await rider.jobsForCourier(r.profile.id, new Date())).jobs.map((j) => j.code)).toContain(code);
    const choices = { starts: [START.toISOString()], bike: "STORE" as const, other: { dailyCents: 9_000 } };
    must(await rider.previewApply(r.profile.id, code, choices, new Date()));
    const { dealId } = must(await deals.applyToJob(r.profile.id, code, choices, signBy(r.user.id, new Date()), key(), new Date()));
    await told(shop.owner, "Pedro quer a sua vaga");

    const c = (await store.storeJobView(shop.store.id, jobId, new Date()))!.candidates[0];
    expect(c).toMatchObject({ id: dealId, countered: true, problem: null, otherValue: expect.stringContaining("90") });
    must(await deals.acceptDeal({ dealId, side: "STORE", version: c.version, termsHash: c.termsHash, missingAck: c.missing }, signBy(shop.owner.id, new Date()), new Date()));
    const dayId = await closedFor(shop, r, dealId);
    expect((await dealOf(dealId)).terms).toMatchObject({ bike: "STORE", dailyCents: 9_000, perCents: 600 });

    const staffId = await door(shop, r, dayId);
    const note = { km: 12_000, fuel: "meio tanque", damage: "" };
    must(await day.noteBike(dayId, shopSide(shop), "OUT", note, new Date()));
    must(await day.agreeBike(dayId, riderSide(r), "OUT", new Date()));
    await carry(shop, r, staffId);
    await carry(shop, r, staffId);
    must(await day.noteBike(dayId, riderSide(r), "BACK", { ...note, km: 12_045 }, END));
    must(await day.agreeBike(dayId, shopSide(shop), "BACK", END));
    // R$ 90 + 2 × R$ 6 + R$ 5 de extra
    await settle(shop, r, dayId, 10_700, { extraCents: 500, extraNote: "Ficou mais um pouco" });
    await pay(shop, r, dayId);
    await review(shop, r, dealId);
  });

  it("a rede é desligada no meio: nada novo começa, e o que foi fechado vai até o fim, com a trava de pagamento", async () => {
    const shop = await joinStore("Pizzaria Três");
    const r = await joinRider(CPFS[2], "Lucas");
    const dealId = await invite(shop, r);
    must(await accept(r, dealId));
    const dayId = await closedFor(shop, r, dealId);
    const later = { ...form(shift), days: [localDayKey(at(2 * DAY))] };
    const pending = must(await deals.sendInvite(shop.store.id, r.profile.id, { ...later, missingAck: MISSING }, signBy(shop.owner.id, new Date()), key(), new Date())).dealId;

    await w.network("OFF");
    expect((await deals.publishJob(shop.store.id, later, key(), new Date())).ok).toBe(false);
    expect((await deals.sendInvite(shop.store.id, r.profile.id, { ...later, missingAck: MISSING }, signBy(shop.owner.id, new Date()), key(), new Date())).ok).toBe(false);
    expect((await accept(r, pending)).ok).toBe(false);
    expect(await db.courierDay.count({ where: { profileId: r.profile.id } })).toBe(1);
    const novo = await w.user("Novo");
    expect((await profile.savePart(novo.id, 1, { birth: "1995-03-10", catA: "yes", twoYears: "yes", ear: "yes", expires: "2031-08-20", citySlug: "rinopolis" }, new Date())).ok).toBe(false);

    const staffId = await door(shop, r, dayId);
    await carry(shop, r, staffId);
    await carry(shop, r, staffId);
    await settle(shop, r, dayId, 9_200);

    // a loja não paga no prazo e não responde
    const late = at(2 * DAY, END);
    must(await day.markUnpaid(dayId, riderSide(r), late));
    await told(shop.owner, "Pagamento ainda não confirmado");
    await w.network("ON");
    must(await storeCanHire(shop.store.id, at(DAY, late)));
    const locked = at(3 * DAY, late);
    const next = { ...form(shift), days: [localDayKey(at(2 * DAY, locked))], missingAck: MISSING };
    expect(refused(await deals.sendInvite(shop.store.id, r.profile.id, next, signBy(shop.owner.id, locked), key(), locked)).message).toMatch(/ainda não recebeu o pagamento/);

    // com a rede desligada de novo ela ainda paga, e a trava sai
    await w.network("OFF");
    await pay(shop, r, dayId, locked);
    await review(shop, r, dealId, locked);
    await w.network("ON");
    must(await deals.sendInvite(shop.store.id, r.profile.id, next, signBy(shop.owner.id, locked), key(), locked));
  });
});
