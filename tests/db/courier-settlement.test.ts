/** Rede de motoboys: acerto do dia, pagamento, "não recebi" e a trava da loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { NetworkEvent } from "@/lib/courier/types";
import { courierWorld } from "./courier-fixtures";
import { closedDeal, dayOf, delivery, DAY, HOUR, later, MIN, riderSide, shopSide, type KitDay } from "./courier-day-kit";

const sent: NetworkEvent[] = [];
vi.mock("@/lib/courier/notify", () => ({ announce: (e: NetworkEvent) => void sent.push(e) }));

const day = await import("@/lib/courier/day");
const { dayViews } = await import("@/lib/courier/deal-view");

const w = courierWorld(`moto-acerto-${randomUUID().slice(0, 8)}`);
beforeAll(() => w.network());
afterAll(() => w.clean());

const NOW = new Date("2027-03-20T15:00:00Z");
const ago = (days: number) => later(NOW, -days * DAY);

describe("trava de pagamento da loja", () => {
  const complained = (days: number, more: Partial<KitDay> = {}): KitDay => ({ start: ago(days + 2), doorOkAt: ago(days + 2), endedAt: ago(days + 1), dueAt: ago(days + 1), unpaidAt: ago(days), ...more });

  it("sem queixa não trava; sem resposta, trava quando completa 3 dias", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).toBeNull();
    await closedDeal(shop, rider, [complained(3)]);
    expect(await day.storeUnpaidLock(shop.store.id, later(NOW, -MIN))).toBeNull();
    expect(await day.storeUnpaidLock(shop.store.id, later(NOW, MIN))).toContain("pagamento");
    // dentro da transação que fecha o contrato
    expect(await db.$transaction((tx) => day.storeUnpaidLock(shop.store.id, later(NOW, MIN), tx))).toContain("pagamento");
    // sem resposta, trava até resolver, mesmo muito depois
    expect(await day.storeUnpaidLock(shop.store.id, later(NOW, 400 * DAY))).not.toBeNull();
  });

  it("contestada não trava; recebida também não", async () => {
    const [shop, rider] = [await w.store(), await w.rider()];
    await closedDeal(shop, rider, [complained(5, { unpaidReply: "DISAGREE" }), complained(12, { receivedAt: ago(2) })]);
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).toBeNull();
  });

  it("segundo motoboy em 90 dias trava mesmo contestada; o mesmo motoboy duas vezes, não", async () => {
    const [shop, a, b] = [await w.store(), await w.rider(), await w.rider()];
    await closedDeal(shop, a, [complained(60, { unpaidReply: "PAID" }), complained(50, { unpaidReply: "DISAGREE" })]);
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).toBeNull();
    await closedDeal(shop, b, [complained(5, { unpaidReply: "DISAGREE" })]);
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).not.toBeNull();
    // 90 dias depois da primeira, sobra um motoboy só
    expect(await day.storeUnpaidLock(shop.store.id, later(NOW, 41 * DAY))).toBeNull();
  });

  it("o dono do Vitraa libera o que veio antes; queixa nova volta a contar", async () => {
    const [shop, a, b] = [await w.store({}, { unpaidLiftedAt: ago(4) }), await w.rider(), await w.rider()];
    await closedDeal(shop, a, [complained(10)]);
    await closedDeal(shop, b, [complained(9)]);
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).toBeNull();
    await closedDeal(shop, a, [complained(3.5)]);
    expect(await day.storeUnpaidLock(shop.store.id, NOW)).not.toBeNull();
  });
});

const R = Date.now();
const at = (ms: number) => new Date(R + ms);
/** dia conferido na porta há 4 h e encerrado agora há pouco, com `staffId` de verdade */
async function worked(more: Parameters<typeof closedDeal>[3] = {}, days: Partial<KitDay>[] = [{}]) {
  const [shop, rider] = [await w.store(), await w.rider()];
  const { id: staffId } = await db.storeStaff.create({ data: { storeId: shop.store.id, userId: rider.user.id, role: "COURIER", name: "João", joinedAt: new Date(), endsAt: at(0) } });
  const c = await closedDeal(shop, rider, days.map((x, i) => ({ start: at(-5 * HOUR - i * DAY), doorOkAt: at(-5 * HOUR - i * DAY), endedAt: at(-MIN - i * DAY), staffId, ...x })), more);
  const done = (ms: number, extra = {}) => delivery(shop.store.id, staffId, { status: "COMPLETED", completedAt: at(ms), ...extra });
  return { shop, rider, staffId, done, id: c.day.id, s: shopSide(shop), r: riderSide(rider), ...c };
}
const COUNT = { deliveries: 12, far: 0, extraCents: 0, extraNote: "", inssCents: null as number | null };
const v = (version: number, more: Partial<typeof COUNT> = {}) => ({ ...COUNT, ...more, version });
const no = { ok: false, message: expect.any(String) };

describe("acerto", () => {
  it("R$ 80 + 12 × R$ 6 = R$ 152, com o extra e as de fora na conta do servidor", async () => {
    const x = await worked();
    expect(await day.sendSettlement(x.id, x.r, v(0), at(0))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ totalCents: 15_200, closeVersion: 1, closedBy: "COURIER", deliveries: 12, farDeliveries: 0, agreedAt: null });
    expect(await day.sendSettlement(x.id, x.s, v(1, { far: 2, extraCents: 1_000, extraNote: "pedágio" }), at(1))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ totalCents: 8_000 + 10 * 600 + 2 * 1_000 + 1_000, closeVersion: 2, closedBy: "STORE", extraNote: "pedágio" });
    expect(sent.filter((e) => "dayId" in e && e.dayId === x.id).map((e) => e.kind)).toEqual(["SETTLE", "SETTLE"]);
    expect((await day.settlementSentAt([x.deal.id])).get(x.id)).toEqual(at(1));
  });

  it("conta impossível, extra sem explicação e prêmio por entrega são recusados", async () => {
    const x = await worked();
    for (const bad of [v(0, { deliveries: -1 }), v(0, { deliveries: 1.5 }), v(0, { far: 13 }), v(0, { extraCents: 50_001, extraNote: "x" }), v(0, { extraCents: 500 }), v(0, { extraCents: 500, extraNote: "bônus por entrega" })])
      expect(await day.sendSettlement(x.id, x.s, bad, at(0))).toMatchObject(no);
    expect((await dayOf(x.id)).closeVersion).toBe(0);
  });

  it("só depois de encerrar, e nunca em dia desmarcado", async () => {
    const open = await worked({}, [{ endedAt: null }]);
    expect(await day.sendSettlement(open.id, open.s, v(0), at(0))).toMatchObject(no);
    const off = await worked({}, [{ cancelledAt: at(-DAY), endedAt: null, doorOkAt: null }]);
    expect(await day.sendSettlement(off.id, off.s, v(0), at(0))).toMatchObject(no);
  });

  it("os dois mandam ao mesmo tempo: uma versão vale, a outra é avisada", async () => {
    const x = await worked();
    const both = await Promise.all([day.sendSettlement(x.id, x.s, v(0), at(0)), day.sendSettlement(x.id, x.r, v(0, { deliveries: 13 }), at(0))]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toMatchObject({ code: "STALE" });
    expect((await dayOf(x.id)).closeVersion).toBe(1);
  });

  it("vale quando o OUTRO lado confere a MESMA versão; depois nada muda", async () => {
    const x = await worked();
    expect(await day.agreeSettlement(x.id, x.s, { version: 0 }, at(0))).toMatchObject(no);
    await day.sendSettlement(x.id, x.s, v(0), at(0));
    expect(await day.agreeSettlement(x.id, x.s, { version: 1 }, at(0))).toMatchObject(no);
    await day.sendSettlement(x.id, x.s, v(1, { deliveries: 11 }), at(0));
    expect(await day.agreeSettlement(x.id, x.r, { version: 1 }, at(0))).toMatchObject({ ...no, code: "STALE" });
    expect(await day.agreeSettlement(x.id, riderSide(await w.rider()), { version: 2 }, at(0))).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect((await dayOf(x.id)).agreedAt).toBeNull();
    expect(await day.agreeSettlement(x.id, x.r, { version: 2 }, at(0))).toMatchObject({ ok: true });
    expect(await day.agreeSettlement(x.id, x.r, { version: 2 }, at(1))).toMatchObject({ ok: true });
    const agreed = await dayOf(x.id);
    expect(agreed).toMatchObject({ agreedAt: at(0), totalCents: 14_600, dueAt: expect.any(Date) });
    expect(await day.sendSettlement(x.id, x.s, v(2, { deliveries: 1 }), at(2))).toMatchObject(no);
    expect(await dayOf(x.id)).toEqual(agreed);
  });

  it("o combinado conclui quando todos os dias que sobraram foram acertados", async () => {
    const x = await worked({}, [{}, {}, { cancelledAt: at(-3 * DAY), doorOkAt: null, endedAt: null }]);
    for (const [i, one] of x.days.filter((q) => !q.cancelledAt).entries()) {
      await day.sendSettlement(one.id, x.s, v(0), at(0));
      await day.agreeSettlement(one.id, x.r, { version: 1 }, at(0));
      expect((await db.courierDeal.findUniqueOrThrow({ where: { id: x.deal.id } })).status).toBe(i ? "DONE" : "ACCEPTED");
    }
  });

  it("só a loja informa o INSS, e ele nunca passa do total", async () => {
    const x = await worked();
    expect(await day.sendSettlement(x.id, x.r, v(0, { inssCents: 100 }), at(0))).toMatchObject(no);
    expect(await day.sendSettlement(x.id, x.s, v(0, { inssCents: 15_201 }), at(0))).toMatchObject(no);
    expect(await day.sendSettlement(x.id, x.s, v(0, { inssCents: 1_672 }), at(0))).toMatchObject({ ok: true });
    // o motoboy corrige as entregas: o desconto que a loja informou continua
    expect(await day.sendSettlement(x.id, x.r, v(1, { deliveries: 13 }), at(0))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ inssCents: 1_672, totalCents: 15_800 });
  });
});

describe("contagem do app", () => {
  it("só o que ele concluiu depois da porta deste dia; o dia seguinte é outro", async () => {
    // [hoje, ontem]
    const x = await worked({}, [{}, {}]);
    await x.done(-HOUR);
    await x.done(-2 * HOUR);
    await x.done(-26 * HOUR); // ontem
    await delivery(x.shop.store.id, x.staffId); // ainda aberta
    await delivery(x.shop.store.id, null, { status: "COMPLETED", completedAt: at(-HOUR) }); // de outra pessoa
    const [old, today] = x.days.toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
    expect(await db.$transaction((tx) => day.appCount(tx, today))).toBe(2);
    expect(await db.$transaction((tx) => day.appCount(tx, old))).toBe(1);
    expect(await db.$transaction((tx) => day.appCount(tx, { ...today, staffId: null }))).toBe(0);
  });

  it("conta até 14 h depois do fim combinado", async () => {
    const x = await worked({}, [{ start: at(-2 * DAY), doorOkAt: at(-2 * DAY), endedAt: at(-DAY) }]);
    const end = x.day.endsAt.getTime() - R;
    await x.done(end + 14 * HOUR - MIN);
    await x.done(end + 14 * HOUR + MIN);
    expect(await db.$transaction((tx) => day.appCount(tx, x.day))).toBe(1);
  });

  it("pedido apagado antes do acerto diminui a conta; depois, não muda nada", async () => {
    const x = await worked();
    const [a, b] = [await x.done(-HOUR), await x.done(-2 * HOUR), await x.done(-3 * HOUR)];
    await db.order.delete({ where: { id: a.id } });
    await day.sendSettlement(x.id, x.r, v(0, { deliveries: 2 }), at(0));
    expect((await dayOf(x.id)).appCount).toBe(2);
    await db.order.delete({ where: { id: b.id } });
    await day.sendSettlement(x.id, x.s, v(1, { deliveries: 2 }), at(0));
    expect((await dayOf(x.id)).appCount).toBe(2);
    // a entrega que ainda estava na rua na primeira versão entra na seguinte
    await x.done(-MIN);
    await x.done(-MIN);
    await day.sendSettlement(x.id, x.r, v(2, { deliveries: 3 }), at(0));
    expect((await dayOf(x.id)).appCount).toBe(3);
  });
});

/** o dia como a tela mostra */
const seen = async (id: string, side: "STORE" | "COURIER") => (await dayViews([await db.courierDay.findUniqueOrThrow({ where: { id }, include: { deal: true } })], side, at(0)))[0];

describe("entrega que ainda estava na rua", () => {
  it("conta em tempo real, trava o Confere da conta velha e entra na próxima versão", async () => {
    const x = await worked();
    await x.done(-HOUR);
    const o = await delivery(x.shop.store.id, x.staffId);
    for (const side of ["STORE", "COURIER"] as const) expect(await seen(x.id, side)).toMatchObject({ openOrders: 1, settle: { appCount: 1, grew: false } });
    await day.sendSettlement(x.id, x.r, v(0, { deliveries: 1 }), at(0));
    expect(await seen(x.id, "STORE")).toMatchObject({ can: { agree: true } });
    await db.order.update({ where: { id: o.id }, data: { status: "COMPLETED", completedAt: at(-MIN) } });
    expect(await seen(x.id, "STORE")).toMatchObject({ openOrders: 0, settle: { appCount: 2, deliveries: 1, grew: true }, can: { agree: false, settle: true } });
    expect(await day.agreeSettlement(x.id, x.s, { version: 1 }, at(0))).toMatchObject({ ok: false, code: "STALE", message: expect.stringContaining("Entrou mais uma entrega") });
    expect((await dayOf(x.id)).agreedAt).toBeNull();
    // quem confere manda a conta certa, e o outro lado confirma
    await day.sendSettlement(x.id, x.s, v(1, { deliveries: 2 }), at(0));
    expect(await seen(x.id, "COURIER")).toMatchObject({ settle: { grew: false }, can: { agree: true } });
    expect(await day.agreeSettlement(x.id, x.r, { version: 2 }, at(0))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ appCount: 2, totalCents: 9_200 });
  });

  it("antes de encerrar também avisa; pedido novo que a loja nem aceitou não conta", async () => {
    const x = await worked({}, [{ endedAt: null }]);
    await delivery(x.shop.store.id, x.staffId, { status: "READY" });
    await delivery(x.shop.store.id, x.staffId, { status: "NEW" });
    expect(await seen(x.id, "COURIER")).toMatchObject({ stage: "WORKING", openOrders: 1 });
  });
});

describe("motoboy que excluiu a conta", () => {
  const gone = async (more: Partial<KitDay> = {}) => {
    const x = await worked({}, [more]);
    await db.courierDay.update({ where: { id: x.id }, data: { profileId: null } });
    await db.courierDeal.update({ where: { id: x.deal.id }, data: { profileId: null } });
    return x;
  };
  it("sem acerto: a loja não fica com pendência que ninguém pode fechar", async () => {
    const x = await gone();
    expect(await seen(x.id, "STORE")).toMatchObject({ courierGone: true, open: false, can: { settle: false, agree: false, reopen: false } });
    expect(await day.sendSettlement(x.id, x.s, v(0), at(0))).toMatchObject({ ok: false, message: expect.stringContaining("excluiu a conta") });
    // voltar o dia também não: ele não está mais na rede
    const early = await gone({ start: at(-HOUR), doorOkAt: at(-HOUR) });
    expect((await seen(early.id, "STORE")).can.reopen).toBe(false);
  });
  it("com o acerto confirmado: a loja ainda marca que pagou, e aí sai da lista", async () => {
    const x = await gone({ agreedAt: at(-HOUR), closeVersion: 1, totalCents: 15_200, dueAt: at(-MIN) });
    expect(await seen(x.id, "STORE")).toMatchObject({ open: true, can: { paid: true } });
    expect(await day.markPaid(x.id, x.s, at(0))).toMatchObject({ ok: true });
    expect(await seen(x.id, "STORE")).toMatchObject({ open: false, can: { paid: false } });
  });
});

describe("pagamento", () => {
  /** acerto confirmado, com o prazo vencido há 1 min */
  const agreed = async (more: Partial<KitDay> = {}) => worked({}, [{ agreedAt: at(-HOUR), closeVersion: 1, totalCents: 15_200, dueAt: at(-MIN), ...more }]);

  it("já paguei e recebi: cada um o seu, só depois do acerto", async () => {
    const early = await worked();
    expect(await day.markPaid(early.id, early.s, at(0))).toMatchObject(no);
    expect(await day.markReceived(early.id, early.r, at(0))).toMatchObject(no);
    const x = await agreed();
    expect(await day.markPaid(x.id, x.r, at(0))).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await day.markReceived(x.id, x.s, at(0))).toMatchObject({ ...no, code: "NOT_FOUND" });
    sent.length = 0;
    expect(await day.markPaid(x.id, x.s, at(0))).toMatchObject({ ok: true });
    expect(await day.markPaid(x.id, x.s, at(MIN))).toMatchObject({ ok: true });
    expect(await day.markReceived(x.id, x.r, at(MIN))).toMatchObject({ ok: true });
    expect(await day.markReceived(x.id, x.r, at(HOUR))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ paidAt: at(0), receivedAt: at(MIN) });
    expect(sent.map((e) => e.kind)).toEqual(["PAID", "PAID"]);
    expect(await day.markUnpaid(x.id, x.r, at(HOUR))).toMatchObject(no);
  });

  it("'ainda não recebi' antes do prazo é recusado; depois, vale mesmo sem a loja confirmar o acerto", async () => {
    const x = await agreed({ dueAt: at(HOUR) });
    expect(await day.markUnpaid(x.id, x.r, at(HOUR))).toMatchObject(no);
    expect(await day.markUnpaid(x.id, x.s, at(HOUR + 1))).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await day.markUnpaid(x.id, x.r, at(HOUR + 1))).toMatchObject({ ok: true });
    const silent = await worked({}, [{ start: at(-3 * DAY), doorOkAt: at(-3 * DAY), endedAt: null }]);
    expect(await day.markUnpaid(silent.id, silent.r, at(0))).toMatchObject({ ok: true });
    const never = await worked({}, [{ start: at(-3 * DAY), doorOkAt: null, endedAt: null }]);
    expect(await day.markUnpaid(never.id, never.r, at(0))).toMatchObject(no);
  });

  it("trava em 3 dias sem resposta; 'já paguei' ou 'não concordo' respondem; contratos fechados continuam", async () => {
    const x = await agreed();
    await day.markUnpaid(x.id, x.r, at(0));
    const locked = () => day.storeUnpaidLock(x.shop.store.id, at(3 * DAY + MIN));
    expect(await locked()).not.toBeNull();
    const other = await closedDeal(x.shop, await w.rider(), [{ start: at(3 * DAY) }]);
    expect(await day.checkDoor(other.day.id, x.s, { same: true, vio: false }, at(3 * DAY + MIN))).toMatchObject({ ok: true });
    expect(await day.answerUnpaid(x.id, x.r, "PAID", at(HOUR))).toMatchObject({ ...no, code: "NOT_FOUND" });
    expect(await day.answerUnpaid(x.id, x.s, "DISAGREE", at(HOUR))).toMatchObject({ ok: true });
    expect(await day.answerUnpaid(x.id, x.s, "PAID", at(HOUR))).toMatchObject(no);
    expect(await locked()).toBeNull();

    const y = await agreed();
    await day.markUnpaid(y.id, y.r, at(0));
    expect(await day.markPaid(y.id, y.s, at(MIN))).toMatchObject({ ok: true });
    expect(await dayOf(y.id)).toMatchObject({ unpaidReply: "PAID", paidAt: at(MIN) });
  });

  it("a loja marcou que pagou, mas não caiu: ele ainda pode avisar", async () => {
    const x = await agreed({ paidAt: at(-HOUR) });
    expect(await day.markUnpaid(x.id, x.r, at(0))).toMatchObject({ ok: true });
    expect(await day.answerUnpaid(x.id, x.s, "PAID", at(MIN))).toMatchObject({ ok: true });
    expect(await dayOf(x.id)).toMatchObject({ paidAt: at(-HOUR), unpaidReply: "PAID" });
  });

  it("desmarcado em cima da hora segue os mesmos passos", async () => {
    const shop = await w.store();
    const rider = await w.rider();
    const { day: one } = await closedDeal(shop, rider, [{ start: at(2 * HOUR) }]);
    await day.cancelDay(one.id, shopSide(shop), "NO_SERVICE", at(0));
    const { dueAt } = await dayOf(one.id);
    expect(await day.markUnpaid(one.id, riderSide(rider), at(0))).toMatchObject(no);
    expect(await day.markUnpaid(one.id, riderSide(rider), later(dueAt!, 1))).toMatchObject({ ok: true });
    expect(await day.markPaid(one.id, shopSide(shop), later(dueAt!, 2))).toMatchObject({ ok: true });
    expect(await day.markReceived(one.id, riderSide(rider), later(dueAt!, 3))).toMatchObject({ ok: true });
    expect(await dayOf(one.id)).toMatchObject({ totalCents: 3_000, unpaidReply: "PAID", receivedAt: later(dueAt!, 3) });
  });
});
