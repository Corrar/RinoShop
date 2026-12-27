/** Rede de motoboys: as três perguntas, quando aparecem, e o histórico de cada lado. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { courierRecord, saveReview, storeRecord } from "@/lib/courier/reviews";
import { courierWorld } from "./courier-fixtures";
import { closedDeal, DAY, HOUR, later, MIN, type KitDay, type Rider, type Shop } from "./courier-day-kit";

const w = courierWorld(`moto-aval-${randomUUID().slice(0, 8)}`);
afterAll(() => w.clean());

const NOW = new Date("2027-03-20T15:00:00Z");
const GOOD = { asAgreed: true, goodWork: true, again: true };
const ago = (days: number) => later(NOW, -days * DAY);
const worked = (days: number, more: Partial<KitDay> = {}): KitDay => ({ start: ago(days), doorOkAt: ago(days), endedAt: later(ago(days), 5 * HOUR), ...more });
/** combinado de um dia, trabalhado há `days` dias, com as respostas pedidas */
async function reviewed(shop: Shop, rider: Rider, days: number, by: ("STORE" | "COURIER")[], again = true) {
  const d = await closedDeal(shop, rider, [worked(days)]);
  await db.courierReview.createMany({ data: by.map((side) => ({ dealId: d.deal.id, by: side, ...GOOD, again })) });
  return d;
}
const record = async (rider: Rider, now = NOW) => (await courierRecord([rider.profile.id], now)).get(rider.profile.id)!;

describe("responder às três perguntas", () => {
  it("cada lado responde uma vez, do fim do último dia até 7 dias depois", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const start = ago(1);
    const { deal } = await closedDeal(shop, rider, [worked(1, { receivedAt: later(start, 5 * HOUR) })]);
    const end = later(start, 5 * HOUR);
    expect(await saveReview(deal.id, "STORE", GOOD, later(end, -MIN))).toMatchObject({ ok: false });
    expect(await saveReview(deal.id, "COURIER", GOOD, later(end, 7 * DAY + MIN))).toMatchObject({ ok: false });
    expect(await saveReview(deal.id, "STORE", GOOD, later(end, MIN))).toMatchObject({ ok: true });
    // o mesmo toque de novo não é erro; mudar a resposta é
    expect(await saveReview(deal.id, "STORE", GOOD, later(end, MIN))).toMatchObject({ ok: true });
    expect(await saveReview(deal.id, "STORE", { ...GOOD, again: false }, later(end, MIN))).toMatchObject({ ok: false });
    expect(await saveReview(deal.id, "COURIER", GOOD, later(end, 7 * DAY - MIN))).toMatchObject({ ok: true });
    expect(await db.courierReview.count({ where: { dealId: deal.id } })).toBe(2);
  });

  it("o motoboy só responde depois de receber, ou quando passa o prazo do pagamento; a loja, no fim do dia", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const start = ago(1), end = later(start, 5 * HOUR), due = later(end, 6 * DAY);
    const deal = async (more: Partial<KitDay>) => (await closedDeal(shop, rider, [worked(1, { dueAt: due, ...more })])).deal.id;
    const say = async (id: string, by: "STORE" | "COURIER", now: Date) => (await saveReview(id, by, GOOD, now)).ok;
    const open = await deal({});
    expect(await saveReview(open, "COURIER", GOOD, later(end, HOUR))).toMatchObject({ ok: false, message: "Responda depois de receber, ou quando passar o prazo do pagamento." });
    expect(await say(open, "STORE", later(end, HOUR))).toBe(true);
    // os 7 dias dele contam do prazo, não do fim do dia
    expect(await say(open, "COURIER", later(due, 7 * DAY + MIN))).toBe(false);
    expect(await say(open, "COURIER", later(due, 7 * DAY - MIN))).toBe(true);
    const got = await deal({ receivedAt: later(end, 2 * HOUR) });
    expect([await say(got, "COURIER", later(end, HOUR)), await say(got, "COURIER", later(end, 3 * HOUR))]).toEqual([false, true]);
    // sem nada a receber (faltou, ou o acerto fechou em zero), vale o fim do dia
    expect(await say(await deal({ agreedAt: end, totalCents: 0 }), "COURIER", later(end, MIN))).toBe(true);
    expect(await say(await deal({ doorOkAt: null, endedAt: null, dueAt: null }), "COURIER", later(end, MIN))).toBe(true);
  });

  it("a resposta da loja não entra no histórico enquanto o motoboy ainda pode responder", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await reviewed(shop, rider, 40, ["STORE", "COURIER"]);
    await reviewed(shop, rider, 38, ["STORE", "COURIER"]);
    const { deal, day } = await closedDeal(shop, rider, [worked(9, { dueAt: later(ago(9), 8 * DAY) })]);
    await db.courierReview.create({ data: { dealId: deal.id, by: "STORE", ...GOOD } });
    expect((await record(rider)).reviewed).toBe(0);
    expect((await record(rider, later(day.dueAt!, 7 * DAY + MIN))).reviewed).toBe(3);
  });

  it("combinado inteiro desmarcado ou nunca fechado não tem o que avaliar", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const off = await closedDeal(shop, rider, [{ start: ago(1), cancelledAt: ago(2), cancelledBy: "STORE", cancelKind: "FREE" }], { deal: { status: "CANCELLED" } });
    expect(await saveReview(off.deal.id, "STORE", GOOD, NOW)).toMatchObject({ ok: false });
    const open = await closedDeal(shop, rider, [worked(1)], { deal: { status: "PROPOSED" } });
    expect(await saveReview(open.deal.id, "STORE", GOOD, NOW)).toMatchObject({ ok: false });
    expect(await saveReview("nao-existe", "STORE", GOOD, NOW)).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});

describe("histórico do motoboy", () => {
  it("2 combinados avaliados ficam escondidos; com 3 aparecem", async () => {
    const [shop, other, rider] = [await w.store(), await w.store(), await w.rider()];
    await reviewed(shop, rider, 20, ["STORE", "COURIER"]);
    await reviewed(shop, rider, 18, ["STORE", "COURIER"]);
    expect(await record(rider)).toEqual({ days: 2, stores: 1, reviewed: 0, again: 0, noShows: 0 });
    await reviewed(other, rider, 16, ["STORE", "COURIER"], false);
    expect(await record(rider)).toEqual({ days: 3, stores: 2, reviewed: 3, again: 2, noShows: 0 });
  });

  it("resposta de um lado só aparece depois de 7 dias", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await reviewed(shop, rider, 20, ["STORE", "COURIER"]);
    await reviewed(shop, rider, 18, ["STORE", "COURIER"]);
    const last = await reviewed(shop, rider, 3, ["STORE"]);
    const end = last.day.endsAt;
    await db.courierDay.update({ where: { id: last.day.id }, data: { receivedAt: end } });
    expect((await record(rider, later(end, 7 * DAY - MIN))).reviewed).toBe(0);
    expect((await record(rider, later(end, 7 * DAY + MIN))).reviewed).toBe(3);
  });

  it("combinado com denúncia aberta não conta; fechada a denúncia, volta a contar", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await reviewed(shop, rider, 20, ["STORE", "COURIER"]);
    await reviewed(shop, rider, 18, ["STORE", "COURIER"]);
    const d = await reviewed(shop, rider, 16, ["STORE", "COURIER"], false);
    const c = await db.courierCase.create({ data: { kind: "REPORT", target: "COURIER", profileId: rider.profile.id, storeId: shop.store.id, dayId: d.day.id, reason: "OTHER" } });
    expect((await record(rider)).reviewed).toBe(0);
    await db.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED" } });
    expect(await record(rider)).toMatchObject({ reviewed: 3, again: 2 });
  });

  it("falta só conta sem resposta depois de 48 h, e por 12 meses", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const mark = later(NOW, -48 * HOUR);
    await closedDeal(shop, rider, [{ start: later(mark, -HOUR), noShowAt: mark }]);
    expect((await record(rider, later(NOW, -MIN))).noShows).toBe(0);
    expect((await record(rider, later(NOW, MIN))).noShows).toBe(1);
    expect((await record(rider, later(mark, 364 * DAY))).noShows).toBe(1);
    expect((await record(rider, later(mark, 366 * DAY))).noShows).toBe(0);
    await db.courierDay.updateMany({ where: { profileId: rider.profile.id }, data: { noShowReply: "CAME" } });
    expect((await record(rider, later(NOW, MIN))).noShows).toBe(0);
  });

  it("dia desmarcado ou sem conferência na porta não é dia realizado; quem não tem nada vem zerado", async () => {
    const [shop, rider, fresh] = [await w.store(), await w.rider(), await w.rider()];
    await closedDeal(shop, rider, [worked(5), { start: ago(4) }, { start: ago(3), cancelledAt: ago(4), cancelledBy: "COURIER", cancelKind: "LATE" }]);
    const all = await courierRecord([rider.profile.id, fresh.profile.id], NOW);
    expect(all.get(rider.profile.id)!.days).toBe(1);
    expect(all.get(fresh.profile.id)).toEqual({ days: 0, stores: 0, reviewed: 0, again: 0, noShows: 0 });
    expect(await courierRecord([], NOW)).toEqual(new Map());
  });
});

describe("histórico da loja", () => {
  it("pagamentos confirmados de quantos venceram, e quantas vezes desmarcou em cima da hora", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const agreed = { agreedAt: ago(9), totalCents: 15_200 };
    await closedDeal(shop, rider, [
      worked(10, { ...agreed, dueAt: ago(9), paidAt: ago(9), receivedAt: ago(9) }),
      worked(8, { ...agreed, dueAt: ago(7), paidAt: ago(7) }),
      // ainda no prazo: não entra na conta
      worked(1, { ...agreed, dueAt: later(NOW, HOUR) }),
      { start: ago(6), cancelledAt: later(ago(6), -2 * HOUR), cancelledBy: "STORE", cancelKind: "LATE" },
      { start: ago(5), cancelledAt: later(ago(5), -5 * HOUR), cancelledBy: "STORE", cancelKind: "LATE" },
      { start: ago(4), cancelledAt: later(ago(4), -2 * HOUR), cancelledBy: "COURIER", cancelKind: "LATE" },
    ]);
    expect(await storeRecord(shop.store.id, NOW)).toEqual({ days: 3, paid: 1, toPay: 2, reviewed: 0, again: 0, lateCancels: 1 });
  });

  it("queixa de falta de pagamento sem acerto entra em toPay; valor de desmarque também", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await closedDeal(shop, rider, [
      worked(10, { dueAt: ago(9), unpaidAt: ago(8) }),
      { start: ago(6), cancelledAt: later(ago(6), -2 * HOUR), cancelledBy: "STORE", cancelKind: "LATE", lateFeeCents: 3_000, totalCents: 3_000, dueAt: ago(5), receivedAt: ago(5) },
    ]);
    expect(await storeRecord(shop.store.id, NOW)).toMatchObject({ paid: 1, toPay: 2 });
  });

  it("quem excluiu a conta sem confirmar nem reclamar sai da conta de pagamentos", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    const agreed = { agreedAt: ago(9), totalCents: 15_200, dueAt: ago(9), profileId: null };
    await closedDeal(shop, rider, [worked(10, { ...agreed, paidAt: ago(9) }), worked(9, { ...agreed, receivedAt: ago(8) }), worked(8, { ...agreed, unpaidAt: ago(6) })]);
    expect(await storeRecord(shop.store.id, NOW)).toMatchObject({ days: 3, paid: 1, toPay: 2 });
  });

  it("as respostas dos motoboys seguem a mesma regra de 3", async () => {
    const [shop, a, b] = [await w.store(), await w.rider(), await w.rider()];
    await reviewed(shop, a, 20, ["STORE", "COURIER"]);
    await reviewed(shop, b, 18, ["COURIER"]);
    expect(await storeRecord(shop.store.id, NOW)).toMatchObject({ reviewed: 0, again: 0 });
    await reviewed(shop, a, 16, ["COURIER"], false);
    expect(await storeRecord(shop.store.id, NOW)).toMatchObject({ reviewed: 3, again: 2 });
  });
});
