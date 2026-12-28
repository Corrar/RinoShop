/** Pedido novo para quem entrega: aceitar ou "não posso", o valor do combinado e o ponto do endereço no mapa. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { HOUR, closedDeal, later, type Rider, type Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const as = (u: TestUser | null) => void (me = u);
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me, renewSession: async () => undefined, requireUser: async () => me, requireMerchant: async () => ({ user: me }) }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const staff = await import("@/lib/staff");
const offer = await import("@/lib/courier/offer");
const mine = await import("@/app/motoboy/offer-actions");
const desk = await import("@/app/painel/pedidos/actions");
const team = await import("@/app/equipe/actions");
const track = await import("@/app/motoboy/track-actions");
const { POST: postSpot } = await import("@/app/api/motoboy/posicao/route");
const { GET: getSpot } = await import("@/app/api/painel/pedidos/[id]/posicao/route");
const { advanceOrder, cancelOrderByStore, getBoardOrder } = await import("@/lib/orders");
const { cutAccess } = await import("@/lib/courier/access");
const { purgeOldData } = await import("@/lib/retention");
const { eraseAccount } = await import("@/lib/account-deletion");
const { doorQuery, reverseGeocode } = await import("@/lib/geo");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");

const w = courierWorld(`oferta-${randomUUID().slice(0, 8)}`);
const STORE_AT = { lat: -21.7255, lng: -50.7205 };
const DOOR_AT = { lat: -21.7301, lng: -50.7298 };
/** o que o mapa responderia; sem rede nenhuma */
const map = { urls: [] as URL[], agents: [] as string[], at: [] as number[], reply: (): unknown => [{ lat: String(DOOR_AT.lat), lon: String(DOOR_AT.lng) }], status: 200 };
vi.stubEnv("GEOCODE_DOOR", "1");
vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
  map.urls.push(new URL(url));
  map.agents.push(new Headers(init?.headers).get("user-agent") ?? "");
  map.at.push(Date.now());
  return new Response(JSON.stringify(map.reply()), { status: map.status });
});

let shop: Shop;
let joao: TestUser, ze: TestUser;
let joaoId = "", zeId = "";
async function join(u: TestUser) {
  const { id, token } = await staff.inviteStaff(shop.store.id, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  return id;
}
/** pedido da loja; aceito, sem entregador */
const order = (more: Record<string, unknown> = {}) =>
  db.order.create({
    data: { storeId: shop.store.id, number: Math.floor(Math.random() * 1e6), status: "ACCEPTED", acceptedAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana Teste", customerPhone: "18900000003", address: "Rua das Acácias, 20, apto 3 — Vila Nova", neighborhood: "Vila Nova", reference: "portão azul", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, ...more },
  });
const row = (orderId: string) => db.deliveryOffer.findUnique({ where: { orderId } });
const give = (orderId: string, id: string | null = joaoId) => staff.assignCourier(shop.store.id, orderId, id);
const offered = async (more: Record<string, unknown> = {}) => {
  const o = await order(more);
  await give(o.id);
  return o;
};
const ask = async (orderId: string, id = joaoId) => (await staff.courierDeliveries(id, shop.store.id)).open.find((d) => d.id === orderId)?.ask;
const seen = async (orderId: string) => (await getBoardOrder(shop.store.id, orderId))!.offer;
const courierOf = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).courierId;
const stamp = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).updatedAt.getTime();
const settle = async () => void (await Promise.all(jobs.splice(0)));

beforeAll(async () => {
  shop = await w.store({ latitude: STORE_AT.lat, longitude: STORE_AT.lng });
  [joao, ze] = [await w.user("João"), await w.user("Zé")];
  [joaoId, zeId] = [await join(joao), await join(ze)];
  await db.pushSubscription.createMany({ data: [shop.owner, joao, ze].map((u) => ({ userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`, p256dh: "p", auth: "a" })) });
});
beforeEach(async () => {
  await settle();
  pushes.length = map.urls.length = map.agents.length = map.at.length = 0;
  map.reply = () => [{ lat: String(DOOR_AT.lat), lon: String(DOOR_AT.lng) }];
  map.status = 200;
  as(joao);
  await db.order.deleteMany({ where: { storeId: shop.store.id } });
  await db.rateLimit.deleteMany({});
});
afterAll(async () => {
  await settle();
  await w.clean();
});

describe("a loja escolhe quem leva", () => {
  it("cria a pergunta; o quadro mostra que espera", async () => {
    const o = await offered();
    expect(await row(o.id)).toMatchObject({ staffId: joaoId, acceptedAt: null, refusedAt: null, cents: null });
    expect(await ask(o.id)).toEqual({ accepted: false, cents: null, from: false, store: STORE_AT, door: null, km: null });
    expect(await seen(o.id)).toEqual({ waiting: true, refusedBy: null });
  });
  it("a mesma pessoa de novo: quem aceitou não é perguntado outra vez", async () => {
    const o = await offered();
    await offer.acceptDelivery(joao.id, o.id);
    const before = await row(o.id);
    await give(o.id);
    expect(await row(o.id)).toEqual(before);
  });
  it("outra pessoa: pergunta de novo, e o aceite da anterior não vale", async () => {
    const o = await offered();
    await offer.acceptDelivery(joao.id, o.id);
    await give(o.id, zeId);
    expect(await row(o.id)).toMatchObject({ staffId: zeId, acceptedAt: null });
    expect(await ask(o.id, zeId)).toMatchObject({ accepted: false });
    // tirou e voltou para a primeira: é um pedido novo para ela
    await give(o.id, null);
    expect(await seen(o.id)).toBeNull();
    await give(o.id);
    expect(await ask(o.id)).toMatchObject({ accepted: false });
  });
  it("pedido de antes desta versão não pergunta nada, nem ao escolher a mesma pessoa", async () => {
    const o = await order({ courierId: joaoId });
    expect([await ask(o.id), await seen(o.id)]).toEqual([null, null]);
    await give(o.id);
    expect(await row(o.id)).toBeNull();
    expect(await mine.acceptDeliveryAction(o.id)).toMatchObject({ ok: true });
  });
  it("antes de a loja aceitar o pedido, ele não vê nem responde", async () => {
    const o = await offered({ status: "NEW", acceptedAt: null });
    expect(await seen(o.id)).toBeNull();
    expect((await mine.acceptDeliveryAction(o.id)).ok).toBe(false);
    expect((await mine.refuseDeliveryAction(o.id)).ok).toBe(false);
    await advanceOrder(shop.store.id, o.id, "NEW", 30);
    expect(await seen(o.id)).toEqual({ waiting: true, refusedBy: null });
  });
  it("já marcado como a caminho: não há o que perguntar", async () => {
    const o = await offered({ status: "READY", readyAt: new Date() });
    expect(await ask(o.id)).toMatchObject({ accepted: true });
    expect(await seen(o.id)).toEqual({ waiting: false, refusedBy: null });
  });
});

describe("o valor do combinado", () => {
  /** motoboy da rede trabalhando agora nesta loja */
  async function working(terms: Parameters<typeof closedDeal>[3], day: object = {}) {
    const rider: Rider = await w.rider();
    const { id } = await db.storeStaff.create({ data: { storeId: shop.store.id, userId: rider.user.id, role: "COURIER", name: "João", joinedAt: new Date(), endsAt: later(new Date(), 6 * HOUR) } });
    await closedDeal(shop, rider, [{ start: later(new Date(), -HOUR), staffId: id, doorOkAt: later(new Date(), -HOUR), ...day }], terms);
    const o = await order();
    await give(o.id, id);
    return ask(o.id, id);
  }
  it("por entrega; com valor maior para longe, é 'a partir de'", async () => {
    expect(await working({})).toMatchObject({ cents: 600, from: true });
    expect(await working({ terms: { farCents: null } })).toMatchObject({ cents: 600, from: false });
  });
  it("diária, dia cancelado ou de outra data: sem valor", async () => {
    expect(await working({ terms: { pay: "DAILY", perCents: null, farCents: null } })).toMatchObject({ cents: null, from: false });
    expect(await working({}, { cancelledAt: new Date() })).toMatchObject({ cents: null });
    expect(await working({}, { start: later(new Date(), -30 * HOUR), doorOkAt: later(new Date(), -30 * HOUR) })).toMatchObject({ cents: null });
  });
  it("combinado ilegível não impede a loja", async () => {
    expect(await working({ deal: { terms: { v: 9 } } })).toMatchObject({ accepted: false, cents: null });
  });
});

describe("aceitar", () => {
  it("uma vez; de novo não é erro; o quadro percebe", async () => {
    const o = await offered();
    const before = await stamp(o.id);
    expect(await mine.acceptDeliveryAction(o.id)).toMatchObject({ ok: true });
    expect(await stamp(o.id)).toBeGreaterThan(before);
    const at = (await row(o.id))!.acceptedAt;
    expect(await mine.acceptDeliveryAction(o.id)).toMatchObject({ ok: true });
    expect((await row(o.id))!.acceptedAt).toEqual(at);
    expect(await ask(o.id)).toMatchObject({ accepted: true });
    expect(await seen(o.id)).toEqual({ waiting: false, refusedBy: null });
  });
  it("só quem está com o pedido", async () => {
    const o = await offered();
    for (const u of [null, ze, shop.owner]) {
      as(u);
      expect((await mine.acceptDeliveryAction(o.id)).ok).toBe(false);
      expect((await mine.refuseDeliveryAction(o.id)).ok).toBe(false);
    }
    expect(await row(o.id)).toMatchObject({ acceptedAt: null, refusedAt: null });
    expect(await courierOf(o.id)).toBe(joaoId);
  });
  it("sair para entregar vale como aceite, pelo entregador ou pela loja", async () => {
    const [x, y] = [await offered(), await offered()];
    expect((await team.advanceDeliveryAction({ orderId: x.id, from: "ACCEPTED" })).ok).toBe(true);
    await advanceOrder(shop.store.id, y.id, "ACCEPTED");
    for (const o of [x, y]) {
      expect((await row(o.id))!.acceptedAt).not.toBeNull();
      expect(await ask(o.id)).toMatchObject({ accepted: true });
    }
  });
  it("aceitar enquanto a loja troca: o aceite nunca fica no nome da outra pessoa", async () => {
    for (let i = 0; i < 6; i++) {
      const o = await offered();
      await Promise.all([offer.acceptDelivery(joao.id, o.id).catch((e) => expect(e).toBeInstanceOf(offer.OfferError)), give(o.id, zeId)]);
      expect(await courierOf(o.id)).toBe(zeId);
      expect(await row(o.id)).toMatchObject({ staffId: zeId, acceptedAt: null });
    }
  });
});

describe("não posso", () => {
  it("solta o pedido, avisa a loja uma vez e conta quem foi", async () => {
    const o = await offered();
    const both = await Promise.all([mine.refuseDeliveryAction(o.id), mine.refuseDeliveryAction(o.id)]);
    expect(both.map((r) => r.ok)).toEqual([true, true]);
    await settle();
    expect(await courierOf(o.id)).toBeNull();
    expect((await row(o.id))!.refusedAt).not.toBeNull();
    expect(await seen(o.id)).toEqual({ waiting: false, refusedBy: "João" });
    expect(await ask(o.id)).toBeUndefined();
    const told = pushes.filter((p) => p.to === shop.owner.id);
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ body: expect.stringContaining("João"), url: `/painel/pedidos?pedido=${o.id}` });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).status).toBe("ACCEPTED");
  });
  it("a loja escolhe outra pessoa, ninguém ou a mesma: a recusa sai da tela", async () => {
    for (const next of [zeId, null, joaoId]) {
      const o = await offered();
      await offer.refuseDelivery(joao.id, o.id);
      await give(o.id, next);
      expect((await seen(o.id))?.refusedBy ?? null).toBeNull();
      if (next) expect(await ask(o.id, next)).toMatchObject({ accepted: false });
    }
  });
  it("mudou de ideia depois de aceitar, antes de sair: pode", async () => {
    const o = await offered();
    await offer.acceptDelivery(joao.id, o.id);
    expect((await mine.refuseDeliveryAction(o.id)).ok).toBe(true);
    expect(await row(o.id)).toMatchObject({ acceptedAt: null, refusedAt: expect.any(Date) });
  });
  it("depois que saiu, não", async () => {
    const o = await offered();
    await team.advanceDeliveryAction({ orderId: o.id, from: "ACCEPTED" });
    expect((await mine.refuseDeliveryAction(o.id)).ok).toBe(false);
    expect(await courierOf(o.id)).toBe(joaoId);
  });
  it("recusar e sair ao mesmo tempo: ou um, ou outro", async () => {
    for (let i = 0; i < 6; i++) {
      const o = await offered();
      await Promise.all([offer.refuseDelivery(joao.id, o.id).catch(() => undefined), staff.advanceDelivery(joao.id, o.id, "ACCEPTED").catch(() => undefined)]);
      const now = await db.order.findUniqueOrThrow({ where: { id: o.id } });
      expect(now.status === "READY" ? now.courierId : [now.status, now.courierId]).toEqual(now.status === "READY" ? joaoId : ["ACCEPTED", null]);
    }
  });
  it("a loja já escolheu outra pessoa antes de o aviso sair: não avisa", async () => {
    const o = await offered();
    await mine.refuseDeliveryAction(o.id);
    const { notifyRefused } = await import("@/lib/push");
    await settle();
    pushes.length = 0;
    await give(o.id, zeId);
    await notifyRefused(o.id);
    expect(pushes).toEqual([]);
  });
});

describe("a pergunta some com o fim", () => {
  it("concluir, cancelar, sair da equipe, corte do acesso e conta apagada", async () => {
    const x = await offered({ status: "READY" });
    await advanceOrder(shop.store.id, x.id, "READY");
    const y = await offered();
    await cancelOrderByStore(shop.store.id, y.id, "Acabou o gás");
    expect([await row(x.id), await row(y.id)]).toEqual([null, null]);
    const ends: ((u: TestUser, id: string) => Promise<unknown>)[] = [
      (_u, id) => staff.removeStaff(shop.store.id, id),
      async (_u, id) => {
        await db.storeStaff.update({ where: { id }, data: { endsAt: later(new Date(), HOUR) } });
        await db.$transaction((tx) => cutAccess(tx, id, new Date()));
      },
      (u) => eraseAccount(u.id),
    ];
    for (const end of ends) {
      const u = await w.user("Rui");
      const id = await join(u);
      const o = await order();
      await give(o.id, id);
      expect(await row(o.id)).not.toBeNull();
      await end(u, id);
      expect(await row(o.id)).toBeNull();
    }
  });
  it("a faxina tira o que sobrou de pedido encerrado e o esquecido há mais de um mês; agendado para a semana que vem fica", async () => {
    const [done, forgotten, ahead] = [await order({ status: "COMPLETED", completedAt: new Date() }), await order(), await order()];
    const days = (n: number) => later(new Date(), -n * 24 * HOUR);
    await db.deliveryOffer.createMany({ data: [{ orderId: done.id, staffId: joaoId }, { orderId: forgotten.id, staffId: joaoId, offeredAt: days(31) }, { orderId: ahead.id, staffId: joaoId, offeredAt: days(7) }] });
    expect((await purgeOldData()).offers).toBeGreaterThanOrEqual(2);
    expect([await row(done.id), await row(forgotten.id)]).toEqual([null, null]);
    expect(await row(ahead.id)).not.toBeNull();
  });
});

describe("o ponto do endereço", () => {
  it("a loja escolhe pela tela: o ponto entra depois, sem dado pessoal na consulta", async () => {
    const o = await order();
    as(shop.owner);
    expect(await desk.assignCourierAction({ orderId: o.id, courierId: joaoId })).toMatchObject({ ok: true });
    await settle();
    const a = (await ask(o.id))!;
    expect(a).toMatchObject({ door: DOOR_AT, store: STORE_AT });
    expect(a.km).toBeGreaterThan(0.5);
    expect(a.km).toBeLessThan(2);
    expect(map.urls).toHaveLength(1);
    expect(map.urls[0].host).toBe("nominatim.openstreetmap.org");
    expect(Object.fromEntries(map.urls[0].searchParams)).toEqual({ format: "json", limit: "1", countrycodes: "br", street: "Rua das Acácias, 20", city: "Rinópolis", state: "SP", country: "Brasil" });
    expect(map.agents[0]).toContain("Vitraa");
  });
  it("uma vez só, mesmo trocando de entregador e mesmo se falhou", async () => {
    const o = await offered();
    map.status = 503;
    await Promise.all([offer.locateOffer(o.id), offer.locateOffer(o.id)]);
    const asked = map.urls.length;
    expect(asked).toBeGreaterThan(0);
    expect(await ask(o.id)).toMatchObject({ door: null, km: null });
    map.status = 200;
    await give(o.id, null);
    await give(o.id, zeId);
    await offer.locateOffer(o.id);
    expect(map.urls).toHaveLength(asked);
    const p = await offered();
    await offer.locateOffer(p.id);
    await give(p.id, zeId);
    expect(await ask(p.id, zeId)).toMatchObject({ door: DOOR_AT });
  });
  it("espera mais de um segundo entre consultas, também de pedidos diferentes, e nunca leva o resto do pedido", async () => {
    map.reply = () => [];
    const [x, y] = [await offered(), await offered()];
    await Promise.all([offer.locateOffer(x.id), offer.locateOffer(y.id)]);
    expect(map.at.length).toBeGreaterThanOrEqual(4);
    map.at.sort((m, n) => m - n).slice(1).forEach((t, i) => expect(t - map.at[i]).toBeGreaterThanOrEqual(1_000));
    const sent = decodeURIComponent(map.urls.map(String).join(" ")).replace(/\+/g, " ");
    for (const secret of ["Fulana", "18900000003", "portão", "apto", x.id, y.id]) expect(sent).not.toContain(secret);
    // o bairro também é texto livre: não vai
    expect(sent).not.toContain("Vila Nova");
  }, 40_000);
  it("em desenvolvimento e nos testes, sem ligar de propósito, não consulta", async () => {
    vi.stubEnv("GEOCODE_DOOR", "");
    const o = await offered();
    await offer.locateOffer(o.id);
    vi.stubEnv("GEOCODE_DOOR", "1");
    expect(map.urls).toHaveLength(0);
    expect((await row(o.id))!.geoAt).toBeNull();
  });
  it("pedidos à espera do ponto não tomam a vez de quem usa a própria localização", async () => {
    const reply = map.reply;
    map.reply = () => [];
    const orders = await Promise.all([offered(), offered(), offered()]);
    const doors = Promise.all(orders.map((o) => offer.locateOffer(o.id)));
    await new Promise((r) => setTimeout(r, 200));
    const people = await Promise.all([1, 2, 3, 4].map((n) => reverseGeocode(-21.7 - n / 100, -50.7)));
    expect(people).not.toContain("error");
    await doors;
    // e nenhum pedido ficou sem consulta
    expect(new Set(map.urls.filter((u) => u.pathname === "/search").map(String)).size).toBe(2);
    expect(map.urls.filter((u) => u.pathname === "/search")).toHaveLength(6);
    map.reply = reply;
  }, 60_000);
  it("sem vez nenhuma, o pedido não gasta a chance dele", async () => {
    const o = await offered();
    await db.rateLimit.create({ data: { key: rateLimitStoreKey("nominatim-entrega"), count: 1, resetAt: new Date(Date.now() + 3_600_000) } });
    vi.useFakeTimers({ toFake: ["setTimeout"] });
    const done = offer.locateOffer(o.id);
    let over = false;
    void done.then(() => (over = true));
    while (!over) {
      await vi.advanceTimersByTimeAsync(5_000);
      await new Promise((r) => setImmediate(r));
    }
    vi.useRealTimers();
    expect(map.urls).toHaveLength(0);
    expect((await row(o.id))!.geoAt).toBeNull();
  });
  it("ponto longe demais da loja não vale", async () => {
    const o = await offered();
    map.reply = () => [{ lat: "-23.55", lon: "-46.63" }];
    await offer.locateOffer(o.id);
    expect(await ask(o.id)).toMatchObject({ door: null });
  });
  it("mapa fora do ar ou com resposta estranha nunca lança nem escreve o endereço em log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const reply of [() => { throw new Error("sem rede: Rua das Acácias"); }, () => "lixo", () => [{ lat: "x", lon: null }]]) {
      const o = await offered();
      map.reply = reply;
      await offer.locateOffer(o.id);
      expect(await ask(o.id)).toMatchObject({ door: null });
    }
    await offer.locateOffer("nao-existe");
    expect(JSON.stringify(log.mock.calls)).not.toContain("Acácias");
    log.mockRestore();
  }, 40_000);
  it("concluído enquanto o mapa respondia: não recria nada", async () => {
    const o = await offered();
    map.reply = () => [{ lat: String(DOOR_AT.lat), lon: String(DOOR_AT.lng) }];
    await Promise.all([offer.locateOffer(o.id), cancelOrderByStore(shop.store.id, o.id, "Acabou")]);
    expect(await row(o.id)).toBeNull();
  });
  it("do que o cliente digitou, só a rua e o número", () => {
    const cases: [string, string | null][] = [
      ["Rua B, 20, Centro", "Rua B, 20"],
      ["Rua 7 de Setembro 45 casa dos fundos", "Rua 7 de Setembro, 45"],
      ["Rua 5, 120", "Rua 5, 120"],
      ["Rua 5", "Rua 5"],
      ["Av. Brasil nº 1200 apto 3 falar com Fulana", "Av. Brasil, 1200"],
      ["Rua das Flores, s/nº — Centro", "Rua das Flores"],
      ["Rua das Flores s/n", "Rua das Flores"],
      ["Rua das Flores, casa da Fulana, 20", "Rua das Flores, 20"],
      ["Rua das Flores perto da casa da Fulana", "Rua das Flores"],
      ["Rua das Flores (Fulana) 20", "Rua das Flores, 20"],
      ["Rua das Flores 18 99111-2222", null],
      ["Rua das Flores, 18991112222", "Rua das Flores"],
      ["Rua das Flores senha 1234", "Rua das Flores"],
      ["Rua B interfone 1234", "Rua B"],
      ["Rua das Flores portão vizinha da dona Fulana", "Rua das Flores"],
      ["Fulana Teste, Rua B, 20", null],
      ["Fulana Teste", null],
      ["R. das Flores, 20", "R. das Flores, 20"],
      ["Tv. das Violetas 7", "Tv. das Violetas, 7"],
      ["Praça da Matriz, 1", "Praça da Matriz, 1"],
      ["Rodovia Teste km 5", "Rodovia Teste km, 5"],
      ["fulana@exemplo.invalid", null],
      ["", null],
    ];
    for (const [typed, street] of cases) expect([typed, doorQuery(typed)]).toEqual([typed, street]);
  });
});

describe("aviso ao entregador", () => {
  it("'Pedido novo' abre o pedido no app", async () => {
    const o = await order();
    as(shop.owner);
    await desk.assignCourierAction({ orderId: o.id, courierId: joaoId });
    await settle();
    expect(pushes.filter((p) => p.to === joao.id)).toEqual([expect.objectContaining({ title: expect.stringMatching(/^Pedido novo/), url: `/motoboy/entregas?pedido=${o.id}` })]);
  });
});

describe("byte nulo no que vem de fora", () => {
  const bad = "abcdefgh\0ij";
  it("no número do pedido: recusa, sem erro", async () => {
    const results = [
      team.advanceDeliveryAction({ orderId: bad, from: "ACCEPTED" }), team.askStoreAction({ orderId: bad, reason: "NO_CODE" }),
      track.arrivingAction({ orderId: bad }), track.startShareAction({ orderId: bad }), track.stopShareAction({ orderId: bad }),
      mine.acceptDeliveryAction(bad), mine.refuseDeliveryAction(bad),
    ];
    for (const r of await Promise.all(results)) expect(r.ok).toBe(false);
    const sent = await postSpot(new Request("http://loja.teste/x", { method: "POST", headers: { host: "loja.teste", origin: "http://loja.teste" }, body: JSON.stringify({ orderId: bad, ...STORE_AT, accuracy: 5 }) }));
    expect(sent.status).toBe(400);
    as(shop.owner);
    expect((await getSpot(new Request("http://x"), { params: Promise.resolve({ id: bad }) })).status).toBe(404);
    expect((await desk.assignCourierAction({ orderId: bad, courierId: joaoId })).ok).toBe(false);
    const o = await order();
    expect((await desk.assignCourierAction({ orderId: o.id, courierId: bad })).ok).toBe(false);
  });
  it("em 'com quem ficou': tira e guarda o resto", async () => {
    const o = await offered({ status: "READY" });
    await db.orderHandoff.create({ data: { orderId: o.id, code: "1234" } });
    expect((await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "Ma\0ria" })).ok).toBe(true);
    expect((await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).leftWith?.replace(" ", "")).toBe("Maria");
    expect((await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "\0\0\0" })).ok).toBe(false);
  });
});


