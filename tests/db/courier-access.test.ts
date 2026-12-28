/** Acesso com data de fim: o que o motoboy contratado alcança em cada momento, por cada entrada da equipe. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { DealTerms } from "@/lib/courier/types";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const as = (u: TestUser | null) => void (me = u);
class Redirect extends Error {}
const pushes: { userId: string; title: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: (to: string) => { throw new Redirect(to); } }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn).catch(() => undefined)) }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
vi.mock("@/lib/auth", () => {
  const requireUser = async (roles?: string[]) => {
    if (!me) throw new Redirect("/entrar");
    if (roles && !roles.includes(me.role)) throw new Redirect("/");
    return me;
  };
  return {
    getCurrentUser: async () => me,
    renewSession: async () => undefined,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser(["MERCHANT", "ADMIN"]);
      const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, include: { category: true } });
      if (!store) throw new Redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ userId: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});
const access = await import("@/lib/courier/access");
const staff = await import("@/lib/staff");
const { isStaffOf } = await import("@/lib/store-team");
const { notifyCourier, sendPushToDesk } = await import("@/lib/push");
const { GET: getDeliveries } = await import("@/app/equipe/[slug]/entregas/route");
const team = await import("@/app/equipe/actions");
const ownerActions = await import("@/app/painel/equipe/actions");
const desk = await import("@/app/painel/pedidos/actions");
const { getUserLoyaltyCards } = await import("@/lib/loyalty-server");
const { ownStoreIds } = await import("@/lib/order-history");

const w = courierWorld(`moto-acesso-${randomUUID().slice(0, 8)}`);
const HOUR = 3_600_000;
const MIN = 60_000;
const inMs = (ms: number) => new Date(Date.now() + ms);
/** R$ 80 a diária + R$ 6 por entrega */
const TERMS: DealTerms = {
  v: 1, tz: "America/Sao_Paulo", days: [{ start: "2027-01-09T21:00:00.000Z", end: "2027-01-10T02:00:00.000Z" }], pay: "BOTH", dailyCents: 8000, perCents: 600, farCents: null, minCents: null, fuel: "COURIER", fuelCents: null,
  payWhen: "SAME_DAY", bike: "COURIER", storeBike: null, area: "Rinópolis", lateCents: null, needsBag: false, cardMachine: false, cash: false, cashMaxCents: null, snack: false, note: "",
};
type World = Awaited<ReturnType<typeof world>>;

const world = async (more: Parameters<typeof w.store>[0] = {}) => {
  const { owner, store } = await w.store(more);
  const { user: rider, profile } = await w.rider();
  await db.pushSubscription.createMany({ data: [owner, rider].map((u) => ({ userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`, p256dh: "p", auth: "a" })) });
  return { owner, store, rider, profile };
};
const order = async (storeId: string, courierId: string | null = null, status: "NEW" | "ACCEPTED" | "COMPLETED" | "CANCELLED" = "ACCEPTED") =>
  (
    await db.order.create({
      data: {
        storeId, channel: "APP", mode: "DELIVERY", status, items: [], itemCount: 1, subtotal: 2000, total: 2000, customerName: "Cliente Silva", customerPhone: "18991200000", address: "Rua B, 20", neighborhood: "Centro",
        acceptedAt: status === "NEW" ? null : new Date(), completedAt: status === "COMPLETED" ? new Date() : null, courierId,
      },
      select: { id: true },
    })
  ).id;
/** contrato fechado com um dia; `staffId` só depois da conferência na porta */
const deal = (x: World, startsAt = inMs(-HOUR), endsAt = inMs(4 * HOUR), staffId: string | null = null) =>
  db.courierDeal
    .create({
      data: {
        idemKey: randomUUID(), storeId: x.store.id, profileId: x.profile.id, waitingFor: "STORE", status: "ACCEPTED", terms: TERMS, termsHash: "h", expiresAt: new Date(), modelVersion: "minuta-1", storeName: "Pizzaria X", courierName: "João",
        contractHash: "h", contractSealed: "v1.segredo", acceptedAt: new Date(), days: { create: { profileId: x.profile.id, startsAt, endsAt, staffId, doorOkAt: staffId ? new Date() : null } },
      },
      include: { days: true },
    })
    .then((d) => d.days[0]);
/** "É ele mesmo": abre o acesso e liga o dia à linha */
const door = async (x: World, until = inMs(6 * HOUR)) => {
  const { staffId } = await db.$transaction((tx) => access.openAccess(tx, { storeId: x.store.id, userId: x.rider.id, name: "João", until }));
  await deal(x, new Date(until.getTime() - 7 * HOUR), new Date(until.getTime() - 2 * HOUR), staffId);
  return staffId;
};
const courierOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { courierId: true } })).courierId;
const rowOf = (id: string) => db.storeStaff.findUniqueOrThrow({ where: { id } });
const told = async (kind: "ASSIGNED" | "CANCELLED", id: string, userId: string) => {
  pushes.length = 0;
  await notifyCourier(id, kind);
  return pushes.some((p) => p.userId === userId);
};

/** Passa por todas as entradas. `open`: o pedido aceito que está (ou estava) com ele */
async function walk(x: World, staffId: string | null, open: string | null) {
  const { store, rider } = x;
  as(rider);
  const members = await staff.membershipsOf(rider.id);
  const member = await staff.memberOf(rider.id, store.slug);
  const list = staffId ? await staff.courierDeliveries(staffId, store.id) : { open: [], done: [] };
  const route = await getDeliveries(new Request("http://x"), { params: Promise.resolve({ slug: store.slug }) });
  const body = await route.json();
  const picked = (await staff.listCouriers(store.id)).some((c) => c.id === staffId);
  const fresh = await order(store.id);
  const receives = staffId ? await staff.assignCourier(store.id, fresh, staffId).then(() => true, () => false) : false;
  const kept = (await courierOf(fresh)) === staffId && staffId !== null;
  const gone = await order(store.id, staffId, "CANCELLED");
  const toldNew = await told("ASSIGNED", open ?? (await order(store.id, staffId)), rider.id);
  const toldCancelled = await told("CANCELLED", gone, rider.id);
  pushes.length = 0;
  await sendPushToDesk(store.id, { title: "Pedido novo", body: "x", url: "/painel/pedidos" });
  const deskPush = pushes.map((p) => p.userId);
  const works = await isStaffOf(rider.id, store.id);
  // sai para entregar e conclui com o código que o cliente diz
  const deliver = async (id: string) => {
    await staff.advanceDelivery(rider.id, id, "ACCEPTED");
    const h = await db.orderHandoff.findUniqueOrThrow({ where: { orderId: id } });
    await staff.advanceDelivery(rider.id, id, "READY", h.code);
  };
  const finishes = open ? await deliver(open).then(() => true, () => false) : false;
  return {
    membership: members.length === 1, member: member !== null, sees: list.open.map((d) => d.id), done: list.done.length, route: route.status, routeSees: (body.open ?? []).map((d: { id: string }) => d.id),
    picked, receives: receives && kept, toldNew, toldCancelled, desk: deskPush.includes(rider.id), owner: deskPush.includes(x.owner.id), works, finishes,
  };
}
const NOTHING = {
  membership: false, member: false, sees: [], done: 0, route: 404, routeSees: [], picked: false, receives: false, toldNew: false, toldCancelled: false, desk: false, owner: true, works: false, finishes: false,
};

beforeEach(async () => {
  await Promise.all(jobs.splice(0));
  pushes.length = 0;
  as(null);
});
afterAll(async () => {
  await Promise.all(jobs.splice(0));
  await w.clean();
});

describe("cada momento, por todas as entradas", () => {
  it("contrato fechado, antes da porta: nada", async () => {
    const x = await world();
    await deal(x);
    expect(await walk(x, null, await order(x.store.id))).toEqual(NOTHING);
  });

  it("depois de 'É ele mesmo': só os pedidos dele, e aparece em 'Quem leva'", async () => {
    const x = await world();
    const id = await door(x);
    const mine = await order(x.store.id, id);
    await order(x.store.id);
    await order(x.store.id, id, "COMPLETED");
    expect(await walk(x, id, mine)).toEqual({
      membership: true, member: true, sees: [mine], done: 1, route: 200, routeSees: [mine], picked: true, receives: true, toldNew: true, toldCancelled: true, desk: false, owner: true, works: true, finishes: true,
    });
    // entregador contratado não vira atendente
    expect(await staff.worksAtDesk(x.rider.id, x.store.id)).toBe(false);
    expect(await staff.memberOf(x.rider.id, x.store.slug, "ATTENDANT")).toBeNull();
  });

  it("entre dois dias, sem pedido aberto: nada, mesmo com o próximo dia marcado", async () => {
    const x = await world();
    const id = await door(x, inMs(-20 * HOUR));
    await deal(x, inMs(4 * HOUR), inMs(9 * HOUR));
    await order(x.store.id, id, "COMPLETED");
    expect(await walk(x, id, null)).toEqual(NOTHING);
  });

  it("depois do fim, sem pedido aberto: nada; só a entrega cancelada ainda é avisada", async () => {
    const x = await world();
    const id = await door(x);
    await db.$transaction((tx) => access.endAccess(tx, id, new Date()));
    await order(x.store.id, id, "COMPLETED");
    // sem pedido aberto em nome dele: as duas primeiras entradas são vistas antes de criar qualquer outro
    expect(await staff.membershipsOf(x.rider.id)).toEqual([]);
    expect(await staff.memberOf(x.rider.id, x.store.slug)).toBeNull();
    expect(await staff.courierDeliveries(id, x.store.id)).toEqual({ open: [], done: [] });
    expect(await staff.listCouriers(x.store.id)).toEqual([]);
    await expect(staff.assignCourier(x.store.id, await order(x.store.id), id)).rejects.toThrow("não está mais na equipe");
    expect(await isStaffOf(x.rider.id, x.store.id)).toBe(false);
    expect(await told("CANCELLED", await order(x.store.id, id, "CANCELLED"), x.rider.id)).toBe(true);
  });

  it("depois do fim, com um pedido aberto: vê e conclui só esse, e não recebe outro", async () => {
    const x = await world();
    const id = await door(x);
    const mine = await order(x.store.id, id);
    await order(x.store.id, id, "COMPLETED");
    await db.$transaction((tx) => access.endAccess(tx, id, new Date()));
    expect(await walk(x, id, mine)).toEqual({
      membership: true, member: true, sees: [mine], done: 0, route: 200, routeSees: [mine], picked: false, receives: false, toldNew: false, toldCancelled: true, desk: false, owner: true, works: false, finishes: true,
    });
    // concluiu: a porta fecha na hora
    expect(await staff.memberOf(x.rider.id, x.store.slug)).toBeNull();
  });

  it("12 h e 1 min depois do fim: nada, mesmo com o pedido aberto", async () => {
    const x = await world();
    const id = await door(x, inMs(-12 * HOUR - MIN));
    expect(await walk(x, id, await order(x.store.id, id))).toEqual(NOTHING);
    const y = await world();
    const other = await door(y, inMs(-12 * HOUR + MIN));
    expect(await walk(y, other, await order(y.store.id, other))).toMatchObject({ membership: true, finishes: true });
  });

  it("cancelado, recusado na porta ou pausa grave: nada, sem tolerância, e os pedidos ficam sem entregador", async () => {
    const x = await world();
    const id = await door(x);
    const [a, b, done] = [await order(x.store.id, id), await order(x.store.id, id, "NEW"), await order(x.store.id, id, "COMPLETED")];
    const at = new Date();
    const { orderIds } = await db.$transaction((tx) => access.cutAccess(tx, id, at));
    expect(orderIds.sort()).toEqual([a, b].sort());
    expect([await courierOf(a), await courierOf(b), await courierOf(done)]).toEqual([null, null, id]);
    // a conta fica ligada à linha: o próximo dia volta para o mesmo histórico
    expect(await rowOf(id)).toMatchObject({ userId: x.rider.id, removedAt: at, endsAt: at });
    // nem se um pedido voltasse para o nome dele
    expect(await walk(x, id, await order(x.store.id, id))).toEqual(NOTHING);
    // cortar de novo não faz nada de novo
    expect(await db.$transaction((tx) => access.cutAccess(tx, id, new Date()))).toEqual({ orderIds: [expect.any(String)] });
    expect((await rowOf(id)).removedAt).toEqual(at);
  });

  it("entregador fixo contratado pela rede: igual a antes em todos os momentos", async () => {
    const x = await world();
    const { id, token } = await staff.inviteStaff(x.store.id, "João da moto", "COURIER");
    await staff.acceptInvite(token, x.rider.id);
    const before = await rowOf(id);
    const FIXED = { membership: true, member: true, done: 0, route: 200, picked: true, receives: true, toldNew: true, toldCancelled: true, desk: false, owner: true, works: true, finishes: true };
    const steps = [
      () => deal(x),
      () => door(x),
      () => db.$transaction((tx) => access.endAccess(tx, id, new Date())),
      () => db.$transaction((tx) => access.cutAccess(tx, id, new Date())),
    ];
    // um dia só: os passos usam horários que não se cruzam
    for (const [i, step] of steps.entries()) {
      await db.order.deleteMany({ where: { storeId: x.store.id } });
      await db.courierDeal.deleteMany({ where: { storeId: x.store.id } });
      const mine = await order(x.store.id, id);
      const r = await step();
      if (i === 1) expect(r).toBe(id);
      if (i === 3) expect(r).toEqual({ orderIds: [] });
      expect(await rowOf(id)).toEqual(before);
      expect(await courierOf(mine)).toBe(id);
      expect(await walk(x, id, mine)).toEqual({ ...FIXED, sees: [mine], routeSees: [mine] });
    }
  });
});

describe("abrir, encerrar e cortar", () => {
  const open = (x: World, until: Date, name = "João") => db.$transaction((tx) => access.openAccess(tx, { storeId: x.store.id, userId: x.rider.id, name, until }));

  it("reaproveita a linha: volta quem foi cortado, e vale o fim mais tarde", async () => {
    const x = await world();
    const { staffId } = await open(x, inMs(2 * HOUR));
    expect(await rowOf(staffId)).toMatchObject({ role: "COURIER", name: "João", userId: x.rider.id, removedAt: null });
    await db.$transaction((tx) => access.cutAccess(tx, staffId, new Date()));
    const until = inMs(3 * HOUR);
    expect(await open(x, until)).toEqual({ staffId });
    expect(await rowOf(staffId)).toMatchObject({ removedAt: null, endsAt: until });
    // convite com data mais longa do que o dia não encolhe, e o nome que o dono deu fica
    const later = inMs(72 * HOUR);
    await db.storeStaff.update({ where: { id: staffId }, data: { endsAt: later, name: "João da moto" } });
    await open(x, inMs(4 * HOUR));
    expect(await rowOf(staffId)).toMatchObject({ endsAt: later, name: "João da moto" });
  });

  it("cortado antes do fim não ganha de volta o prazo que tinha", async () => {
    const x = await world();
    const { staffId } = await open(x, inMs(72 * HOUR));
    await db.$transaction((tx) => access.cutAccess(tx, staffId, new Date()));
    const until = inMs(5 * HOUR);
    await open(x, until);
    expect((await rowOf(staffId)).endsAt).toEqual(until);
  });

  it("atendente é recusado e continua como estava", async () => {
    const x = await world();
    const { id, token } = await staff.inviteStaff(x.store.id, "João", "ATTENDANT");
    await staff.acceptInvite(token, x.rider.id);
    const before = await rowOf(id);
    await expect(open(x, inMs(HOUR))).rejects.toThrow("Esta pessoa já é da sua equipe");
    expect(await rowOf(id)).toEqual(before);
  });

  it("dois toques em 'É ele mesmo' ao mesmo tempo: uma linha só", async () => {
    for (let i = 0; i < 5; i++) {
      const x = await world();
      const [a, b] = await Promise.all([open(x, inMs(HOUR)), open(x, inMs(2 * HOUR))]);
      expect(a).toEqual(b);
      expect(await db.storeStaff.count({ where: { storeId: x.store.id } })).toBe(1);
    }
  });

  it("encerrar nunca estica o prazo, e solta o pedido que a loja ainda nem aceitou", async () => {
    const x = await world();
    const { staffId } = await open(x, inMs(HOUR));
    const [accepted, fresh] = [await order(x.store.id, staffId), await order(x.store.id, staffId, "NEW")];
    const at = new Date();
    await db.$transaction((tx) => access.endAccess(tx, staffId, at));
    expect((await rowOf(staffId)).endsAt).toEqual(at);
    await db.$transaction((tx) => access.endAccess(tx, staffId, inMs(HOUR)));
    expect(await rowOf(staffId)).toMatchObject({ endsAt: at, removedAt: null });
    expect([await courierOf(accepted), await courierOf(fresh)]).toEqual([staffId, null]);
  });

  it("um pedido passado ao mesmo tempo que o acesso é cortado não fica com o motoboy", async () => {
    const x = await world();
    // o corte já escreveu, mas ainda não terminou: passar o pedido tem de esperar e ser recusado
    const { staffId } = await open(x, inMs(HOUR));
    const o = await order(x.store.id);
    let assign: Promise<unknown> = Promise.resolve();
    await db.$transaction(async (tx) => {
      await access.cutAccess(tx, staffId, new Date());
      assign = staff.assignCourier(x.store.id, o, staffId).catch((e: Error) => e.message);
      await new Promise((r) => setTimeout(r, 300));
    });
    expect(await assign).toBe("Este entregador não está mais na equipe.");
    expect(await courierOf(o)).toBeNull();
    // e em qualquer ordem
    for (let i = 0; i < 15; i++) {
      await open(x, inMs(HOUR));
      const n = await order(x.store.id);
      await Promise.allSettled([staff.assignCourier(x.store.id, n, staffId), db.$transaction((tx) => access.cutAccess(tx, staffId, new Date()))]);
      expect(await courierOf(n)).toBeNull();
    }
  });
});

describe("convite com data", () => {
  it("prazo que já acabou não entra, e some da lista do dono", async () => {
    const x = await world();
    const { id, token } = await staff.inviteStaff(x.store.id, "João", "COURIER", inMs(HOUR));
    expect(await staff.listStaff(x.store.id)).toMatchObject([{ id, status: "INVITED", hired: false, endsAt: expect.any(String) }]);
    await db.storeStaff.update({ where: { id }, data: { endsAt: inMs(-MIN) } });
    expect(await staff.findInvite(token)).toBeNull();
    await expect(staff.acceptInvite(token, x.rider.id)).rejects.toThrow("venceu");
    await expect(staff.renewInvite(x.store.id, id)).rejects.toThrow();
    expect(await staff.listStaff(x.store.id)).toEqual([]);
    await expect(staff.inviteStaff(x.store.id, "Ana", "ATTENDANT", inMs(HOUR))).rejects.toThrow("entregador");
  });

  it("dentro do prazo entra e o acesso acaba na data", async () => {
    const x = await world();
    const end = inMs(48 * HOUR);
    const { id, token } = await staff.inviteStaff(x.store.id, "João", "COURIER", end);
    await staff.acceptInvite(token, x.rider.id);
    expect(await rowOf(id)).toMatchObject({ endsAt: end, userId: x.rider.id });
    expect(await staff.listCouriers(x.store.id)).toHaveLength(1);
    await db.storeStaff.update({ where: { id }, data: { endsAt: inMs(-MIN) } });
    expect(await staff.listCouriers(x.store.id)).toEqual([]);
    expect(await staff.membershipsOf(x.rider.id)).toEqual([]);
  });

  it("Quem leva mostra até que horas é o combinado, não até quando o acesso aguenta", async () => {
    const x = await world();
    const now = new Date("2027-01-12T22:00:00Z"), end = new Date("2027-01-13T07:00:00Z"); // 19h e 4h em SP
    const day = await deal(x, new Date("2027-01-12T21:00:00Z"), end);
    const { staffId } = await db.$transaction((tx) => access.openAccess(tx, { storeId: x.store.id, userId: x.rider.id, name: "João", until: new Date(end.getTime() + 2 * HOUR) }));
    // o almoço de outro dia, na mesma linha da equipe, não manda no horário de hoje
    await deal(x, new Date("2027-01-10T14:00:00Z"), new Date("2027-01-10T18:00:00Z"), staffId);
    await db.courierDay.update({ where: { id: day.id }, data: { staffId, doorOkAt: now } });
    expect(await staff.listCouriers(x.store.id, now)).toEqual([{ id: staffId, name: "João", until: "até 4h" }]);
  });

  it("ex-contratado vira equipe fixa na mesma linha, com o histórico das entregas", async () => {
    const x = await world();
    const id = await door(x, inMs(-HOUR));
    const done = await order(x.store.id, id, "COMPLETED");
    const { id: inviteId, token } = await staff.inviteStaff(x.store.id, "João da moto", "COURIER");
    await staff.acceptInvite(token, x.rider.id);
    expect(await rowOf(id)).toMatchObject({ userId: x.rider.id, name: "João da moto", role: "COURIER", endsAt: null, removedAt: null, inviteHash: null });
    expect(await db.storeStaff.findUnique({ where: { id: inviteId } })).toBeNull();
    expect(await courierOf(done)).toBe(id);
    expect(await staff.listStaff(x.store.id)).toMatchObject([{ id, status: "ACTIVE", hired: false, endsAt: null }]);
    await expect(staff.acceptInvite(token, x.rider.id)).rejects.toThrow();
  });

  it("quem volta como atendente larga a entrega que ficou aberta; quem ainda tem acesso não usa outro convite", async () => {
    const x = await world();
    const id = await door(x);
    const mine = await order(x.store.id, id);
    const a = await staff.inviteStaff(x.store.id, "João", "ATTENDANT");
    await expect(staff.acceptInvite(a.token, x.rider.id)).rejects.toThrow("Você já faz parte da equipe desta loja.");
    await db.$transaction((tx) => access.endAccess(tx, id, new Date()));
    await staff.acceptInvite(a.token, x.rider.id);
    expect(await rowOf(id)).toMatchObject({ role: "ATTENDANT", endsAt: null });
    expect(await courierOf(mine)).toBeNull();
  });

  it("dois convites aceitos juntos pela mesma conta: um só vale", async () => {
    for (let i = 0; i < 4; i++) {
      const x = await world();
      if (i % 2) await door(x, inMs(-HOUR));
      const [a, b] = [await staff.inviteStaff(x.store.id, "João", "COURIER"), await staff.inviteStaff(x.store.id, "João", "COURIER")];
      const r = await Promise.allSettled([staff.acceptInvite(a.token, x.rider.id), staff.acceptInvite(b.token, x.rider.id)]);
      expect(r.filter((p) => p.status === "fulfilled")).toHaveLength(1);
      expect(String((r.find((p) => p.status === "rejected") as PromiseRejectedResult).reason)).toContain("Você já faz parte");
      expect(await db.storeStaff.count({ where: { storeId: x.store.id, userId: x.rider.id, removedAt: null } })).toBe(1);
    }
  });

  it("20 fixos e 3 contratados: ainda contrata, mas não cabe o 21º fixo", async () => {
    const x = await world();
    await db.storeStaff.createMany({ data: Array.from({ length: 19 }, (_, i) => ({ storeId: x.store.id, role: "COURIER" as const, name: `Fixo ${i}` })) });
    for (let i = 0; i < 3; i++) {
      const { user: rider, profile } = await w.rider();
      await door({ ...x, rider, profile });
    }
    // convidado com data, sem dia combinado pela rede, ocupa vaga como os fixos
    await staff.inviteStaff(x.store.id, "Até domingo", "COURIER", inMs(48 * HOUR));
    await expect(staff.inviteStaff(x.store.id, "Mais um", "COURIER")).rejects.toThrow("A equipe já tem 20 pessoas");
    await door(x);
    const list = await staff.listStaff(x.store.id);
    expect([list.filter((s) => s.hired).length, list.filter((s) => !s.hired).length]).toEqual([4, 20]);
    // quem já acabou não ocupa vaga
    await db.storeStaff.updateMany({ where: { storeId: x.store.id, name: "Até domingo" }, data: { endsAt: inMs(-MIN) } });
    await staff.inviteStaff(x.store.id, "Mais um", "COURIER");
  });
});

describe("telas do dono e do entregador", () => {
  it("'Até um dia' vale até o fim do dia no relógio da loja; data errada é recusada", async () => {
    const x = await world({ city: "Três Lagoas", state: "MS" });
    as(x.owner);
    const day = (n: number) => new Date(Date.now() - 4 * HOUR + n * 24 * HOUR).toISOString().slice(0, 10);
    const r = await ownerActions.inviteStaffAction({ name: "João", role: "COURIER", until: day(3) });
    expect(r.ok).toBe(true);
    expect((await rowOf(r.id!)).endsAt).toEqual(new Date(new Date(`${day(4)}T04:00:00.000Z`).getTime() - 1));
    expect((await ownerActions.inviteStaffAction({ name: "João", role: "COURIER", until: day(0) })).ok).toBe(true);
    expect((await ownerActions.inviteStaffAction({ name: "João", role: "COURIER", until: day(90) })).ok).toBe(true);
    for (const until of [day(-1), day(91), "2027-02-31", "amanhã", ""])
      expect(await ownerActions.inviteStaffAction({ name: "João", role: "COURIER", until })).toMatchObject({ ok: false, message: "Escolha um dia entre hoje e daqui a 90 dias." });
    expect((await ownerActions.inviteStaffAction({ name: "Ana", role: "ATTENDANT", until: day(3) })).ok).toBe(false);
    const fixed = await ownerActions.inviteStaffAction({ name: "Zé", role: "COURIER", until: null });
    expect((await rowOf(fixed.id!)).endsAt).toBeNull();
  });

  it("tirar quem está com o dia aberto passa pelo combinado: o dia acaba e fica o acerto; outra loja não alcança", async () => {
    const x = await world();
    const id = await door(x);
    const [mine, done] = [await order(x.store.id, id), await order(x.store.id, id, "COMPLETED")];
    const y = await world();
    as(y.owner);
    expect((await ownerActions.removeStaffAction(id)).ok).toBe(false);
    expect(await db.courierDay.findFirstOrThrow({ where: { staffId: id } })).toMatchObject({ endedAt: null, cancelledAt: null });
    as(x.owner);
    expect(await ownerActions.removeStaffAction(id)).toMatchObject({ ok: true, message: expect.stringContaining("Falta o acerto") });
    // encerrado, não cancelado: o que ele já fez é devido, com prazo para pagar
    expect(await db.courierDay.findFirstOrThrow({ where: { staffId: id } })).toMatchObject({ endedAt: expect.any(Date), dueAt: expect.any(Date), cancelledAt: null });
    expect((await rowOf(id)).removedAt).not.toBeNull();
    expect([await courierOf(mine), await courierOf(done)]).toEqual([null, id]);
    expect(await staff.membershipsOf(x.rider.id)).toEqual([]);
    expect((await ownerActions.removeStaffAction(id)).ok).toBe(false);
  });

  it("'Sair da equipe' com o dia aberto faz o mesmo; sem dia, sai direto", async () => {
    const x = await world();
    const id = await door(x);
    as(x.rider);
    expect(await team.leaveTeamAction(x.store.slug)).toMatchObject({ ok: true, message: expect.stringContaining("Falta o acerto") });
    expect((await db.courierDay.findFirstOrThrow({ where: { staffId: id } })).endedAt).not.toBeNull();
    expect((await rowOf(id)).removedAt).not.toBeNull();
    const y = await world();
    const { token } = await staff.inviteStaff(y.store.id, "João", "COURIER", inMs(HOUR));
    await staff.acceptInvite(token, y.rider.id);
    as(y.rider);
    expect(await team.leaveTeamAction(y.store.slug)).toEqual({ ok: true, message: "Você saiu da equipe de Pizzaria X." });
    expect(await staff.membershipsOf(y.rider.id)).toEqual([]);
  });

  it("entregador fixo com um dia da rede: tirar encerra o dia e tira da equipe", async () => {
    const x = await world();
    const { id, token } = await staff.inviteStaff(x.store.id, "João da moto", "COURIER");
    await staff.acceptInvite(token, x.rider.id);
    expect(await door(x)).toBe(id);
    as(x.owner);
    expect((await ownerActions.removeStaffAction(id)).ok).toBe(true);
    expect((await db.courierDay.findFirstOrThrow({ where: { staffId: id } })).endedAt).not.toBeNull();
    expect(await rowOf(id)).toMatchObject({ userId: null, removedAt: expect.any(Date) });
  });

  it("a loja aceita um pedido escolhido para quem já acabou: ele não recebe o endereço, e a loja é avisada", async () => {
    const x = await world();
    const id = await door(x);
    const [late, inTime] = [await order(x.store.id, id, "NEW"), await order(x.store.id, id, "NEW")];
    as(x.owner);
    expect((await desk.advanceOrderAction({ orderId: inTime, from: "NEW", eta: 30 })).message).toBe("Pedido atualizado.");
    // o prazo acabou sozinho, sem ninguém tocar em "Encerrar o dia"
    await db.storeStaff.update({ where: { id }, data: { endsAt: inMs(-MIN) } });
    expect(await desk.advanceOrderAction({ orderId: late, from: "NEW", eta: 30 })).toMatchObject({ ok: true, status: "ACCEPTED", message: "Pedido aceito. O acesso do entregador escolhido já acabou: escolha outro." });
    expect([await courierOf(late), await courierOf(inTime)]).toEqual([null, id]);
    expect((await staff.courierDeliveries(id, x.store.id)).open.map((d) => d.id)).toEqual([inTime]);
  });

  it("quem tem cadastro de motoboy liga os avisos mesmo sem loja nenhuma", async () => {
    const x = await world();
    const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/${x.rider.id}-b`, keys: { p256dh: "chave-de-exemplo-do-aparelho", auth: "exemplo-auth" } };
    as(x.rider);
    expect((await desk.savePushSubscription(sub)).ok).toBe(true);
    as(await w.user("Cliente"));
    expect((await desk.savePushSubscription(sub)).ok).toBe(false);
  });

  it("depois do fim volta a ser cliente comum: avalia a loja e vê o cartão fidelidade", async () => {
    const x = await world({ loyaltyEnabled: true, loyaltyGoal: 5 });
    await db.loyaltyCard.create({ data: { storeId: x.store.id, userId: x.rider.id, stamps: 2 } });
    const id = await door(x);
    expect([(await ownStoreIds(x.rider.id, [x.store.id])).size, (await getUserLoyaltyCards(x.rider.id)).length]).toEqual([1, 0]);
    await db.$transaction((tx) => access.endAccess(tx, id, new Date()));
    expect([(await ownStoreIds(x.rider.id, [x.store.id])).size, (await getUserLoyaltyCards(x.rider.id)).length]).toEqual([0, 1]);
  });
});
