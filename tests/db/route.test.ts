/** Rota pelas ruas (Google): quem pode pedir, o que sai daqui, os limites do mês e do pedido, e a chave do mapa. */
import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const as = (u: TestUser | null) => void (me = u);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));

const staff = await import("@/lib/staff");
const track = await import("@/lib/track");
const { hashOrderToken } = await import("@/lib/orders");
const { DAY_MAX, MONTH_MAX, dayKey, googleMonth, openMap, purgeRoutes, reserveRoute } = await import("@/lib/map-use");
const { POST: postRoute } = await import("@/app/api/motoboy/rota/route");
const { GET: getRoute } = await import("@/app/api/pedido/[id]/rota/route");
const { POST: postMap } = await import("@/app/api/mapa/route");

const w = courierWorld(`rota-${randomUUID().slice(0, 8)}`);
const STORE_AT = { lat: -21.7255, lng: -50.7205 };
const DOOR_AT = { lat: -21.7301, lng: -50.7298 };
const HERE = { lat: -21.727123, lng: -50.722456 };
const HERE_SENT = { location: { latLng: { latitude: -21.72712, longitude: -50.72246 } } };
const SECRET = "chave-inventada-do-servidor";
const BROWSER = "chave-inventada-do-navegador";
const tokenOf = (orderId: string) => `token-inventado-${orderId}`;
const PATH = "_p~iF~ps|U_ulLnnqC";
const latLng = (p: { lat: number; lng: number }) => ({ latLng: { latitude: p.lat, longitude: p.lng } });

type Sent = { url: string; headers: Headers; body: Record<string, unknown>; redirect?: string };
const google = { calls: [] as Sent[], status: 200, wait: async () => {}, reply: (): unknown => ({}) };
const found = (more: { end?: typeof DOOR_AT; destination?: unknown; origin?: unknown } = {}) => ({
  routes: [{ distanceMeters: 1_840, polyline: { encodedPolyline: PATH }, legs: [{ startLocation: latLng(STORE_AT), endLocation: latLng(more.end ?? DOOR_AT) }] }],
  geocodingResults: { destination: more.destination ?? { geocoderStatus: {}, type: ["street_address"], placeId: "x" }, ...(more.origin ? { origin: more.origin } : {}) },
});
vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
  google.calls.push({ url: String(url), headers: new Headers(init.headers), body: JSON.parse(String(init.body)), redirect: init.redirect });
  await google.wait();
  return new Response(JSON.stringify(google.reply()), { status: google.status });
});

let shop: Shop;
let joao: TestUser, ze: TestUser, cliente: TestUser;
let joaoId = "", zeId = "";
async function join(u: TestUser) {
  const { id, token } = await staff.inviteStaff(shop.store.id, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  return id;
}
const order = (more: Record<string, unknown> = {}, id = randomUUID()) =>
  db.order.create({
    data: { id, storeId: shop.store.id, userId: cliente.id, courierId: joaoId, tokenHash: hashOrderToken(tokenOf(id)), number: Math.floor(Math.random() * 1e6), status: "READY", acceptedAt: new Date(), readyAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana Teste", customerPhone: "18900000003", address: "Rua das Acácias, 20, apto 3 senha 4321 — Vila Nova", neighborhood: "Vila Nova", reference: "portão azul", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, ...more },
  });
const headers = (origin = "http://x.teste") => ({ origin, host: "x.teste", "content-type": "application/json" });
const read = async (r: Response) => ({ status: r.status, cache: r.headers.get("cache-control"), body: await r.json() });
const ask = async (body: unknown, origin?: string) => read(await postRoute(new Request("http://x.teste/api/motoboy/rota", { method: "POST", headers: headers(origin), body: typeof body === "string" ? body : JSON.stringify(body) })));
const see = async (id: string, token: string | null = tokenOf(id)) => read(await getRoute(new NextRequest(`http://x.teste/api/pedido/${id}/rota${token ? `?t=${token}` : ""}`), { params: Promise.resolve({ id }) }));
const map = async (body: unknown, origin?: string) => read(await postMap(new Request("http://x.teste/api/mapa", { method: "POST", headers: headers(origin), body: JSON.stringify(body) })));
const share = async (id: string, at = new Date()) => {
  await track.startShare(joao.id, id);
  await track.saveSpot(joao.id, id, { ...HERE, accuracy: 10 }, at);
};
/** os 20 s entre duas já passaram */
const later = (orderId: string) => db.orderRoute.updateMany({ where: { orderId }, data: { lastAt: new Date(Date.now() - 21_000) } });
const used = async (kind: string) => (await db.mapUse.findUnique({ where: { month_kind: { month: googleMonth(), kind } } }))?.count ?? 0;
const setUsed = (kind: string, count: number) => db.mapUse.upsert({ where: { month_kind: { month: googleMonth(), kind } }, create: { month: googleMonth(), kind, count }, update: { count } });
/** contas do dia: site, loja, pessoa e pedido */
type Kind = "ROUTE" | "MAP";
type Scope = "SITE" | "STORE" | "PERSON" | "ORDER";
const today = async (kind: Kind, scope: Scope, id = "") => (await db.rateLimit.findUnique({ where: { key: dayKey(kind, scope, id) } }))?.count ?? 0;
const setToday = (kind: Kind, scope: Scope, id: string, count: number) => {
  const key = dayKey(kind, scope, id);
  return db.rateLimit.upsert({ where: { key }, create: { key, count, resetAt: new Date(Date.now() + 86_400_000) }, update: { count } });
};
const reserve = (orderId: string, side: "RIDER" | "CUSTOMER" = "RIDER") => reserveRoute({ orderId, side, storeId: shop.store.id, userId: side === "RIDER" ? joao.id : null });
const none = (why: string) => ({ route: null, why });
const ROUTE = { route: { path: PATH, meters: 1_840, to: DOOR_AT, exact: true } };

beforeAll(async () => {
  shop = await w.store({ latitude: STORE_AT.lat, longitude: STORE_AT.lng });
  [joao, ze, cliente] = [await w.user("João"), await w.user("Zé"), await w.user("Fulana")];
  [joaoId, zeId] = [await join(joao), await join(ze)];
});
beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("GOOGLE_ROUTES_KEY", SECRET);
  vi.stubEnv("GOOGLE_MAPS_BROWSER_KEY", BROWSER);
  vi.stubEnv("GOOGLE_ROUTES_ENDPOINT", "");
  Object.assign(google, { status: 200, wait: async () => {}, reply: () => found() });
  google.calls.length = 0;
  as(joao);
  await db.order.deleteMany({ where: { storeId: shop.store.id } });
  await db.rateLimit.deleteMany({});
  await db.mapUse.deleteMany({});
});
afterAll(async () => {
  await db.mapUse.deleteMany({});
  await w.clean();
});

describe("o que vai ao Google", () => {
  it("motoboy → cliente: só rua, número, cidade e UF; tarifa básica; só os campos usados", async () => {
    const o = await order();
    const r = await ask({ orderId: o.id, leg: "door", from: HERE });
    expect(r).toEqual({ status: 200, cache: "no-store", body: ROUTE });
    const [c] = google.calls;
    expect(c.url).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
    expect(c.body).toEqual({
      origin: HERE_SENT,
      destination: { address: "Rua das Acácias, 20, Rinópolis - SP, Brasil" },
      travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", polylineQuality: "HIGH_QUALITY", languageCode: "pt-BR", regionCode: "BR",
    });
    expect(c.headers.get("x-goog-api-key")).toBe(SECRET);
    expect(c.headers.get("x-goog-fieldmask")).not.toMatch(/\*|duration|steps/);
    expect(c.redirect).toBe("error");
    expect(JSON.stringify([c.body, [...c.headers]])).not.toMatch(/Fulana|4321|Vila Nova|port|1890|apto/);
  });
  it("sem posição, a entrega sai da loja; até a loja, a posição é obrigatória", async () => {
    const o = await order({ status: "ACCEPTED", readyAt: null });
    expect((await ask({ orderId: o.id, leg: "door" })).body).toEqual(ROUTE);
    expect(google.calls[0].body.origin).toEqual({ location: latLng(STORE_AT) });
    expect((await ask({ orderId: o.id, leg: "store" })).status).toBe(400);
    await later(o.id);
    google.reply = () => found({ end: STORE_AT, destination: {} });
    expect((await ask({ orderId: o.id, leg: "store", from: HERE })).body).toEqual({ route: { ...ROUTE.route, to: STORE_AT } });
    expect(google.calls[1].body.destination).toEqual({ location: latLng(STORE_AT) });
  });
  it("loja sem ponto no mapa vai pelo endereço dela", async () => {
    await db.store.update({ where: { id: shop.store.id }, data: { latitude: null, longitude: null } });
    try {
      const o = await order();
      google.reply = () => found({ origin: { type: ["route"] } });
      expect((await ask({ orderId: o.id, leg: "door" })).body).toEqual(ROUTE);
      expect(google.calls[0].body.origin).toEqual({ address: "Rua A, 1, Rinópolis - SP, Brasil" });
      await later(o.id);
      google.reply = () => found({ origin: { type: ["route"], partialMatch: true } });
      expect((await ask({ orderId: o.id, leg: "door" })).body).toEqual(none("unfound"));
    } finally {
      await db.store.update({ where: { id: shop.store.id }, data: { latitude: STORE_AT.lat, longitude: STORE_AT.lng } });
    }
  });
  it("o serviço falso só vale fora de produção, e só neste computador", async () => {
    const hosts: string[] = [];
    for (const [env, endpoint] of [["development", "http://127.0.0.1:3999/rota"], ["production", "http://127.0.0.1:3999/rota"], ["development", "https://outro.exemplo.invalid/rota"]]) {
      const o = await order();
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("GOOGLE_ROUTES_ENDPOINT", endpoint);
      await ask({ orderId: o.id, leg: "door", from: HERE });
      hosts.push(new URL(google.calls.at(-1)!.url).host);
    }
    expect(hosts).toEqual(["127.0.0.1:3999", "routes.googleapis.com", "routes.googleapis.com"]);
  });
});

describe("resposta do Google", () => {
  it("só rua: exact false. Achado em parte, bairro ou cidade, longe da loja, sem rota: unfound", async () => {
    const answers: unknown[] = [];
    for (const reply of [
      found({ destination: { type: ["route"] } }),
      found({ destination: { type: ["street_address"], partialMatch: true } }),
      found({ destination: { type: ["locality", "political"] } }),
      found({ destination: {} }),
      found({ end: { lat: -23.55, lng: -46.63 } }),
      {},
    ]) {
      google.reply = () => reply;
      answers.push((await ask({ orderId: (await order()).id, leg: "door", from: HERE })).body);
    }
    expect(answers).toEqual([{ route: { ...ROUTE.route, exact: false } }, ...Array(5).fill(none("unfound"))]);
  });
  it("endereço que não dá para separar, ou posição em outra região, nem sai daqui", async () => {
    expect((await ask({ orderId: (await order({ address: "perto da praça, falar com alguém" })).id, leg: "door", from: HERE })).body).toEqual(none("unfound"));
    expect((await ask({ orderId: (await order()).id, leg: "door", from: { lat: -23.55, lng: -46.63 } })).body).toEqual(none("unfound"));
    expect([google.calls.length, await used("ROUTE")]).toEqual([0, 0]);
  });
  it("falha não trava a tela, e nem a chave nem a posição vão para resposta ou log", async () => {
    const logs = (["log", "warn", "error", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const out: unknown[] = [];
    const answers: string[] = [];
    const ok = async () => {};
    const bad: [number, () => unknown, () => Promise<void>][] = [
      [403, () => ({ error: { message: `API key ${SECRET} not valid` } }), ok],
      [500, () => ({}), ok],
      [200, () => ({ routes: [{ distanceMeters: "x" }] }), ok],
      [200, () => found(), async () => { throw new Error(`falhou ${SECRET} ${HERE.lat}`); }],
      [404, () => ({ error: {} }), ok],
    ];
    for (const [status, reply, wait] of bad) {
      Object.assign(google, { status, reply, wait });
      const r = await ask({ orderId: (await order()).id, leg: "door", from: HERE });
      out.push(r);
      answers.push(r.body.why);
    }
    const all = JSON.stringify([out, logs.flatMap((l) => l.mock.calls.map((c) => c.map(String)))]);
    logs.forEach((l) => l.mockRestore());
    expect(answers).toEqual(["error", "error", "error", "error", "unfound"]);
    expect(all).not.toMatch(/chave-inventada|21\.727|50\.722|Acácias/);
  });
  it("nada fica guardado além da conta", async () => {
    const o = await order();
    await ask({ orderId: o.id, leg: "door", from: HERE });
    expect(await db.orderRoute.findMany({ where: { orderId: o.id } })).toEqual([{ orderId: o.id, side: "RIDER", count: 1, lastAt: expect.any(Date) }]);
    expect(await db.orderTrack.count({ where: { orderId: o.id } })).toBe(0);
    expect(await db.mapUse.findMany({})).toEqual([{ month: googleMonth(), kind: "ROUTE", count: 1 }]);
  });
});

describe("quem pode pedir a rota do motoboy", () => {
  it("só quem está com o pedido agora", async () => {
    const o = await order();
    const body = { orderId: o.id, leg: "door", from: HERE };
    as(ze);
    expect((await ask(body)).status).toBe(404);
    as(shop.owner);
    expect((await ask(body)).status).toBe(404);
    as(null);
    expect((await ask(body)).status).toBe(401);
    as(joao);
    for (const change of [{ status: "COMPLETED" }, { status: "CANCELLED" }, { status: "NEW" }, { status: "READY", courierId: zeId }, { courierId: joaoId, mode: "PICKUP" }] as const) {
      await db.order.update({ where: { id: o.id }, data: change });
      expect((await ask(body)).status).toBe(404);
    }
    expect(google.calls).toHaveLength(0);
  });
  it("origem e corpo", async () => {
    const o = await order();
    const body = { orderId: o.id, leg: "door", from: HERE };
    expect((await ask(body, "http://outro.teste")).status).toBe(403);
    for (const bad of ["{", "null", { ...body, leg: "casa" }, { ...body, from: { lat: 91, lng: 0 } }, { ...body, from: { lat: "1", lng: 0 } }, { ...body, orderId: 1 }]) expect((await ask(bad)).status).toBe(400);
    expect((await ask({ ...body, x: "a".repeat(2_000) })).status).toBe(413);
    expect(google.calls).toHaveLength(0);
  });
  it("sem as duas chaves: off, sem contar", async () => {
    const o = await order();
    for (const k of ["GOOGLE_ROUTES_KEY", "GOOGLE_MAPS_BROWSER_KEY"]) {
      vi.stubEnv(k, " ");
      expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("off"));
      vi.stubEnv(k, "x");
    }
    expect([google.calls.length, await db.orderRoute.count({ where: { orderId: o.id } })]).toEqual([0, 0]);
  });
});

describe("rota do cliente", () => {
  it("da última posição até o endereço, com o link ou a conta", async () => {
    const o = await order();
    await share(o.id);
    as(null);
    const r = await see(o.id);
    expect(r).toEqual({ status: 200, cache: "private, no-store", body: ROUTE });
    expect(google.calls[0].body.origin).toEqual(HERE_SENT);
    await later(o.id);
    as(cliente);
    expect((await see(o.id, null)).body).toEqual(ROUTE);
  });
  it("sem link nem conta, não existe", async () => {
    const o = await order();
    await share(o.id);
    for (const [u, t] of [[null, null], [null, "errado"], [joao, null], [shop.owner, null]] as const) {
      as(u);
      expect((await see(o.id, t)).status).toBe(404);
    }
    expect(google.calls).toHaveLength(0);
  });
  it("some junto com a posição: desligada, velha, entregue ou trocada", async () => {
    const o = await order();
    expect((await see(o.id)).body).toEqual(none("off"));
    await share(o.id, new Date(Date.now() - 16 * 60_000));
    expect((await see(o.id)).body).toEqual(none("off"));
    await track.stopShare(joao.id, o.id);
    expect((await see(o.id)).body).toEqual(none("off"));
    await share(o.id);
    await db.order.update({ where: { id: o.id }, data: { courierId: zeId } });
    expect((await see(o.id)).body).toEqual(none("off"));
    await db.order.update({ where: { id: o.id }, data: { courierId: joaoId, status: "COMPLETED" } });
    expect((await see(o.id)).body).toEqual(none("off"));
    expect(google.calls).toHaveLength(0);
  });
  it("desligou enquanto o Google respondia: o trajeto não sai", async () => {
    const o = await order();
    await share(o.id);
    google.wait = async () => void (await track.stopShare(joao.id, o.id));
    expect((await see(o.id)).body).toEqual(none("off"));
    expect(google.calls).toHaveLength(1);
  });
});

describe("limites", () => {
  it("50 pedidos ao mesmo tempo não passam do teto do mês, e no teto o Google não é chamado", async () => {
    await setUsed("ROUTE", MONTH_MAX - 3);
    const orders = await Promise.all(Array.from({ length: 50 }, () => order()));
    const got = await Promise.all(orders.map((o) => reserve(o.id)));
    expect(got.filter((g) => g === null)).toHaveLength(3);
    expect(got.filter((g) => g === "limit")).toHaveLength(47);
    expect(await used("ROUTE")).toBe(MONTH_MAX);
    expect((await ask({ orderId: (await order()).id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    expect(google.calls).toHaveLength(0);
  });
  it("o mesmo pedido, 50 vezes juntas: uma só, somando os dois trechos", async () => {
    const o = await order();
    const got = await Promise.all(Array.from({ length: 50 }, () => reserve(o.id)));
    expect(got.filter((g) => g === null)).toHaveLength(1);
    expect(got.filter((g) => g === "wait")).toHaveLength(49);
    expect(await used("ROUTE")).toBe(1);
    expect((await ask({ orderId: o.id, leg: "store", from: HERE })).body).toEqual(none("wait"));
  });
  it("40 do motoboy e 15 do cliente por pedido, cada lado na sua conta", async () => {
    const o = await order();
    await share(o.id);
    const lastAt = new Date(Date.now() - 21_000);
    await db.orderRoute.createMany({ data: [{ orderId: o.id, side: "RIDER", count: 39, lastAt }, { orderId: o.id, side: "CUSTOMER", count: 14, lastAt }] });
    const both = async () => [(await ask({ orderId: o.id, leg: "door", from: HERE })).body, (await see(o.id)).body];
    expect(await both()).toEqual([ROUTE, ROUTE]);
    await later(o.id);
    expect(await both()).toEqual([none("limit"), none("limit")]);
    expect([google.calls.length, await used("ROUTE")]).toEqual([2, 2]);
  });
  it("o mês vira à meia-noite do Pacífico", () => {
    expect(["2027-02-01T07:59:59Z", "2027-02-01T08:00:00Z", "2027-07-01T06:59:59Z", "2027-07-01T07:00:00Z"].map((d) => googleMonth(new Date(d)))).toEqual(["2027-01", "2027-02", "2027-06", "2027-07"]);
  });
  it("sem conseguir contar, não chama o Google", async () => {
    const o = await order();
    const spy = vi.spyOn(db, "$transaction").mockRejectedValue(new Error("fora do ar"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await ask({ orderId: o.id, leg: "door", from: HERE });
    spy.mockRestore();
    quiet.mockRestore();
    expect([r.status, r.body, google.calls.length]).toEqual([200, none("error"), 0]);
  });
  it("a faxina tira a conta do pedido terminado e a do mês antigo", async () => {
    const [done, open] = [await order({ status: "COMPLETED" }), await order()];
    await db.orderRoute.createMany({ data: [done, open].map((o) => ({ orderId: o.id, side: "RIDER", lastAt: new Date() })) });
    await db.mapUse.createMany({ data: [{ month: "2020-01", kind: "MAP" }, { month: googleMonth(), kind: "MAP" }] });
    await purgeRoutes(new Date());
    expect((await db.orderRoute.findMany({ where: { orderId: { in: [done.id, open.id] } } })).map((r) => r.orderId)).toEqual([open.id]);
    expect((await db.mapUse.findMany({})).map((m) => m.month)).toEqual([googleMonth()]);
  });
});

describe("limites do dia", () => {
  const LEFT = 3;
  it("os tetos combinados", () => {
    expect(DAY_MAX).toEqual({ ROUTE: { PERSON: 80, STORE: 100, SITE: 300 }, MAP: { PERSON: 30, ORDER: 30, STORE: 100, SITE: 300 } });
  });
  it.each(["PERSON", "STORE", "SITE"] as const)("rotas, teto %s: 50 juntas passam só as que cabem, e a recusada não gasta nada", async (scope) => {
    const ids = { PERSON: joao.id, STORE: shop.store.id, SITE: "" };
    await setToday("ROUTE", scope, ids[scope], DAY_MAX.ROUTE[scope] - LEFT);
    const orders = await Promise.all(Array.from({ length: 50 }, () => order()));
    const got = await Promise.all(orders.map((o) => reserve(o.id)));
    expect([got.filter((g) => g === null).length, got.filter((g) => g === "limit").length]).toEqual([LEFT, 50 - LEFT]);
    for (const s of ["PERSON", "STORE", "SITE"] as const) expect([s, await today("ROUTE", s, ids[s])]).toEqual([s, s === scope ? DAY_MAX.ROUTE[s] : LEFT]);
    expect([await db.orderRoute.count({ where: { orderId: { in: orders.map((o) => o.id) } } }), await used("ROUTE")]).toEqual([LEFT, LEFT]);
    expect((await ask({ orderId: (await order()).id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    expect(google.calls).toHaveLength(0);
  });
  it.each(["PERSON", "ORDER", "STORE", "SITE"] as const)("mapas, teto %s: 50 juntas", async (scope) => {
    const o = await order();
    // cada uma com a sua pessoa e o seu pedido, menos no teto que está em teste
    const by = (i: number) => ({ userId: scope === "PERSON" ? joao.id : `p${i}`, orderId: scope === "ORDER" ? o.id : `o${i}`, storeId: shop.store.id });
    const id = { PERSON: joao.id, ORDER: o.id, STORE: shop.store.id, SITE: "" }[scope];
    await setToday("MAP", scope, id, DAY_MAX.MAP[scope] - LEFT);
    const got = await Promise.all(Array.from({ length: 50 }, (_, i) => openMap(by(i))));
    expect(got.filter(Boolean)).toHaveLength(LEFT);
    expect(await today("MAP", scope, id)).toBe(DAY_MAX.MAP[scope]);
    for (const s of ["STORE", "SITE"] as const) if (s !== scope) expect([s, await today("MAP", s, s === "STORE" ? shop.store.id : "")]).toEqual([s, LEFT]);
    expect(await used("MAP")).toBe(LEFT);
  });
  it("no teto do mês, a recusada não gasta o dia nem a vez do pedido", async () => {
    await setUsed("ROUTE", MONTH_MAX);
    const o = await order();
    expect(await reserve(o.id)).toBe("limit");
    expect([await today("ROUTE", "PERSON", joao.id), await today("ROUTE", "STORE", shop.store.id), await today("ROUTE", "SITE"), await db.orderRoute.count({ where: { orderId: o.id } })]).toEqual([0, 0, 0, 0]);
  });
  it("a rota do cliente conta para a loja, não para quem entrega", async () => {
    const o = await order();
    await share(o.id);
    expect((await see(o.id)).body).toEqual(ROUTE);
    expect([await today("ROUTE", "PERSON", joao.id), await today("ROUTE", "STORE", shop.store.id), await today("ROUTE", "SITE")]).toEqual([0, 1, 1]);
    await setToday("ROUTE", "STORE", shop.store.id, DAY_MAX.ROUTE.STORE);
    await later(o.id);
    expect((await see(o.id)).body).toEqual(none("limit"));
  });
  it("o dia do site é o do Google, no horário do Pacífico, com e sem horário de verão", () => {
    const at = (d: string) => dayKey("MAP", "SITE", "", new Date(d));
    for (const [before, after] of [["2027-02-02T07:59:59Z", "2027-02-02T08:00:00Z"], ["2027-07-02T06:59:59Z", "2027-07-02T07:00:00Z"]]) expect(at(before)).not.toBe(at(after));
    expect(at("2027-02-02T02:59:59Z")).toBe(at("2027-02-02T03:00:00Z"));
  });
  it("o dia de pessoa e loja vira à meia-noite de São Paulo; o que fica gravado é um código, e sai na faxina", async () => {
    const at = (d: string) => dayKey("ROUTE", "PERSON", joao.id, new Date(d));
    expect(at("2027-02-02T02:59:59Z")).toBe(at("2027-02-01T03:00:00Z"));
    expect(at("2027-02-02T03:00:00Z")).not.toBe(at("2027-02-02T02:59:59Z"));
    expect(at("2027-02-02T03:00:00Z")).not.toContain(joao.id);
    await reserve((await order()).id);
    const row = () => db.rateLimit.findUnique({ where: { key: dayKey("ROUTE", "PERSON", joao.id) } });
    const reset = (await row())!.resetAt.getTime() - Date.now();
    expect(reset > 86_000_000 && reset <= 86_400_000).toBe(true);
  });
});

describe("POST /api/mapa", () => {
  it("motoboy com loja: a chave do navegador, e conta uma abertura", async () => {
    expect(await map({ for: "rider", ready: true })).toEqual({ status: 200, cache: "no-store", body: { key: BROWSER } });
    expect(await used("MAP")).toBe(1);
    as(cliente);
    expect((await map({ for: "rider", ready: true })).status).toBe(403);
    as(null);
    expect((await map({ for: "rider", ready: true })).status).toBe(401);
    expect(await used("MAP")).toBe(1);
  });
  it("cliente: só com o link ou a conta, e só com a posição valendo", async () => {
    const o = await order();
    as(null);
    const body = { for: "order", orderId: o.id, token: tokenOf(o.id), ready: true };
    expect((await map(body)).body).toEqual({ key: null });
    await share(o.id);
    expect((await map(body)).body).toEqual({ key: BROWSER });
    expect((await map({ ...body, token: "errado" })).status).toBe(404);
    expect((await map({ ...body, token: undefined })).status).toBe(404);
    expect(await used("MAP")).toBe(1);
  });
  it("página com a política antiga: manda recarregar, sem contar", async () => {
    expect((await map({ for: "rider", ready: false })).body).toEqual({ key: null, reload: true });
    expect(await used("MAP")).toBe(0);
    await setUsed("MAP", MONTH_MAX);
    expect((await map({ for: "rider", ready: false })).body).toEqual({ key: null });
    await setUsed("MAP", 0);
    vi.stubEnv("GOOGLE_ROUTES_KEY", "");
    expect((await map({ for: "rider", ready: false })).body).toEqual({ key: null });
  });
  it("teto do mês, também com 50 juntas", async () => {
    await setUsed("MAP", MONTH_MAX - 2);
    const got = await Promise.all(Array.from({ length: 50 }, () => openMap({})));
    expect(got.filter(Boolean)).toHaveLength(2);
    expect((await map({ for: "rider", ready: true })).body).toEqual({ key: null });
    expect(await used("MAP")).toBe(MONTH_MAX);
  });
  it("passou do dia: key null com 200, e nem manda recarregar", async () => {
    const o = await order();
    await share(o.id);
    const asks = [{ for: "rider" }, { for: "order", orderId: o.id, token: tokenOf(o.id) }];
    const full: [Scope, string, unknown][] = [["PERSON", joao.id, asks[0]], ["ORDER", o.id, asks[1]], ["STORE", shop.store.id, asks[0]], ["STORE", shop.store.id, asks[1]], ["SITE", "", asks[0]], ["SITE", "", asks[1]]];
    for (const [scope, id, body] of full) {
      await db.rateLimit.deleteMany({});
      await setToday("MAP", scope, id, DAY_MAX.MAP[scope]);
      for (const ready of [true, false]) expect(await map({ ...(body as object), ready })).toEqual({ status: 200, cache: "no-store", body: { key: null } });
    }
    expect(await used("MAP")).toBe(0);
  });
  it("a abertura do motoboy conta para a loja do pedido que está com ele; sem pedido, só para ele e o site", async () => {
    const counts = () => Promise.all([today("MAP", "PERSON", joao.id), today("MAP", "STORE", shop.store.id), today("MAP", "SITE")]);
    await map({ for: "rider", ready: true });
    expect(await counts()).toEqual([1, 0, 1]);
    await order({ status: "COMPLETED" });
    await map({ for: "rider", ready: true });
    expect(await counts()).toEqual([2, 0, 2]);
    await order({ status: "ACCEPTED", readyAt: null });
    await map({ for: "rider", ready: true });
    expect(await counts()).toEqual([3, 1, 3]);
  });
  it("outra origem, corpo errado e chave do servidor", async () => {
    expect((await map({ for: "rider", ready: true }, "http://outro.teste")).status).toBe(403);
    for (const bad of [{}, { for: "loja", ready: true }, { for: "rider" }, { for: "order", ready: true }]) expect((await map(bad)).status).toBe(400);
    expect(JSON.stringify(await map({ for: "rider", ready: true }))).not.toContain(SECRET);
  });
});
