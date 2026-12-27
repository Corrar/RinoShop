/** Rede de motoboys: presença, porta, moto da loja, falta, desmarcar e saída, com a rede ligada e desligada. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { NetworkEvent } from "@/lib/courier/types";
import { dealWorld, MISSING, signBy } from "./courier-deal-kit";
import { closedDeal, dayOf, dealOf, delivery, DAY, HOUR, later, MIN, riderSide, shopSide, STORE_BIKE, type KitDay } from "./courier-day-kit";

const sent: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void sent.push(e) }));

const d = await import("@/lib/courier/day");
const { acceptDeal, declineDeal } = await import("@/lib/courier/deal");
const { courierDeliveries, listCouriers, memberOf } = await import("@/lib/staff");
const { dayViews, isBusy } = await import("@/lib/courier/deal-view");
const { courierRecord, storeRecord } = await import("@/lib/courier/reviews");

const w = dealWorld(`moto-dia-${randomUUID().slice(0, 8)}`);
afterAll(() => w.clean());
beforeEach(async () => {
  sent.length = 0;
  await w.network();
});

const NOW = new Date();
const inMs = (ms: number) => later(NOW, ms);
const kinds = () => sent.map((e) => e.kind);
const no = { ok: false, message: expect.any(String) };
/** loja, motoboy e um contrato de um dia que começou há 1 h */
async function world(day: Partial<KitDay> = {}, more: Parameters<typeof closedDeal>[3] = {}) {
  const [shop, rider] = [await w.store(), await w.rider()];
  const c = await closedDeal(shop, rider, [{ start: inMs(-HOUR), ...day }], more);
  return { shop, rider, s: shopSide(shop), r: riderSide(rider), id: c.day.id, ...c };
}
const SAME = { same: true, vio: false };
/** o dia do jeito que a tela mostra para este lado */
const viewOf = async (id: string, side: "STORE" | "COURIER", now: Date) => (await dayViews([await db.courierDay.findUniqueOrThrow({ where: { id }, include: { deal: true } })], side, now))[0];
const attendant = async (storeId: string) => {
  const u = await w.user("Ana");
  await db.storeStaff.create({ data: { storeId, userId: u.id, role: "ATTENDANT", name: "Ana", joinedAt: new Date() } });
  return { userId: u.id, side: "STORE" as const };
};

describe("você vai? e cheguei", () => {
  it("só o motoboy do dia responde; 'vou' fica gravado uma vez", async () => {
    const x = await world({ start: inMs(5 * HOUR) });
    expect(await d.sayGoing(x.id, x.s, true, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.sayGoing(x.id, riderSide(await w.rider()), true, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.sayGoing("nao-existe", x.r, true, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.sayGoing(x.id, x.r, true, NOW)).toMatchObject({ ok: true });
    expect(await d.sayGoing(x.id, x.r, true, inMs(MIN))).toMatchObject({ ok: true });
    expect((await dayOf(x.id)).goingAt).toEqual(NOW);
  });

  it("'não vou conseguir' libera o dia, com registro, e avisa a loja", async () => {
    const x = await world({ start: inMs(5 * HOUR) });
    expect(await d.sayGoing(x.id, x.r, false, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ cancelledAt: NOW, cancelledBy: "COURIER", cancelKind: "LATE", lateFeeCents: null });
    expect(await d.sayGoing(x.id, x.r, true, NOW)).toMatchObject(no);
    expect(sent).toEqual([{ kind: "DAY_CANCELLED", dayId: x.id }]);
  });

  it("cheguei: de 2 h antes até o fim, e a loja é avisada uma vez", async () => {
    const x = await world({ start: inMs(0) });
    expect(await d.arrive(x.id, x.r, inMs(-2 * HOUR - MIN))).toMatchObject(no);
    expect(await d.arrive(x.id, x.s, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.arrive(x.id, x.r, inMs(-2 * HOUR))).toMatchObject({ ok: true, message: "A loja vai conferir se é você. Depois disso aparecem as entregas." });
    expect(await d.arrive(x.id, x.r, NOW)).toMatchObject({ ok: true });
    expect(kinds()).toEqual(["ARRIVED"]);
    const late = await world({ start: inMs(-6 * HOUR) });
    expect(await d.arrive(late.id, late.r, NOW)).toMatchObject(no);
  });
});

describe("porta", () => {
  it("cedo demais, tarde demais, por outra loja e pelo próprio motoboy: recusado, nada muda", async () => {
    const x = await world({ start: inMs(0) });
    const other = await w.store();
    const before = await dayOf(x.id);
    expect(await d.checkDoor(x.id, x.s, SAME, inMs(-2 * HOUR - MIN))).toMatchObject(no);
    expect(await d.checkDoor(x.id, x.s, SAME, inMs(5 * HOUR + 7 * DAY + MIN))).toMatchObject(no);
    expect(await d.checkDoor(x.id, shopSide(other), SAME, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.checkDoor(x.id, await attendant(other.store.id), SAME, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.checkDoor(x.id, x.r, SAME, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    // nem dizendo que é a loja
    expect(await d.checkDoor(x.id, { userId: x.rider.user.id, side: "STORE" }, SAME, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await dayOf(x.id)).toEqual(before);
    expect(await db.storeStaff.count({ where: { userId: x.rider.user.id } })).toBe(0);
  });

  it("'É ele mesmo': abre o acesso até 2 h depois do fim; repetir não muda nada", async () => {
    const x = await world({ noShowAt: inMs(-MIN) });
    expect(await d.checkDoor(x.id, x.s, { same: true, vio: true }, NOW)).toMatchObject({ ok: true });
    const day = await dayOf(x.id);
    expect(day).toMatchObject({ doorOkAt: NOW, doorOkBy: x.shop.owner.id, vioRead: true, arrivedAt: NOW, noShowAt: null });
    expect(await db.storeStaff.findUniqueOrThrow({ where: { id: day.staffId! } })).toMatchObject({ role: "COURIER", userId: x.rider.user.id, name: "João", endsAt: later(day.endsAt, 2 * HOUR) });
    expect((await listCouriers(x.shop.store.id)).map((c) => c.id)).toEqual([day.staffId]);
    expect(await d.checkDoor(x.id, x.s, SAME, inMs(MIN))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toEqual(day);
  });

  it("atendente também confere; quem já é atendente da loja não vira entregador", async () => {
    const x = await world();
    const ana = await attendant(x.shop.store.id);
    expect(await d.checkDoor(x.id, ana, SAME, NOW)).toMatchObject({ ok: true });
    expect((await dayOf(x.id)).doorOkBy).toBe(ana.userId);
    // o atendente não encerra o dia nem mexe no acerto
    expect(await d.endDay(x.id, ana, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    const y = await world();
    await db.storeStaff.create({ data: { storeId: y.shop.store.id, userId: y.rider.user.id, role: "ATTENDANT", name: "João", joinedAt: new Date() } });
    expect(await d.checkDoor(y.id, y.s, SAME, NOW)).toMatchObject({ ok: false, message: "Esta pessoa já é da sua equipe." });
    expect((await dayOf(y.id)).doorOkAt).toBeNull();
  });

  it("'Não é a mesma pessoa': nenhum endereço, dia encerrado, um caso e uma pausa", async () => {
    const x = await world({ arrivedAt: inMs(-MIN) });
    expect(await d.checkDoor(x.id, x.s, { same: false, vio: false }, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ cancelledAt: NOW, cancelKind: "NOT_SAME_PERSON", cancelledBy: "STORE", doorOkAt: null, staffId: null, lateFeeCents: null });
    expect(await dealOf(x.deal.id)).toMatchObject({ status: "CANCELLED" });
    expect(await memberOf(x.rider.user.id, x.shop.store.slug)).toBeNull();
    const cases = await db.courierCase.findMany({ where: { profileId: x.rider.profile.id } });
    expect(cases).toHaveLength(1);
    expect(cases[0]).toMatchObject({ kind: "IDENTITY", target: "COURIER", storeId: x.shop.store.id, dayId: x.id, autoPaused: true, status: "WAITING_DEFENSE", defenseDue: inMs(5 * DAY) });
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id: x.rider.profile.id } })).toMatchObject({ status: "PAUSED", statusUntil: inMs(72 * HOUR) });
    expect(kinds().sort()).toEqual(["CASE_OPEN", "DAY_CANCELLED"]);
    // tocar de novo não abre outro caso
    expect(await d.checkDoor(x.id, x.s, { same: false, vio: false }, NOW)).toMatchObject(no);
    expect(await db.courierCase.count({ where: { profileId: x.rider.profile.id } })).toBe(1);
  });

  it("'Não é a mesma pessoa' com a pausa da loja já gasta: o acesso que ele tinha aqui acaba na hora, e só aqui", async () => {
    const [shop, other, rider] = [await w.store(), await w.store(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(-6 * HOUR), end: inMs(-HOUR) }, { start: inMs(0), end: inMs(2 * HOUR) }]);
    const next = await closedDeal(other, rider, [{ start: inMs(4 * HOUR) }]);
    await d.checkDoor(c.days[0].id, shopSide(shop), SAME, c.days[0].startsAt);
    await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", storeId: shop.store.id, openedById: shop.owner.id, reason: "THEFT", autoPaused: true, createdAt: inMs(-60 * DAY) } });
    const staffId = (await dayOf(c.days[0].id)).staffId!;
    const o = await delivery(shop.store.id, staffId);
    expect(await d.checkDoor(c.days[1].id, shopSide(shop), { same: false, vio: false }, NOW)).toMatchObject({ ok: true });
    expect(await db.courierProfile.findUniqueOrThrow({ where: { id: rider.profile.id } })).toMatchObject({ status: "APPROVED" });
    expect(await memberOf(rider.user.id, shop.store.slug)).toBeNull();
    expect(await listCouriers(shop.store.id)).toEqual([]);
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).courierId).toBeNull();
    // o almoço fica para o acerto, e o dia na outra loja continua marcado
    expect(await dayOf(c.days[0].id)).toMatchObject({ endedAt: NOW, cancelledAt: null });
    expect(await dayOf(next.day.id)).toMatchObject({ cancelledAt: null });
  });
  it("motoboy pausado por relato grave não passa pela porta; quando a pausa acaba, passa", async () => {
    const x = await world();
    await db.courierProfile.update({ where: { id: x.rider.profile.id }, data: { status: "PAUSED", statusUntil: inMs(HOUR) } });
    expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject(no);
    expect(await d.arrive(x.id, x.r, NOW)).toMatchObject(no);
    expect(await db.storeStaff.count({ where: { userId: x.rider.user.id } })).toBe(0);
    expect(await d.checkDoor(x.id, x.s, SAME, inMs(HOUR + MIN))).toMatchObject({ ok: true });
  });

  it("dois toques ao mesmo tempo: uma linha na equipe e um dia só", async () => {
    const x = await world();
    const ana = await attendant(x.shop.store.id);
    const both = await Promise.all([d.checkDoor(x.id, x.s, SAME, NOW), d.checkDoor(x.id, ana, SAME, NOW)]);
    expect(both.map((r) => r.ok)).toEqual([true, true]);
    expect(await db.storeStaff.count({ where: { storeId: x.shop.store.id, role: "COURIER" } })).toBe(1);
  });
});

describe("moto da loja", () => {
  const OUT = { km: 1_000, fuel: "meio tanque", damage: "risco no tanque" };
  it("um lado escreve, o outro confere; depois disso não muda", async () => {
    const x = await world({}, { terms: { bike: "STORE", storeBike: { ...STORE_BIKE }, fuel: "STORE" } });
    expect(await d.noteBike(x.id, x.s, "OUT", OUT, NOW)).toMatchObject(no); // antes da porta
    await d.checkDoor(x.id, x.s, SAME, NOW);
    expect(await d.agreeBike(x.id, x.r, "OUT", NOW)).toMatchObject(no);
    expect(await d.noteBike(x.id, x.s, "BACK", OUT, NOW)).toMatchObject(no);
    expect(await d.noteBike(x.id, x.s, "OUT", { ...OUT, km: -1 }, NOW)).toMatchObject(no);
    expect(await d.noteBike(x.id, x.s, "OUT", OUT, NOW)).toMatchObject({ ok: true });
    const seen = d.bikeNote((await dayOf(x.id)).bikeOut)!.at;
    expect(await d.agreeBike(x.id, x.s, "OUT", NOW)).toMatchObject(no);
    // a loja mudou depois que o motoboy abriu a tela
    expect(await d.noteBike(x.id, x.s, "OUT", { ...OUT, km: 1_200 }, inMs(MIN))).toMatchObject({ ok: true });
    expect(await d.agreeBike(x.id, x.r, "OUT", inMs(MIN), seen)).toMatchObject({ ...no, code: "STALE" });
    expect(await d.agreeBike(x.id, x.r, "OUT", inMs(2 * MIN))).toMatchObject({ ok: true });
    expect(await d.noteBike(x.id, x.r, "OUT", OUT, inMs(3 * MIN))).toMatchObject(no);
    expect((await dayOf(x.id)).bikeOut).toEqual({ ...OUT, km: 1_200, by: "STORE", at: inMs(MIN).toISOString(), okAt: inMs(2 * MIN).toISOString() });
    // a volta pode ser anotada depois de encerrar, e nunca com menos quilômetros
    await d.endDay(x.id, x.r, inMs(HOUR));
    expect(await d.noteBike(x.id, x.r, "BACK", { ...OUT, km: 1_199 }, inMs(HOUR))).toMatchObject(no);
    expect(await d.noteBike(x.id, x.r, "BACK", { ...OUT, km: 1_260 }, inMs(HOUR))).toMatchObject({ ok: true });
    expect(await d.agreeBike(x.id, x.s, "BACK", inMs(HOUR))).toMatchObject({ ok: true });
  });
  it("com a moto dele não há o que anotar", async () => {
    const x = await world({ doorOkAt: NOW });
    expect(await d.noteBike(x.id, x.s, "OUT", OUT, NOW)).toMatchObject(no);
  });
});

describe("encerrar o dia", () => {
  it("acaba com pedido novo, mantém o aberto, e marca até quando a loja paga", async () => {
    const x = await world();
    expect(await d.endDay(x.id, x.r, NOW)).toMatchObject(no);
    await d.checkDoor(x.id, x.s, SAME, inMs(-MIN));
    const staffId = (await dayOf(x.id)).staffId!;
    const o = await delivery(x.shop.store.id, staffId);
    expect(await d.endDay(x.id, x.r, NOW)).toMatchObject({ ok: true });
    expect(await listCouriers(x.shop.store.id)).toEqual([]);
    expect((await courierDeliveries(staffId, x.shop.store.id)).open.map((p) => p.id)).toEqual([o.id]);
    const day = await dayOf(x.id);
    expect(day.endedAt).toEqual(NOW);
    expect(day.dueAt!.getTime()).toBeGreaterThanOrEqual(day.endsAt.getTime());
    expect(await d.endDay(x.id, x.s, inMs(HOUR))).toMatchObject({ ok: true });
    expect((await dayOf(x.id)).endedAt).toEqual(NOW);
  });

  it("encerrar hoje o dia de ontem não derruba quem já entrou hoje", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(-24 * HOUR) }, { start: inMs(-HOUR) }]);
    const [old, today] = c.days;
    await d.checkDoor(old.id, shopSide(shop), SAME, old.startsAt);
    await d.checkDoor(today.id, shopSide(shop), SAME, NOW);
    expect(await d.endDay(old.id, riderSide(rider), NOW)).toMatchObject({ ok: true });
    expect(await listCouriers(shop.store.id)).toMatchObject([{ until: expect.stringMatching(/^até /) }]);
    // esquecer de encerrar não empurra o prazo de pagamento
    expect((await dayOf(old.id)).dueAt!.getTime()).toBeLessThan(later(old.endsAt, 26 * HOUR).getTime());
  });

  /** ontem ninguém encerrou; hoje ele foi conferido e está com um pedido */
  const forgotten = async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(-7 * DAY) }, { start: inMs(-HOUR) }]);
    const [old, today] = c.days;
    await d.checkDoor(old.id, shopSide(shop), SAME, old.startsAt);
    await d.checkDoor(today.id, shopSide(shop), SAME, NOW);
    const staffId = (await dayOf(today.id)).staffId!;
    return { shop, rider, today, staffId, order: await delivery(shop.store.id, staffId, { status: "NEW" }) };
  };
  it("encerrado cedo por engano: o dono confere de novo e o dia volta, até o fim do horário e antes do acerto", async () => {
    const x = await world();
    await d.checkDoor(x.id, x.s, SAME, inMs(-10 * MIN));
    await d.endDay(x.id, x.r, inMs(-5 * MIN));
    expect((await viewOf(x.id, "STORE", NOW)).can.reopen).toBe(true);
    // quem só confere na porta não desfaz o que o dono pode ter cortado
    expect(await d.checkDoor(x.id, await attendant(x.shop.store.id), SAME, NOW)).toMatchObject({ ok: false, message: expect.stringContaining("dono") });
    expect(await listCouriers(x.shop.store.id)).toEqual([]);
    expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ doorOkAt: inMs(-10 * MIN), endedAt: null, dueAt: null });
    expect(await listCouriers(x.shop.store.id)).toHaveLength(1);
    expect((await viewOf(x.id, "STORE", NOW))).toMatchObject({ stage: "WORKING", can: { reopen: false, end: true } });
  });
  it("não volta: com o acerto enviado, depois do horário, ou com o cadastro dele em conferência", async () => {
    const ended = { doorOkAt: inMs(-HOUR), endedAt: inMs(-MIN) };
    const sentOne = await world({ ...ended, closeVersion: 1, closedBy: "COURIER", totalCents: 100 });
    const late = await world({ start: inMs(-6 * HOUR), ...ended });
    const off = await world(ended);
    await db.courierProfile.update({ where: { id: off.rider.profile.id }, data: { status: "PAUSED", statusUntil: inMs(HOUR) } });
    for (const x of [sentOne, late, off]) {
      expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject(no);
      expect((await dayOf(x.id)).endedAt).toEqual(inMs(-MIN));
    }
    for (const x of [sentOne, late]) expect((await viewOf(x.id, "STORE", NOW)).can.reopen).toBe(false);
  });

  it("encerrado cedo, ele pode fechar outro trabalho no mesmo horário; aí este dia não volta mais", async () => {
    const x = await world({ doorOkAt: inMs(-HOUR), endedAt: inMs(-MIN) });
    const days = [{ start: x.day.startsAt.toISOString(), end: x.day.endsAt.toISOString() }];
    expect(await isBusy(db, x.rider.profile.id, days)).toBe(false);
    const other = await closedDeal(await w.store(), x.rider, [{ start: inMs(HOUR) }]);
    expect(await isBusy(db, x.rider.profile.id, days)).toBe(true);
    expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject({ ok: false, code: "BUSY", message: expect.stringContaining("outro trabalho") });
    expect((await dayOf(x.id)).endedAt).toEqual(inMs(-MIN));
    await db.courierDay.update({ where: { id: other.day.id }, data: { cancelledAt: NOW } });
    expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject({ ok: true });
  });

  it("um dia antigo que ninguém encerrou não segura o acesso de hoje", async () => {
    const x = await forgotten();
    expect(await d.endDay(x.today.id, riderSide(x.rider), NOW)).toMatchObject({ ok: true });
    expect(await listCouriers(x.shop.store.id)).toEqual([]);
    expect((await db.order.findUniqueOrThrow({ where: { id: x.order.id } })).courierId).toBeNull();
    const y = await forgotten();
    expect(await d.cancelDay(y.today.id, shopSide(y.shop), "OTHER", inMs(MIN))).toMatchObject({ ok: true, ended: true });
    expect(await memberOf(y.rider.user.id, y.shop.store.slug)).toBeNull();
    expect((await courierDeliveries(y.staffId, y.shop.store.id)).open).toEqual([]);
  });

  it("jantar cortado: o almoço que ninguém encerrou não segura o acesso; o almoço ainda em andamento, sim, e a resposta diz", async () => {
    const two = async (lunchEnd: number) => {
      const [shop, rider] = [await w.store(), await w.rider()];
      const c = await closedDeal(shop, rider, [{ start: inMs(-5 * HOUR), end: inMs(lunchEnd) }, { start: inMs(HOUR) }]);
      for (const day of c.days) await d.checkDoor(day.id, shopSide(shop), SAME, day === c.days[0] ? day.startsAt : NOW);
      const r = await d.cancelDay(c.days[1].id, shopSide(shop), "OTHER", NOW);
      return { message: r.message, inside: (await memberOf(rider.user.id, shop.store.slug)) !== null };
    };
    expect(await two(-HOUR)).toEqual({ message: expect.stringContaining("o acesso às entregas acabou"), inside: false });
    expect(await two(HOUR)).toEqual({ message: expect.stringContaining("continua até o fim do outro dia"), inside: true });
  });
});

describe("desmarcar", () => {
  const fee = async (left: number, reason = "NO_SERVICE", more: Parameters<typeof world>[1] = {}, day: Partial<KitDay> = {}) => {
    const x = await world({ start: inMs(left), ...day }, more);
    expect(await d.cancelDay(x.id, x.s, reason, NOW)).toMatchObject({ ok: true });
    return dayOf(x.id);
  };

  it("a loja deve o valor com 2 h 59, e não com 3 h 01", async () => {
    expect(await fee(3 * HOUR - MIN)).toMatchObject({ cancelKind: "LATE", cancelledBy: "STORE", lateFeeCents: 3_000, totalCents: 3_000, dueAt: expect.any(Date) });
    expect(await fee(3 * HOUR + MIN)).toMatchObject({ cancelKind: "LATE", lateFeeCents: null, totalCents: null, dueAt: null });
  });
  it("doença não gera cobrança, nem contrato sem a cláusula", async () => {
    expect(await fee(2 * HOUR, "ILLNESS")).toMatchObject({ cancelKind: "LATE", cancelReason: "Doença", lateFeeCents: null });
    expect(await fee(2 * HOUR, "Chuva forte")).toMatchObject({ lateFeeCents: null });
    expect(await fee(2 * HOUR, "NO_SERVICE", { terms: { lateCents: null } })).toMatchObject({ lateFeeCents: null });
  });
  it("chegou e não há serviço: a loja deve", async () => {
    expect(await fee(-MIN, "NO_SERVICE", {}, { arrivedAt: inMs(-2 * MIN) })).toMatchObject({ lateFeeCents: 3_000 });
  });
  it("o motoboy nunca deve nada", async () => {
    const x = await world({ start: inMs(HOUR) });
    await d.cancelDay(x.id, x.r, "OTHER", NOW);
    expect(await dayOf(x.id)).toMatchObject({ cancelledBy: "COURIER", cancelKind: "LATE", lateFeeCents: null });
  });
  it("com 24 h, ou até 15 min depois de fechar sem ele ter chegado: sem registro e sem cobrança", async () => {
    expect(await fee(24 * HOUR)).toMatchObject({ cancelKind: "FREE" });
    expect(await fee(24 * HOUR - MIN)).toMatchObject({ cancelKind: "LATE" });
    expect(await fee(HOUR, "OTHER", { deal: { acceptedAt: inMs(-14 * MIN) } })).toMatchObject({ cancelKind: "FREE", lateFeeCents: null });
    expect(await fee(HOUR, "OTHER", { deal: { acceptedAt: inMs(-16 * MIN) } })).toMatchObject({ cancelKind: "LATE", lateFeeCents: 3_000 });
    expect(await fee(HOUR, "OTHER", { deal: { acceptedAt: inMs(-14 * MIN) } }, { arrivedAt: inMs(-MIN) })).toMatchObject({ cancelKind: "LATE", lateFeeCents: 3_000 });
  });
  it("quem tem dia marcado com alguém pausado desmarca sem registro, dos dois lados", async () => {
    const x = await world({ start: inMs(HOUR) });
    await db.courierProfile.update({ where: { id: x.rider.profile.id }, data: { status: "PAUSED", statusUntil: inMs(HOUR) } });
    await d.cancelDay(x.id, x.s, "OTHER", NOW);
    expect(await dayOf(x.id)).toMatchObject({ cancelKind: "FREE", lateFeeCents: null });
    const y = await world({ start: inMs(HOUR) });
    await db.courierStore.update({ where: { storeId: y.shop.store.id }, data: { pausedAt: NOW, pausedUntil: inMs(HOUR) } });
    await d.cancelDay(y.id, y.r, "OTHER", NOW);
    expect(await dayOf(y.id)).toMatchObject({ cancelKind: "FREE" });
  });
  it("um dia sai sem levar os outros; quando não sobra nenhum, o combinado é cancelado", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(2 * DAY) }, { start: inMs(3 * DAY) }]);
    await d.cancelDay(c.days[1].id, shopSide(shop), "OTHER", NOW);
    expect(await dealOf(c.deal.id)).toMatchObject({ status: "ACCEPTED", lastDayAt: c.days[0].endsAt });
    await d.cancelDay(c.days[0].id, riderSide(rider), "OTHER", NOW);
    expect(await dealOf(c.deal.id)).toMatchObject({ status: "CANCELLED", cancelledBy: "COURIER" });
    // repetir o toque não avisa de novo
    sent.length = 0;
    expect(await d.cancelDay(c.days[0].id, riderSide(rider), "OTHER", NOW)).toMatchObject({ ok: true });
    expect(sent).toEqual([]);
  });
  it("no meio do dia: encerra, corta o acesso na hora e solta os pedidos; o acerto continua", async () => {
    const x = await world();
    await d.checkDoor(x.id, x.s, SAME, NOW);
    const staffId = (await dayOf(x.id)).staffId!;
    const o = await delivery(x.shop.store.id, staffId);
    expect(await d.cancelDay(x.id, x.s, "OTHER", inMs(MIN))).toMatchObject({ ok: true, ended: true });
    expect(await dayOf(x.id)).toMatchObject({ cancelledAt: null, endedAt: inMs(MIN) });
    expect(await memberOf(x.rider.user.id, x.shop.store.slug)).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).courierId).toBeNull();
    expect(await d.sendSettlement(x.id, x.r, { deliveries: 1, far: 0, extraCents: 0, extraNote: "", inssCents: null, version: 0 }, inMs(MIN))).toMatchObject({ ok: true });
  });
  it("antes do toque: diz se fica registro e quanto a loja vai dever, igual ao que cancelar grava", async () => {
    const see = async (left: number, more: Parameters<typeof world>[1] = {}) => {
      const x = await world({ start: inMs(left) }, more);
      const [shop, rider] = [await d.cancelPreview(x.id, x.s, NOW), await d.cancelPreview(x.id, x.r, NOW)];
      expect(await dayOf(x.id)).toMatchObject({ cancelledAt: null, lateFeeCents: null });
      await d.cancelDay(x.id, x.s, "NO_SERVICE", NOW);
      expect(await dayOf(x.id)).toMatchObject({ cancelKind: (shop as { kind: string }).kind, lateFeeCents: (shop as { feeCents: number | null }).feeCents });
      return [shop, rider];
    };
    const late = { kind: "LATE", feeCents: null, feeIfExcusedCents: null };
    const free = { ...late, kind: "FREE" };
    expect(await see(3 * HOUR - MIN)).toEqual([{ ...late, feeCents: 3_000 }, late]);
    expect(await see(3 * HOUR + MIN)).toEqual([late, late]);
    expect(await see(24 * HOUR)).toEqual([free, free]);
    expect(await see(2 * HOUR, { terms: { lateCents: null } })).toEqual([late, late]);
  });
  it("antes do toque: nada para quem não é do dia; do dia que já acabou, diz por quê, e só o que está em andamento vem vazio", async () => {
    const [x, y] = [await world({ start: inMs(HOUR) }), await world({ start: inMs(HOUR) })];
    const desk = await attendant(x.shop.store.id);
    for (const who of [y.s, y.r, { ...x.r, side: "STORE" as const }, desk]) expect(await d.cancelPreview(x.id, who, NOW)).toBeNull();
    for (const id of ["", "nao-existe", "x".repeat(200)]) expect(await d.cancelPreview(id, x.s, NOW)).toBeNull();
    const running = await world({ doorOkAt: inMs(-HOUR) });
    expect(await d.cancelPreview(running.id, running.s, NOW)).toBeNull();
    const over: [Partial<KitDay>, string][] = [
      [{ start: inMs(-6 * HOUR) }, "já passou"],
      [{ doorOkAt: inMs(-HOUR), endedAt: inMs(-MIN) }, "já foi encerrado"],
      [{ noShowAt: inMs(-MIN) }, "anotado como falta"],
      [{ start: inMs(HOUR), cancelledAt: inMs(-MIN), cancelKind: "FREE" }, "já foi desmarcado"],
    ];
    for (const [day, why] of over) {
      const o = await world(day);
      for (const who of [o.s, o.r]) expect(await d.cancelPreview(o.id, who, NOW)).toEqual({ over: expect.stringContaining(why) });
    }
  });
  it("dia que já passou, encerrado ou anotado como falta não se desmarca", async () => {
    const past = await world({ start: inMs(-6 * HOUR) });
    const ended = await world({ doorOkAt: inMs(-HOUR), endedAt: inMs(-MIN) });
    const absent = await world({ noShowAt: inMs(-MIN) });
    for (const x of [past, ended, absent]) expect(await d.cancelDay(x.id, x.s, "OTHER", NOW)).toMatchObject(no);
  });
});

describe("falta", () => {
  it("só 30 min depois do início, sem conferência na porta, e só pela loja", async () => {
    const x = await world({ start: inMs(0) });
    expect(await d.markNoShow(x.id, x.s, inMs(29 * MIN))).toMatchObject(no);
    expect(await d.markNoShow(x.id, x.r, inMs(31 * MIN))).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.markNoShow(x.id, x.s, inMs(30 * MIN))).toMatchObject({ ok: true });
    expect(await d.markNoShow(x.id, x.s, inMs(40 * MIN))).toMatchObject({ ok: true });
    expect((await dayOf(x.id)).noShowAt).toEqual(inMs(30 * MIN));
    expect(kinds()).toEqual(["NO_SHOW"]);
    const y = await world({ doorOkAt: inMs(-MIN) });
    expect(await d.markNoShow(y.id, y.s, NOW)).toMatchObject(no);
  });

  it("ele responde em 48 h, uma vez", async () => {
    const x = await world({ noShowAt: NOW });
    expect(await d.answerNoShow(x.id, x.s, "CAME", NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.answerNoShow(x.id, x.r, "CAME", inMs(48 * HOUR + MIN))).toMatchObject({ ...no, code: "EXPIRED" });
    expect(await d.answerNoShow(x.id, x.r, "CAME", inMs(48 * HOUR - MIN))).toMatchObject({ ok: true });
    expect(await d.answerNoShow(x.id, x.r, "PROBLEM", inMs(HOUR))).toMatchObject(no);
    expect((await dayOf(x.id)).noShowReply).toBe("CAME");
  });

  it("três contestadas de lojas diferentes avisam o dono do Vitraa uma vez; da mesma loja, não", async () => {
    const rider = await w.rider();
    const absent = async (shop: Awaited<ReturnType<typeof w.store>>, h: number) => {
      const c = await closedDeal(shop, rider, [{ start: inMs(-h * HOUR), noShowAt: inMs(-MIN) }]);
      return d.answerNoShow(c.day.id, riderSide(rider), "PROBLEM", NOW);
    };
    const a = await w.store();
    await absent(a, 6);
    await absent(a, 12);
    await absent(await w.store(), 18);
    expect(kinds()).not.toContain("CASE_OPEN");
    await absent(await w.store(), 24);
    expect(kinds().filter((k) => k === "CASE_OPEN")).toHaveLength(1);
    await absent(await w.store(), 30);
    expect(await db.courierCase.count({ where: { profileId: rider.profile.id } })).toBe(1);
    expect(await db.courierCase.findFirstOrThrow({ where: { profileId: rider.profile.id } })).toMatchObject({ openedById: null, storeId: null, defenseDue: null });
  });
});

describe("chegou, e a loja não conferiu na porta", () => {
  /** acabou há 1 h, com "Cheguei" gravado e a porta nunca conferida */
  const over = (more: Parameters<typeof world>[1] = {}, day: Partial<KitDay> = {}) => world({ start: inMs(-6 * HOUR), arrivedAt: inMs(-6 * HOUR), ...day }, more);
  const COUNT = { deliveries: 10, far: 0, extraCents: 0, extraNote: "", inssCents: null, version: 0 };

  it("a loja confirma que ele trabalhou: abre o acerto, sem abrir o acesso; só o dono", async () => {
    const x = await over();
    expect((await viewOf(x.id, "STORE", NOW))).toMatchObject({ stage: "MISSED", open: true, can: { worked: true, door: false, cancel: true } });
    expect((await viewOf(x.id, "COURIER", NOW))).toMatchObject({ open: true, can: { worked: false, cancel: false } });
    expect(await d.checkDoor(x.id, await attendant(x.shop.store.id), SAME, NOW)).toMatchObject(no);
    expect(await d.checkDoor(x.id, x.s, { same: false, vio: false }, NOW)).toMatchObject(no);
    expect(await d.checkDoor(x.id, x.s, SAME, NOW)).toMatchObject({ ok: true, message: expect.stringContaining("acerto") });
    expect(await dayOf(x.id)).toMatchObject({ doorOkAt: NOW, endedAt: NOW, staffId: null, dueAt: expect.any(Date) });
    expect(await db.storeStaff.count({ where: { userId: x.rider.user.id } })).toBe(0);
    expect((await viewOf(x.id, "STORE", NOW))).toMatchObject({ stage: "SETTLE", can: { settle: true, worked: false } });
    expect(await d.sendSettlement(x.id, x.r, COUNT, NOW)).toMatchObject({ ok: true });
    expect(await d.agreeSettlement(x.id, x.s, { version: 1 }, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ totalCents: 14_000 });
  });

  it("ninguém tocou em nada no dia: por 7 dias a loja ainda diz se ele trabalhou ou não apareceu", async () => {
    const never = await over({}, { arrivedAt: null });
    expect((await viewOf(never.id, "STORE", NOW))).toMatchObject({ stage: "MISSED", open: true, can: { worked: true, noShow: true, cancel: false } });
    expect((await viewOf(never.id, "COURIER", NOW))).toMatchObject({ open: false });
    expect(await d.checkDoor(never.id, await attendant(never.shop.store.id), SAME, NOW)).toMatchObject(no);
    const late = later(never.day.endsAt, 7 * DAY + MIN);
    expect((await viewOf(never.id, "STORE", late))).toMatchObject({ open: false, can: { worked: false, noShow: false } });
    expect(await d.checkDoor(never.id, never.s, SAME, late)).toMatchObject(no);
    expect(await d.checkDoor(never.id, never.s, SAME, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(never.id)).toMatchObject({ doorOkAt: NOW, endedAt: NOW, arrivedAt: null, staffId: null });
    // marcou falta por engano, sem ele ter tocado em Cheguei: também volta atrás
    const wrong = await over({}, { arrivedAt: null, noShowAt: inMs(-MIN) });
    expect((await viewOf(wrong.id, "STORE", NOW)).can.worked).toBe(true);
    expect(await d.checkDoor(wrong.id, wrong.s, SAME, NOW)).toMatchObject({ ok: true });
    expect((await dayOf(wrong.id)).noShowAt).toBeNull();
  });

  it("ou diz que não teve serviço: deve o valor combinado, com qualquer motivo; o motoboy não desmarca o que passou", async () => {
    const x = await over();
    expect(await d.cancelDay(x.id, x.r, "OTHER", NOW)).toMatchObject(no);
    expect(await d.cancelPreview(x.id, x.r, NOW)).toEqual({ over: "Este dia já passou." });
    expect(await d.cancelPreview(x.id, x.s, NOW)).toEqual({ kind: "LATE", feeCents: 3_000, feeIfExcusedCents: 3_000 });
    expect(await d.cancelDay(x.id, x.s, "RAIN", NOW)).toMatchObject({ ok: true, message: expect.stringContaining("30") });
    expect(await dayOf(x.id)).toMatchObject({ cancelledBy: "STORE", cancelKind: "LATE", lateFeeCents: 3_000, totalCents: 3_000 });
    expect(await storeRecord(x.shop.store.id, NOW)).toMatchObject({ lateCancels: 1 });
  });

  it("a loja calada: depois do prazo, ele toca em 'ainda não recebi', e a loja precisa responder", async () => {
    const x = await over();
    // o trabalho acabou há 1 h e o prazo é o fim daquele dia: logo depois da meia-noite, NOW já é o dia seguinte
    expect(await d.markUnpaid(x.id, x.r, inMs(-HOUR))).toMatchObject(no);
    const at = inMs(3 * DAY);
    expect((await viewOf(x.id, "COURIER", at)).can.unpaid).toBe(true);
    expect(await d.markUnpaid(x.id, x.r, at)).toMatchObject({ ok: true });
    expect((await viewOf(x.id, "STORE", at)).can.answerUnpaid).toBe(true);
    expect(await d.storeUnpaidLock(x.shop.store.id, later(at, 3 * DAY))).toContain("Falta responder");
    // e ainda pode confirmar o dia
    expect(await d.checkDoor(x.id, x.s, SAME, at)).toMatchObject({ ok: true });
    const never = await over({}, { arrivedAt: null });
    expect((await viewOf(never.id, "COURIER", at)).can.unpaid).toBe(false);
    expect(await d.markUnpaid(never.id, never.r, at)).toMatchObject(no);
  });

  it("'não apareceu' de quem tocou em Cheguei nasce contestado: não vai para o perfil, não tira a queixa dele, e conta para o alerta", async () => {
    const x = await over();
    expect(await d.markNoShow(x.id, x.s, NOW)).toMatchObject({ ok: true, message: expect.stringContaining("Cheguei") });
    expect(await dayOf(x.id)).toMatchObject({ noShowAt: NOW, noShowReply: "CAME" });
    expect((await courierRecord([x.rider.profile.id], inMs(49 * HOUR))).get(x.rider.profile.id)).toMatchObject({ noShows: 0 });
    expect(await d.markUnpaid(x.id, x.r, inMs(3 * DAY))).toMatchObject({ ok: true });
    // a loja se enganou: confirma, e a falta sai
    expect(await d.checkDoor(x.id, x.s, SAME, inMs(3 * DAY))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ noShowAt: null, noShowReply: null, doorOkAt: inMs(3 * DAY) });
    const rider = await w.rider();
    for (const h of [6, 12, 18]) {
      const shop = await w.store();
      const c = await closedDeal(shop, rider, [{ start: inMs(-h * HOUR), arrivedAt: inMs(-h * HOUR) }]);
      await d.markNoShow(c.day.id, shopSide(shop), NOW);
    }
    expect(await db.courierCase.count({ where: { profileId: rider.profile.id, openedById: null } })).toBe(1);
  });
});

describe("saída da loja ou do motoboy", () => {
  const leave = (who: { storeId?: string; profileId?: string }, by: "STORE" | "COURIER" | "ADMIN") => db.$transaction((tx) => d.cancelFutureDays(tx, who, by, NOW));

  it("cancela o que não começou, encerra e corta o que está em andamento, e não mexe no que passou nem nos outros", async () => {
    const [shop, rider, neighbour] = [await w.store(), await w.rider(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(-3 * DAY), doorOkAt: inMs(-3 * DAY), endedAt: inMs(-3 * DAY + HOUR) }, { start: inMs(-HOUR) }, { start: inMs(DAY) }, { start: inMs(2 * DAY) }]);
    const n = await closedDeal(shop, neighbour, [{ start: inMs(DAY) }]);
    await d.checkDoor(c.days[1].id, shopSide(shop), SAME, NOW);
    const staffId = (await dayOf(c.days[1].id)).staffId!;
    const o = await delivery(shop.store.id, staffId);
    const r = await leave({ profileId: rider.profile.id }, "COURIER");
    expect(r.dayIds.sort()).toEqual([c.days[2].id, c.days[3].id].sort());
    expect(r.orderIds).toEqual([o.id]);
    expect(await dayOf(c.days[0].id)).toMatchObject({ cancelledAt: null });
    expect(await dayOf(c.days[1].id)).toMatchObject({ cancelledAt: null, endedAt: NOW });
    expect(await dayOf(c.days[2].id)).toMatchObject({ cancelledAt: NOW, cancelKind: "ADMIN", cancelledBy: "COURIER" });
    expect(await dealOf(c.deal.id)).toMatchObject({ status: "ACCEPTED", lastDayAt: c.days[1].endsAt });
    expect(await dayOf(n.day.id)).toMatchObject({ cancelledAt: null });
    expect(await memberOf(rider.user.id, shop.store.slug)).toBeNull();
    // de novo: nada mais a fazer
    expect((await leave({ profileId: rider.profile.id }, "COURIER")).dayIds).toEqual([]);
  });

  it("encerrado há pouco com pedido aberto também perde o acesso", async () => {
    const x = await world();
    await d.checkDoor(x.id, x.s, SAME, NOW);
    const staffId = (await dayOf(x.id)).staffId!;
    const o = await delivery(x.shop.store.id, staffId);
    await d.endDay(x.id, x.r, NOW);
    expect(await memberOf(x.rider.user.id, x.shop.store.slug)).not.toBeNull();
    expect((await leave({ storeId: x.shop.store.id }, "STORE")).orderIds).toEqual([o.id]);
    expect(await memberOf(x.rider.user.id, x.shop.store.slug)).toBeNull();
  });

  it("loja que sai com menos de 3 h ainda deve o valor; retirada pelo dono do Vitraa, não. Sem dizer de quem, nada", async () => {
    const [a, b] = [await world({ start: inMs(HOUR) }), await world({ start: inMs(HOUR) })];
    expect(await leave({}, "ADMIN")).toEqual({ dayIds: [], orderIds: [] });
    await leave({ storeId: a.shop.store.id }, "STORE");
    await leave({ storeId: b.shop.store.id }, "ADMIN");
    expect(await dayOf(a.id)).toMatchObject({ lateFeeCents: 3_000, cancelledBy: "STORE" });
    expect(await dayOf(b.id)).toMatchObject({ lateFeeCents: null, cancelKind: "ADMIN", cancelledBy: "STORE" });
  });
});

describe("substituto", () => {
  /** contrato de dois dias; o motoboy não pode ir no segundo e indica outro */
  async function sub() {
    const [shop, rider, other] = [await w.store(), await w.rider(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(2 * DAY) }, { start: inMs(3 * DAY) }], { terms: { note: "Entrar pelos fundos" } });
    return { shop, rider, other, s: shopSide(shop), id: c.days[1].id, ...c };
  }
  const swap = async (x: Awaited<ReturnType<typeof sub>>) => {
    const r = await d.replaceDay(x.id, x.s, x.other.profile.id, NOW);
    if (!r.ok) throw new Error(r.message);
    return r.dealId;
  };

  it("o dia sai como substituído, sem falta, e o convite novo tem os mesmos termos, só naquele dia", async () => {
    const x = await sub();
    const dealId = await swap(x);
    expect(await dayOf(x.id)).toMatchObject({ cancelledAt: NOW, cancelKind: "REPLACED", cancelledBy: "STORE", noShowAt: null, lateFeeCents: null });
    expect(await dealOf(x.deal.id)).toMatchObject({ status: "ACCEPTED", lastDayAt: x.days[0].endsAt });
    const deal = await dealOf(dealId);
    expect(deal).toMatchObject({ status: "PROPOSED", waitingFor: "STORE", version: 1, replacesId: x.deal.id, storeId: x.shop.store.id, profileId: x.other.profile.id, acceptedAt: null });
    expect(deal.terms).toEqual({ ...x.terms, days: [x.terms.days[1]] });
    expect(await db.courierDay.count({ where: { dealId } })).toBe(0);
    expect(sent).toEqual([{ kind: "DAY_CANCELLED", dayId: x.id }]);
    // o mesmo toque de novo devolve o mesmo convite
    expect(await d.replaceDay(x.id, x.s, x.other.profile.id, NOW)).toMatchObject({ ok: true, dealId });
    expect(await d.replaceDay(x.id, x.s, (await w.rider()).profile.id, NOW)).toMatchObject(no);
  });

  it("a loja assina, o novo motoboy aceita, e o dia é dele", async () => {
    const x = await sub();
    const dealId = await swap(x);
    const { termsHash } = await dealOf(dealId);
    const i = { dealId, version: 1, termsHash };
    // o novo motoboy não fecha nada antes de a loja assinar
    expect(await acceptDeal({ ...i, side: "COURIER" }, signBy(x.other.user.id, NOW), NOW)).toMatchObject(no);
    expect(await acceptDeal({ ...i, side: "STORE", missingAck: [...MISSING] }, signBy(x.shop.owner.id, NOW), NOW)).toMatchObject({ ok: true, closed: false });
    expect(await acceptDeal({ ...i, side: "COURIER" }, signBy(x.other.user.id, NOW), NOW)).toMatchObject({ ok: true, closed: true });
    expect(await db.courierDay.findMany({ where: { dealId } })).toMatchObject([{ profileId: x.other.profile.id, startsAt: x.days[1].startsAt }]);
  });

  it("o novo recusa: o dia fica sem motoboy", async () => {
    const x = await sub();
    const dealId = await swap(x);
    const { termsHash } = await dealOf(dealId);
    await acceptDeal({ dealId, version: 1, termsHash, side: "STORE", missingAck: [...MISSING] }, signBy(x.shop.owner.id, NOW), NOW);
    expect(await declineDeal(dealId, "COURIER", NOW)).toMatchObject({ ok: true });
    expect(await dealOf(dealId)).toMatchObject({ status: "DECLINED" });
    expect(await dayOf(x.id)).toMatchObject({ cancelKind: "REPLACED" });
    expect(await db.courierDay.count({ where: { deal: { storeId: x.shop.store.id }, cancelledAt: null, startsAt: x.days[1].startsAt } })).toBe(0);
  });

  /** contrato de um dia só, começando daqui a `left`; o valor por desmarcar em cima da hora é R$ 30 */
  const soon = async (left: number, more: Parameters<typeof world>[1] = {}) => ({ ...(await world({ start: inMs(left) }, more)), other: await w.rider() });

  it("sem o pedido dele, trocar em cima da hora é desmarcar: a loja deve o valor, fica no histórico, e o convite novo sai", async () => {
    const x = await soon(HOUR);
    expect(await viewOf(x.id, "STORE", NOW)).toMatchObject({ replaceAsked: null });
    expect(await d.replaceDay(x.id, x.s, x.other.profile.id, NOW)).toMatchObject({ ok: true, dealId: expect.any(String), message: expect.stringContaining("R$ 30") });
    expect(await dayOf(x.id)).toMatchObject({ cancelledBy: "STORE", cancelKind: "LATE", lateFeeCents: 3_000, totalCents: 3_000, dueAt: expect.any(Date) });
    expect(await storeRecord(x.shop.store.id, NOW)).toMatchObject({ lateCancels: 1 });
    expect(await db.courierDeal.count({ where: { replacesId: x.deal.id, profileId: x.other.profile.id } })).toBe(1);
    // com folga, desmarcar já não custa nada: continua "substituído"
    const y = await soon(25 * HOUR);
    expect(await d.replaceDay(y.id, y.s, y.other.profile.id, NOW)).toMatchObject({ ok: true });
    expect(await dayOf(y.id)).toMatchObject({ cancelKind: "REPLACED", lateFeeCents: null });
  });

  it("ele pediu para mandar outro: fica gravado uma vez, a loja é avisada, e a troca sai sem cobrança nem registro", async () => {
    const x = await soon(HOUR);
    expect(await d.askReplace(x.id, x.s, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.askReplace(x.id, riderSide(x.other), NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await viewOf(x.id, "COURIER", NOW)).toMatchObject({ can: { askReplace: true } });
    expect(await d.askReplace(x.id, x.r, NOW)).toMatchObject({ ok: true });
    expect(await d.askReplace(x.id, x.r, inMs(MIN))).toMatchObject({ ok: true });
    expect(sent).toEqual([{ kind: "REPLACE_ASKED", dayId: x.id }]);
    expect(await db.courierEvent.findMany({ where: { dealId: x.deal.id } })).toMatchObject([{ kind: "REPLACE_ASKED", profileId: x.rider.profile.id, storeId: x.shop.store.id, actorId: x.rider.user.id, data: { dayId: x.id } }]);
    // até a loja chamar outra pessoa, o dia continua dele
    expect(await dayOf(x.id)).toMatchObject({ cancelledAt: null });
    expect(await viewOf(x.id, "STORE", NOW)).toMatchObject({ replaceAsked: NOW.toISOString(), can: { askReplace: false } });
    expect(await viewOf(x.id, "COURIER", NOW)).toMatchObject({ can: { askReplace: false } });
    expect(await d.replaceDay(x.id, x.s, x.other.profile.id, inMs(2 * MIN))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ cancelKind: "REPLACED", lateFeeCents: null });
    expect(await storeRecord(x.shop.store.id, NOW)).toMatchObject({ lateCancels: 0 });
  });

  it("o pedido vale só para aquele dia, e não para o que já começou, foi desmarcado ou tem Cheguei", async () => {
    const [shop, rider, other] = [await w.store(), await w.rider(), await w.rider()];
    const c = await closedDeal(shop, rider, [{ start: inMs(HOUR), end: inMs(90 * MIN) }, { start: inMs(2 * HOUR) }]);
    await d.askReplace(c.days[1].id, riderSide(rider), NOW);
    await d.replaceDay(c.days[0].id, shopSide(shop), other.profile.id, NOW);
    expect(await dayOf(c.days[0].id)).toMatchObject({ cancelKind: "LATE", lateFeeCents: 3_000 });
    for (const day of [{ start: inMs(-MIN) }, { start: inMs(HOUR), cancelledAt: NOW, cancelKind: "FREE" }, { start: inMs(HOUR), arrivedAt: NOW }]) {
      const x = await world(day);
      expect(await d.askReplace(x.id, x.r, NOW)).toMatchObject(no);
      expect((await viewOf(x.id, "COURIER", NOW)).can.askReplace).toBe(false);
    }
  });

  it("recusado sem mexer no dia: pelo motoboy, para si mesmo, ocupado, de outro mundo, pausado, inexistente, ou já começado", async () => {
    const x = await sub();
    const before = await dayOf(x.id);
    const busy = await w.rider();
    await closedDeal(await w.store(), busy, [{ start: inMs(3 * DAY + HOUR) }]);
    const tester = await w.rider({ isTest: !x.shop.store.isTest });
    const off = await w.rider({ status: "PAUSED" });
    expect(await d.replaceDay(x.id, riderSide(x.rider), x.other.profile.id, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.replaceDay(x.id, shopSide(await w.store()), x.other.profile.id, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.replaceDay(x.id, x.s, x.rider.profile.id, NOW)).toMatchObject(no);
    expect(await d.replaceDay(x.id, x.s, busy.profile.id, NOW)).toMatchObject({ ...no, code: "BUSY" });
    expect(await d.replaceDay(x.id, x.s, tester.profile.id, NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.replaceDay(x.id, x.s, off.profile.id, NOW)).toMatchObject(no);
    expect(await d.replaceDay(x.id, x.s, "nao-existe", NOW)).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await d.replaceDay(x.id, x.s, x.other.profile.id, inMs(3 * DAY))).toMatchObject(no);
    await db.courierStore.update({ where: { storeId: x.shop.store.id }, data: { pausedAt: NOW } });
    expect(await d.replaceDay(x.id, x.s, x.other.profile.id, NOW)).toMatchObject(no);
    expect(await dayOf(x.id)).toEqual(before);
    expect(await db.courierDeal.count({ where: { replacesId: x.deal.id } })).toBe(0);
  });
});

it("com a rede desligada e a loja pausada e suspensa, o contrato de hoje vai até o fim", async () => {
  const x = await world();
  await w.network("OFF");
  await db.courierStore.update({ where: { storeId: x.shop.store.id }, data: { pausedAt: NOW } });
  await db.store.update({ where: { id: x.shop.store.id }, data: { status: "SUSPENDED" } });
  const t = (min: number) => inMs(min * MIN);
  const steps = [
    await d.arrive(x.id, x.r, t(0)),
    await d.checkDoor(x.id, x.s, SAME, t(1)),
    await d.endDay(x.id, x.r, t(2)),
    await d.sendSettlement(x.id, x.r, { deliveries: 12, far: 0, extraCents: 0, extraNote: "", inssCents: null, version: 0 }, t(3)),
    await d.agreeSettlement(x.id, x.s, { version: 1 }, t(4)),
    await d.markPaid(x.id, x.s, t(5)),
    await d.markReceived(x.id, x.r, t(6)),
  ];
  expect(steps.map((s) => s.ok)).toEqual(steps.map(() => true));
  expect(await dayOf(x.id)).toMatchObject({ totalCents: 15_200, receivedAt: t(6) });
  expect(await dealOf(x.deal.id)).toMatchObject({ status: "DONE" });
});
