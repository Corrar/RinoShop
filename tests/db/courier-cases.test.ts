/** Rede de motoboys: denúncia, pausa automática, defesa, saída da rede, nova análise e "não chamar mais". */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierView } from "@/lib/courier/rules";
import type { NetworkEvent } from "@/lib/courier/types";
import { courierWorld, type TestUser } from "./courier-fixtures";
import { closedDeal, dayOf, delivery, DAY, HOUR, later, MIN, riderSide, shopSide, type Rider, type Shop } from "./courier-day-kit";

const sent: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void sent.push(e) }));

const c = await import("@/lib/courier/cases");
const day = await import("@/lib/courier/day");
const { eraseCourier, purgeCourier } = await import("@/lib/courier/purge");
const { storeCanHire } = await import("@/lib/courier/gate");
const { memberOf } = await import("@/lib/staff");

const tag = `moto-caso-${randomUUID().slice(0, 8)}`;
const w = courierWorld(tag);
let admin: TestUser;
const hashes: string[] = [];
beforeAll(async () => {
  admin = await w.user("Dono do Vitraa", "ADMIN");
  await w.network();
});
beforeEach(() => void (sent.length = 0));
afterAll(async () => {
  await db.courierBan.deleteMany({ where: { cpfHash: { in: hashes } } });
  await w.clean();
});

const NOW = new Date();
const inMs = (ms: number) => later(NOW, ms);
const no = { ok: false, message: expect.any(String) };
const SAID = "Eu estava lá e tenho as mensagens.";
const WHY = "Os dois lados foram ouvidos.";
const theft = (rider: Rider, more = {}) => ({ target: "COURIER" as const, profileId: rider.profile.id, reason: "THEFT", details: "Sumiu com o pedido.", ...more });
const profileOf = (r: Rider) => db.courierProfile.findUniqueOrThrow({ where: { id: r.profile.id } });
const entryOf = (s: Shop) => db.courierStore.findUniqueOrThrow({ where: { storeId: s.store.id } });
const caseOf = (id: string) => db.courierCase.findUniqueOrThrow({ where: { id } });
/** contrato entre os dois com o dia começado há 1 h */
const met = (shop: Shop, rider: Rider) => closedDeal(shop, rider, [{ start: inMs(-HOUR) }]);
async function opened(...a: Parameters<typeof c.openCase>): Promise<string> {
  const r = await c.openCase(...a);
  if (!r.ok) throw new Error(r.message);
  return r.caseId;
}

describe("denúncia", () => {
  it("furto, por quem tem contrato com o dia começado, pausa por 72 h; o tipo aparece, quem relatou não", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const { day: one } = await met(shop, rider);
    const id = await opened(shopSide(shop), theft(rider), NOW);
    expect(await caseOf(id)).toMatchObject({ kind: "REPORT", target: "COURIER", storeId: shop.store.id, profileId: rider.profile.id, dayId: one.id, openedById: shop.owner.id, autoPaused: true, status: "WAITING_DEFENSE", defenseDue: inMs(5 * DAY) });
    const p = await profileOf(rider);
    expect(p).toMatchObject({ status: "PAUSED", statusReason: "Furto ou golpe", statusUntil: inMs(72 * HOUR) });
    expect(courierView(p, inMs(72 * HOUR - MIN)).canAccept).toBe(false);
    expect(courierView(p, inMs(72 * HOUR + MIN)).canAccept).toBe(true);
    // CASE_OPEN já conta a pausa a quem foi pausado: um aviso só
    expect(sent).toEqual([{ kind: "CASE_OPEN", caseId: id }]);
    const [own] = await c.ownCases(riderSide(rider));
    expect(own).toMatchObject({ id, reason: "Furto ou golpe", canDefend: true, closed: false });
    expect(JSON.stringify(own)).not.toContain(shop.store.id);
    expect(JSON.stringify(own)).not.toContain(shop.owner.id);
    expect(JSON.stringify(own)).not.toContain("Sumiu");
  });

  it("a pausa grave corta na hora o acesso em todas as lojas e solta os pedidos", async () => {
    const [shop, elsewhere, rider] = [await w.store(), await w.store(), await w.rider()];
    await closedDeal(shop, rider, [{ start: inMs(-DAY) }]);
    const { day: running } = await met(elsewhere, rider);
    await day.checkDoor(running.id, shopSide(elsewhere), { same: true, vio: false }, NOW);
    const o = await delivery(elsewhere.store.id, (await dayOf(running.id)).staffId);
    await opened(shopSide(shop), theft(rider), NOW);
    expect(await memberOf(rider.user.id, elsewhere.store.slug)).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).courierId).toBeNull();
    expect(await dayOf(running.id)).toMatchObject({ endedAt: NOW, cancelledAt: null });
  });

  it("sem contrato, com o dia ainda por começar, ou por motivo comum: vai para o dono, sem pausar", async () => {
    const [shop, a, b, x] = [await w.store(), await w.rider(), await w.rider(), await w.rider()];
    await closedDeal(shop, b, [{ start: inMs(HOUR) }]);
    await met(shop, x);
    const ids = [await opened(shopSide(shop), theft(a), NOW), await opened(shopSide(shop), theft(b), NOW), await opened(shopSide(shop), theft(x, { reason: "HARASSMENT" }), NOW)];
    for (const id of ids) expect(await caseOf(id)).toMatchObject({ autoPaused: false, status: "OPEN", defenseDue: null });
    for (const r of [a, b, x]) {
      expect((await profileOf(r)).status).toBe("APPROVED");
      // quem foi relatado não fica sabendo de um relato comum
      expect(await c.ownCases(riderSide(r))).toEqual([]);
    }
    expect(sent.map((e) => e.kind)).toEqual(["CASE_OPEN", "CASE_OPEN", "CASE_OPEN"]);
  });

  it("cada loja provoca uma pausa a cada 90 dias, contando a porta", async () => {
    const [shop, a, b, x] = [await w.store(), await w.rider(), await w.rider(), await w.rider()];
    const first = await met(shop, a);
    await day.checkDoor(first.day.id, shopSide(shop), { same: false, vio: false }, NOW);
    await met(shop, b);
    const id = await opened(shopSide(shop), theft(b), inMs(MIN));
    expect(await caseOf(id)).toMatchObject({ autoPaused: false });
    expect((await profileOf(b)).status).toBe("APPROVED");
    await met(shop, x);
    await opened(shopSide(shop), theft(x), inMs(90 * DAY + HOUR));
    expect((await profileOf(x)).status).toBe("PAUSED");
  });

  it("duas denúncias graves da mesma loja ao mesmo tempo: uma pausa só", async () => {
    const [shop, a, b] = [await w.store(), await w.rider(), await w.rider()];
    await met(shop, a);
    await met(shop, b);
    await Promise.all([c.openCase(shopSide(shop), theft(a), NOW), c.openCase(shopSide(shop), theft(b), NOW)]);
    expect(await db.courierCase.count({ where: { storeId: shop.store.id, autoPaused: true } })).toBe(1);
  });

  it("vale igual para a loja: violência relatada pelo motoboy pausa a loja, que não contrata até acabar", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await met(shop, rider);
    const id = await opened(riderSide(rider), { target: "STORE", storeId: shop.store.id, reason: "VIOLENCE", details: "" }, NOW);
    expect(await caseOf(id)).toMatchObject({ autoPaused: true, storeId: shop.store.id, profileId: rider.profile.id });
    expect(await storeCanHire(shop.store.id, inMs(MIN))).toMatchObject(no);
    expect(await storeCanHire(shop.store.id, inMs(72 * HOUR + MIN))).toEqual({ ok: true });
    expect(await c.ownCases(shopSide(shop))).toMatchObject([{ id, reason: "Violência ou ameaça" }]);
  });

  it("5 por dia por conta; motivo inventado, dia de outros e lado trocado são recusados", async () => {
    const [shop, other, rider] = [await w.store(), await w.store(), await w.rider()];
    const { day: theirs } = await met(other, rider);
    expect(await c.openCase(shopSide(shop), theft(rider, { reason: "constructor" }), NOW)).toMatchObject(no);
    expect(await c.openCase(shopSide(shop), theft(rider, { dayId: theirs.id }), NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await c.openCase(shopSide(shop), theft(rider, { storeId: other.store.id }), NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await c.openCase(riderSide(rider), theft(rider), NOW)).toMatchObject(no);
    expect(await c.openCase(shopSide(shop), { target: "STORE", storeId: other.store.id, reason: "OTHER", details: "" }, NOW)).toMatchObject(no);
    expect(await db.courierCase.count({ where: { openedById: shop.owner.id } })).toBe(0);
    // seis toques ao mesmo tempo não furam o limite
    const all = await Promise.all(Array.from({ length: 6 }, () => c.openCase(shopSide(shop), theft(rider, { reason: "OTHER" }), NOW)));
    expect(all.filter((r) => r.ok)).toHaveLength(5);
    expect(all.find((r) => !r.ok)).toMatchObject({ code: "LIMIT" });
    expect(await c.openCase(shopSide(shop), theft(rider, { reason: "OTHER" }), inMs(DAY + MIN))).toMatchObject({ ok: true });
  });
});

describe("defesa e decisão", () => {
  async function pausedCase() {
    const [shop, rider] = [await w.store(), await w.rider({ cpfHash: `${tag}-${randomUUID()}` })];
    hashes.push(rider.profile.cpfHash!);
    const { day: past } = await met(shop, rider);
    const id = await opened(shopSide(shop), theft(rider), NOW);
    sent.length = 0;
    return { shop, rider, past, id };
  }

  it("só quem foi relatado se defende, e só enquanto o caso está aberto", async () => {
    const { shop, rider, id } = await pausedCase();
    expect(await c.sendDefense(id, shop.owner.id, SAID, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await c.sendDefense(id, (await w.rider()).user.id, SAID, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await c.sendDefense(id, rider.user.id, "não", NOW)).toMatchObject(no);
    expect(await c.sendDefense(id, rider.user.id, SAID, NOW)).toMatchObject({ ok: true });
    expect(await c.sendDefense(id, rider.user.id, "Mando também o vídeo.", NOW)).toMatchObject({ ok: true });
    expect(await caseOf(id)).toMatchObject({ status: "OPEN", defense: `${SAID}\n\nMando também o vídeo.` });
    await c.closeCase(admin.id, id, { resolution: WHY, remove: false }, NOW);
    expect(await c.sendDefense(id, rider.user.id, SAID, NOW)).toMatchObject(no);
  });

  it("relato comum: a pessoa não acha o caso nem adivinhando o número", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const id = await opened(shopSide(shop), theft(rider, { reason: "OTHER" }), NOW);
    expect(await c.sendDefense(id, rider.user.id, SAID, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
  });

  it("encerrar sem tirar devolve à rede na hora; outro caso grave aberto segura a pausa", async () => {
    const { shop, rider, id } = await pausedCase();
    expect(await c.closeCase(shop.owner.id, id, { resolution: WHY, remove: false }, NOW)).toMatchObject(no);
    expect(await c.closeCase(admin.id, id, { resolution: " ", remove: false }, NOW)).toMatchObject(no);
    const second = await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: rider.profile.id, reason: "VIOLENCE", status: "WAITING_DEFENSE", defenseDue: inMs(DAY) } });
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: false }, NOW)).toMatchObject({ ok: true });
    expect((await profileOf(rider)).status).toBe("PAUSED");
    expect(await c.closeCase(admin.id, second.id, { resolution: WHY, remove: false }, NOW)).toMatchObject({ ok: true });
    expect(await profileOf(rider)).toMatchObject({ status: "APPROVED", statusUntil: null, statusReason: "" });
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: false }, NOW)).toMatchObject(no);
    expect((await c.ownCases(riderSide(rider))).find((x) => x.id === id)).toMatchObject({ closed: true, resolution: WHY, canDefend: false });
    expect(sent.map((e) => e.kind)).toEqual(["CASE_CLOSED", "CASE_CLOSED"]);
  });

  it("tirar da rede espera os 5 dias; antes, segura a pausa até o prazo da defesa", async () => {
    const { shop, rider, id, past } = await pausedCase();
    const future = await closedDeal(shop, rider, [{ start: inMs(10 * DAY) }]);
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, inMs(DAY))).toMatchObject({ ok: true, removed: false });
    expect(await profileOf(rider)).toMatchObject({ status: "PAUSED", statusUntil: inMs(5 * DAY) });
    expect((await dayOf(future.day.id)).cancelledAt).toBeNull();
    sent.length = 0;
    const when = inMs(5 * DAY + MIN);
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, when)).toMatchObject({ ok: true, removed: true });
    expect(await profileOf(rider)).toMatchObject({ status: "REMOVED", statusReason: WHY, statusUntil: null });
    expect(await dayOf(future.day.id)).toMatchObject({ cancelledAt: when, cancelKind: "ADMIN" });
    expect((await dayOf(past.id)).cancelledAt).toBeNull();
    expect(sent).toEqual(expect.arrayContaining([{ kind: "DAY_CANCELLED", dayId: future.day.id }, { kind: "PROFILE_RESULT", profileId: rider.profile.id }, { kind: "CASE_CLOSED", caseId: id }]));
    // golpe: o mesmo CPF não volta por 2 anos
    const ban = await db.courierBan.findUniqueOrThrow({ where: { cpfHash: rider.profile.cpfHash! } });
    expect(ban.until.getUTCFullYear()).toBe(when.getUTCFullYear() + 2);
    expect(await db.courierEvent.count({ where: { profileId: rider.profile.id, kind: "REMOVED", actorId: admin.id } })).toBe(1);
  });

  it("quem apagou a conta no meio: comprovado o golpe, o CPF fica bloqueado 2 anos; violência não muda o prazo", async () => {
    for (const [reason, years] of [["THEFT", 2], ["VIOLENCE", 0]] as const) {
      const [shop, rider] = [await w.store(), await w.rider({ cpfHash: `teste-${randomUUID()}` })];
      const hash = rider.profile.cpfHash!;
      hashes.push(hash);
      const x = await met(shop, rider);
      const id = await opened(shopSide(shop), theft(rider, { reason, dayId: x.day.id }), NOW);
      await db.$transaction((tx) => eraseCourier(tx, rider.user.id, NOW));
      const before = await db.courierBan.findUniqueOrThrow({ where: { cpfHash: hash } });
      expect(before.reason).toBe(`CASE:${rider.profile.id}`);
      const when = inMs(5 * DAY + MIN);
      expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, when), reason).toMatchObject({ ok: true });
      // a faxina solta o bloqueio de caso encerrado, mas não o de golpe comprovado
      await purgeCourier(when);
      const after = await db.courierBan.findUnique({ where: { cpfHash: hash } });
      expect(after && after.until.getUTCFullYear() - when.getUTCFullYear(), reason).toBe(years || null);
      if (after) expect(after.reason).not.toContain(rider.profile.id);
    }
  });

  it("relato comum: pedir a saída chama a pessoa a se defender, com os 5 dias inteiros", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const id = await opened(shopSide(shop), theft(rider, { reason: "HARASSMENT" }), inMs(-20 * DAY));
    sent.length = 0;
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, NOW)).toMatchObject({ ok: true, removed: false });
    expect(sent).toEqual([{ kind: "CASE_OPEN", caseId: id }]);
    expect(await profileOf(rider)).toMatchObject({ status: "PAUSED", statusReason: "Assédio ou discriminação", statusUntil: inMs(5 * DAY) });
    expect(await c.ownCases(riderSide(rider))).toMatchObject([{ id, defenseDue: inMs(5 * DAY).toISOString() }]);
    // não gasta a pausa automática da loja
    expect((await caseOf(id)).autoPaused).toBe(false);
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, inMs(5 * DAY + MIN))).toMatchObject({ removed: true });
    expect(await db.courierBan.count({ where: { cpfHash: rider.profile.cpfHash ?? "" } })).toBe(0);
  });

  it("loja retirada fica pausada sem data, e os dias marcados caem", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await met(shop, rider);
    const future = await closedDeal(shop, rider, [{ start: inMs(10 * DAY) }]);
    const id = await opened(riderSide(rider), { target: "STORE", storeId: shop.store.id, reason: "VIOLENCE", details: "" }, NOW);
    await c.closeCase(admin.id, id, { resolution: WHY, remove: true }, inMs(6 * DAY));
    expect(await entryOf(shop)).toMatchObject({ pausedAt: inMs(6 * DAY), pausedUntil: null, pauseReason: WHY });
    expect(await storeCanHire(shop.store.id, inMs(300 * DAY))).toMatchObject(no);
    expect(await dayOf(future.day.id)).toMatchObject({ cancelKind: "ADMIN", cancelledBy: "STORE" });
  });
});

describe("nova análise", () => {
  const removed = async () => {
    const rider = await w.rider({ status: "REMOVED", statusReason: WHY });
    await db.courierEvent.create({ data: { kind: "REMOVED", profileId: rider.profile.id, createdAt: NOW } });
    return rider;
  };
  it("até 15 dias depois da decisão, uma vez", async () => {
    const rider = await removed();
    expect(await c.askReview(riderSide(await w.rider()), SAID, NOW)).toMatchObject(no);
    expect(await c.askReview(riderSide(rider), SAID, inMs(15 * DAY + MIN))).toMatchObject({ ...no, code: "EXPIRED" });
    const r = await c.askReview(riderSide(rider), SAID, inMs(15 * DAY - MIN));
    expect(r).toMatchObject({ ok: true });
    expect(await c.askReview(riderSide(rider), SAID, inMs(15 * DAY - MIN))).toMatchObject(no);
    expect(await c.ownCases(riderSide(rider))).toMatchObject([{ appeal: true, said: SAID, canDefend: false }]);
  });
  it("encerrar o pedido não devolve ninguém; só `restore` devolve, e solta o CPF", async () => {
    const rider = await removed();
    const cpfHash = `${tag}-${randomUUID()}`;
    hashes.push(cpfHash);
    await db.courierProfile.update({ where: { id: rider.profile.id }, data: { cpfHash } });
    await db.courierBan.create({ data: { cpfHash, reason: "x", until: inMs(DAY) } });
    const ask = async () => {
      const r = await c.askReview(riderSide(rider), SAID, NOW);
      if (!r.ok) throw new Error(r.message);
      return r.caseId;
    };
    const id = await ask();
    expect(await c.closeCase(admin.id, id, { resolution: WHY, remove: false }, NOW)).toMatchObject({ ok: true });
    expect((await profileOf(rider)).status).toBe("REMOVED");
    await db.courierCase.delete({ where: { id } });
    expect(await c.closeCase(admin.id, await ask(), { resolution: WHY, remove: false, restore: true }, NOW)).toMatchObject({ ok: true });
    expect((await profileOf(rider)).status).toBe("APPROVED");
    expect(await db.courierBan.count({ where: { cpfHash } })).toBe(0);
  });
  it("a loja retirada também pede, e volta", async () => {
    const shop = await w.store({}, { pausedAt: NOW, pauseReason: WHY });
    const r = await c.askReview(shopSide(shop), SAID, inMs(DAY));
    if (!r.ok) throw new Error(r.message);
    expect(await caseOf(r.caseId)).toMatchObject({ kind: "APPEAL", target: "STORE", storeId: shop.store.id });
    await c.closeCase(admin.id, r.caseId, { resolution: WHY, remove: false, restore: true }, inMs(2 * DAY));
    expect(await storeCanHire(shop.store.id, inMs(2 * DAY))).toEqual({ ok: true });
  });
});

it("'não chamar mais' é particular: de quem escolheu, sem aviso, e dá para desfazer", async () => {
  const [shop, rider] = [await w.store(), await w.rider()];
  const pair = [shop.store.id, rider.profile.id] as const;
  expect(await c.setMute("STORE", ...pair, true)).toMatchObject({ ok: true });
  expect(await c.setMute("STORE", ...pair, true)).toMatchObject({ ok: true });
  expect(await c.setMute("COURIER", ...pair, true)).toMatchObject({ ok: true });
  expect(await c.setMute("STORE", ...pair, false)).toMatchObject({ ok: true });
  expect((await db.courierMute.findMany({ where: { profileId: rider.profile.id } })).map((m) => m.by)).toEqual(["COURIER"]);
  expect(await c.setMute("STORE", "nao-existe", rider.profile.id, true)).toMatchObject({ ...no, code: "NOT_FOUND" });
  expect(sent).toEqual([]);
});

it("só o dono do Vitraa libera a trava de pagamento", async () => {
  const [shop, rider] = [await w.store(), await w.rider()];
  await closedDeal(shop, rider, [{ start: inMs(-6 * DAY), doorOkAt: inMs(-6 * DAY), unpaidAt: inMs(-4 * DAY) }]);
  expect(await c.liftUnpaid(shop.owner.id, shop.store.id, NOW)).toMatchObject(no);
  expect(await storeCanHire(shop.store.id, NOW)).toMatchObject(no);
  expect(await c.liftUnpaid(admin.id, shop.store.id, NOW)).toMatchObject({ ok: true });
  expect(await storeCanHire(shop.store.id, NOW)).toEqual({ ok: true });
});
