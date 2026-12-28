/** Rota pelas ruas (Geoapify): quem pode pedir, o que sai daqui, o que vale como endereço achado e os limites. */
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
const { DAY_MAX, SITE_CREDITS, creditsKey, dayKey, purgeRoutes, reserveRoute } = await import("@/lib/map-use");
const { decodePath, lineOf } = await import("@/lib/route-text");
const { forgetPlaces } = await import("@/lib/geoapify");
const { POST: postRoute } = await import("@/app/api/motoboy/rota/route");
const { GET: getRoute } = await import("@/app/api/pedido/[id]/rota/route");

const w = courierWorld(`rota-${randomUUID().slice(0, 8)}`);
const STORE_AT = { lat: -21.7255, lng: -50.7205 };
const DOOR_AT = { lat: -21.7301, lng: -50.7298 };
const HERE = { lat: -21.727123, lng: -50.722456 };
const HERE_SENT = "-21.72712,-50.72246";
const STORE_SENT = `${STORE_AT.lat},${STORE_AT.lng}`;
const DOOR_SENT = `${DOOR_AT.lat},${DOOR_AT.lng}`;
const SECRET = "chave-inventada-do-servidor";
const tokenOf = (orderId: string) => `token-inventado-${orderId}`;

type Sent = { url: URL; method: string; redirect?: string; body: unknown };
/** a casa, como a Geoapify responde quando acha rua e número */
const HOUSE = { lat: DOOR_AT.lat, lon: DOOR_AT.lng, result_type: "building", housenumber: "20", street: "Rua das Acácias", city: "Rinópolis", country_code: "br", rank: { confidence: 1, confidence_city_level: 1, confidence_street_level: 1, confidence_building_level: 1, match_type: "full_match" } };
const LINE = [[[-50.72246, -21.72712], [-50.725, -21.72712]], [[-50.725, -21.72712], [-50.725, -21.7301], [-50.7298, -21.7301]]];
const way = (more: Record<string, unknown> = {}) => ({ type: "FeatureCollection", features: [{ type: "Feature", properties: { distance: 1_840, distance_units: "meters", time: 200 }, geometry: { type: "MultiLineString", coordinates: LINE }, ...more }] });
const UNKNOWN = { at: expect.any(Number), turn: "unknown", street: null };
const withLegs = (legs: unknown) => way({ properties: { distance: 1_840, legs } });
const api = { calls: [] as Sent[], status: 200, wait: async () => {}, places: (): unknown => ({ results: [HOUSE] }), route: (): unknown => way() };
const isPlace = (c: Sent) => c.url.pathname.endsWith("/geocode/search");
const routes = () => api.calls.filter((c) => !isPlace(c));
const places = () => api.calls.filter(isPlace);
const sentWay = (n = -1) => routes().at(n)!.url.searchParams.get("waypoints");
vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
  const c = { url: new URL(url), method: init.method ?? "GET", redirect: init.redirect, body: init.body };
  api.calls.push(c);
  await api.wait();
  return new Response(JSON.stringify(isPlace(c) ? api.places() : api.route()), { status: isPlace(c) ? 200 : api.status });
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
const share = async (id: string, at = new Date()) => {
  await track.startShare(joao.id, id);
  await track.saveSpot(joao.id, id, { ...HERE, accuracy: 10 }, at);
};
/** o intervalo entre duas já passou */
const later = (orderId: string) => db.orderRoute.updateMany({ where: { orderId }, data: { lastAt: new Date(Date.now() - 21_000) } });
/** contas do dia, todas em créditos */
type Scope = "STORE" | "PERSON";
const counted = async (key: string) => (await db.rateLimit.findUnique({ where: { key } }))?.count ?? 0;
const today = (scope: Scope, id: string) => counted(dayKey(scope, id));
const credits = () => counted(creditsKey());
const setCount = (key: string, count: number) => db.rateLimit.upsert({ where: { key }, create: { key, count, resetAt: new Date(Date.now() + 86_400_000) }, update: { count } });
const setToday = (scope: Scope, id: string, count: number) => setCount(dayKey(scope, id), count);
const reserve = (orderId: string, side: "RIDER" | "CUSTOMER" = "RIDER") => reserveRoute({ orderId, side, storeId: shop.store.id, userId: side === "RIDER" ? joao.id : null, credits: 1 });
const none = (why: string) => ({ route: null, why });
const ROUTE = { route: { path: expect.any(String), meters: 1_840, to: DOOR_AT, exact: true } };

beforeAll(async () => {
  shop = await w.store({ latitude: STORE_AT.lat, longitude: STORE_AT.lng });
  [joao, ze, cliente] = [await w.user("João"), await w.user("Zé"), await w.user("Fulana")];
  [joaoId, zeId] = [await join(joao), await join(ze)];
});
beforeEach(async () => {
  vi.unstubAllEnvs();
  vi.stubEnv("GEOAPIFY_KEY", SECRET);
  vi.stubEnv("GEOAPIFY_ENDPOINT", "");
  Object.assign(api, { status: 200, wait: async () => {}, places: () => ({ results: [HOUSE] }), route: () => way() });
  api.calls.length = 0;
  forgetPlaces();
  as(joao);
  await db.order.deleteMany({ where: { storeId: shop.store.id } });
  await db.rateLimit.deleteMany({});
});
afterAll(() => w.clean());

describe("o que vai à Geoapify", () => {
  it("motoboy → cliente: só rua, número, cidade e UF no endereço; só dois pontos na rota; modo moto", async () => {
    const o = await order();
    const r = await ask({ orderId: o.id, leg: "door", from: HERE });
    expect(r).toEqual({ status: 200, cache: "no-store", body: ROUTE });
    const [place, path] = api.calls;
    expect(place.url.origin + place.url.pathname).toBe("https://api-eu.geoapify.com/v1/geocode/search");
    expect(Object.fromEntries(place.url.searchParams)).toEqual({
      housenumber: "20", street: "Rua das Acácias", city: "Rinópolis", state: "SP", country: "Brasil", lang: "pt", limit: "1", format: "json",
      filter: "countrycode:br|circle:-50.7205,-21.7255,60000", bias: "proximity:-50.7205,-21.7255", apiKey: SECRET,
    });
    expect(path.url.origin + path.url.pathname).toBe("https://api-eu.geoapify.com/v1/routing");
    expect(Object.fromEntries(path.url.searchParams)).toEqual({ waypoints: `${HERE_SENT}|${DOOR_SENT}`, mode: "motorcycle", format: "geojson", details: "instruction_details", lang: "pt-BR", apiKey: SECRET });
    for (const c of api.calls) expect([c.method, c.redirect, c.body]).toEqual(["GET", "error", undefined]);
    expect(decodeURIComponent(api.calls.map(String).join() + api.calls.map((c) => c.url).join())).not.toMatch(/Fulana|4321|Vila|port|1890|apto/);
  });
  it("a linha volta inteira, na ordem certa", async () => {
    const { body } = await ask({ orderId: (await order()).id, leg: "door", from: HERE });
    expect(decodePath(body.route.path)).toEqual([{ lat: -21.72712, lng: -50.72246 }, { lat: -21.72712, lng: -50.725 }, { lat: -21.7301, lng: -50.725 }, { lat: -21.7301, lng: -50.7298 }]);
  });
  it("quem entrega recebe as manobras na mesma chamada: metros, tipo e rua; o que é estranho vira um buraco", async () => {
    const step = (from_index: number, type: string, more: object = {}) => ({ from_index, to_index: from_index + 1, distance: 1, instruction: { type, text: "texto do serviço", ...more } });
    const legs = [{ steps: [step(0, "StartAt", { streets: ["Rua Aurora"] }), step(1, "Left", { streets: ["Rua das  Flores", "SP-1"] }), step(2, "Roundabout", { roundabout_exit: 2 }), step(2, "FerryEnter"), step(99, "Right"), step(3, "DestinationReachedRight")] }];
    api.route = () => withLegs(legs);
    const o = await order();
    await share(o.id);
    const before = await credits();
    const { route } = (await ask({ orderId: o.id, leg: "door", from: HERE })).body;
    expect(route.steps).toEqual([{ at: 0, turn: "start", street: "Rua Aurora" }, { at: expect.any(Number), turn: "left", street: "Rua das Flores" }, { at: expect.any(Number), turn: "roundabout", street: null, exit: 2 }, UNKNOWN, UNKNOWN, UNKNOWN, { at: expect.any(Number), turn: "arrive", street: null }]);
    expect(route.steps[1].at).toBe(Math.round(lineOf(decodePath(route.path)).at[1]));
    expect(JSON.stringify(route)).not.toContain("texto do serviço");
    expect((await credits()) - before).toBe(2);
    // manobra ilegível: a linha continua
    await later(o.id);
    api.route = () => withLegs([{ steps: "?" }]);
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(ROUTE);
    // o cliente só vê a linha
    api.route = () => withLegs(legs);
    expect((await see(o.id)).body.route.steps).toBeUndefined();
    expect(api.calls.at(-1)!.url.searchParams.has("details")).toBe(false);
  });
  it("um passo ruim não derruba os outros: campo opcional ruim fica ausente, e o passo sem o essencial vira um buraco", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const step = (from_index: unknown, instruction: unknown) => ({ from_index, instruction });
    api.route = () => withLegs([{ steps: [step(0, { type: "StartAt", streets: ["Rua Aurora"] }), step(1, { type: "Roundabout", roundabout_exit: 0, streets: "?" }), step("x", { type: "Left", streets: ["Rua Secreta"] }), step(3, { type: "Right", streets: [7, "Rua das Flores"] }), step(4, { type: "DestinationReached" })] }]);
    const o = await order();
    const { route } = (await ask({ orderId: o.id, leg: "door", from: HERE })).body;
    const { at, total } = lineOf(decodePath(route.path));
    const m = at.map(Math.round);
    expect(route.steps).toEqual([
      { at: 0, turn: "start", street: "Rua Aurora" }, { at: m[1], turn: "roundabout", street: null },
      // sem lugar certo: vale do passo anterior até o seguinte
      { at: m[1], turn: "unknown", street: null }, { at: m[2], turn: "unknown", street: null },
      { at: m[2], turn: "right", street: "Rua das Flores" }, { at: Math.round(total), turn: "arrive", street: null },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    const said = JSON.stringify(warn.mock.calls);
    expect(said).not.toMatch(/Aurora|Flores|Secreta|21\.7|50\.7/);
    expect(said).not.toContain(o.id);
    warn.mockRestore();
  });
  it("sem posição, a entrega sai da loja; até a loja, a posição é obrigatória e nenhum endereço é buscado", async () => {
    const o = await order({ status: "ACCEPTED", readyAt: null });
    expect((await ask({ orderId: o.id, leg: "door" })).body).toEqual(ROUTE);
    expect(sentWay()).toBe(`${STORE_SENT}|${DOOR_SENT}`);
    expect((await ask({ orderId: o.id, leg: "store" })).status).toBe(400);
    await later(o.id);
    expect((await ask({ orderId: o.id, leg: "store", from: HERE })).body).toEqual({ route: { ...ROUTE.route, to: STORE_AT } });
    expect([sentWay(), places().length]).toEqual([`${HERE_SENT}|${STORE_SENT}`, 1]);
  });
  it("o mesmo endereço não é buscado de novo a cada recálculo, nem pelo cliente", async () => {
    const o = await order();
    await share(o.id);
    await ask({ orderId: o.id, leg: "door", from: HERE });
    await later(o.id);
    await ask({ orderId: o.id, leg: "door", from: HERE });
    await see(o.id);
    expect([places().length, routes().length, await credits()]).toEqual([1, 3, 4]);
  });
  it("passados 30 minutos, o ponto do endereço não está mais na memória", async () => {
    const o = await order();
    await ask({ orderId: o.id, leg: "door", from: HERE });
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 30 * 60_000 + 1);
    try {
      await later(o.id);
      await db.orderRoute.updateMany({ where: { orderId: o.id }, data: { lastAt: new Date(0) } });
      await ask({ orderId: o.id, leg: "door", from: HERE });
    } finally {
      clock.mockRestore();
    }
    expect(places()).toHaveLength(2);
  });
  it("loja sem ponto no mapa vai pelo endereço dela", async () => {
    await db.store.update({ where: { id: shop.store.id }, data: { latitude: null, longitude: null } });
    try {
      api.places = () => ({ results: [{ ...HOUSE, ...(places().length === 1 ? { lat: STORE_AT.lat, lon: STORE_AT.lng, housenumber: "1" } : {}) }] });
      expect((await ask({ orderId: (await order()).id, leg: "door" })).body).toEqual(ROUTE);
      expect(places()[0].url.searchParams.get("street")).toBe("Rua A");
      expect([sentWay(), await credits()]).toEqual([`${STORE_SENT}|${DOOR_SENT}`, 3]);
    } finally {
      await db.store.update({ where: { id: shop.store.id }, data: { latitude: STORE_AT.lat, longitude: STORE_AT.lng } });
    }
  });
  it("o serviço falso só vale fora de produção, e só neste computador", async () => {
    const hosts: string[] = [];
    for (const [env, endpoint] of [["development", "http://127.0.0.1:3999/v1"], ["production", "http://127.0.0.1:3999/v1"], ["development", "https://outro.exemplo.invalid/v1"], ["development", "http://localhost.exemplo.invalid/v1"]]) {
      const o = await order();
      vi.stubEnv("NODE_ENV", env);
      vi.stubEnv("GEOAPIFY_ENDPOINT", endpoint);
      await ask({ orderId: o.id, leg: "door", from: HERE });
      hosts.push(routes().at(-1)!.url.host);
    }
    expect(hosts).toEqual(["127.0.0.1:3999", "api-eu.geoapify.com", "api-eu.geoapify.com", "api-eu.geoapify.com"]);
  });
});

describe("resposta da Geoapify", () => {
  const rank = (more: Record<string, unknown>) => ({ ...HOUSE, rank: { ...HOUSE.rank, ...more } });
  const answerTo = async (hit: unknown, address = "Rua das Acácias, 20") => {
    forgetPlaces();
    api.places = () => ({ results: hit ? [hit] : [] });
    return (await ask({ orderId: (await order({ address })).id, leg: "door", from: HERE })).body;
  };
  it("só a rua, ou outro número: traça até lá e avisa que o número não foi achado", async () => {
    const street = { ...rank({ confidence: 0.5, confidence_building_level: 0, match_type: "match_by_street" }), result_type: "street", housenumber: undefined };
    for (const [hit, address] of [[street], [{ ...HOUSE, housenumber: "200" }], [rank({ confidence_building_level: 0.3 })], [{ ...street, rank: { ...HOUSE.rank } }, "Rua das Acácias"]] as const) expect(await answerTo(hit, address)).toEqual({ route: { ...ROUTE.route, exact: false } });
    expect(await answerTo({ ...HOUSE, housenumber: "20A" }, "Rua das Acácias, 20a")).toEqual(ROUTE);
  });
  it("confiança baixa, bairro, outra cidade, outro país, longe ou nada: sem linha, e nenhuma rota é pedida", async () => {
    for (const hit of [
      rank({ confidence_street_level: 0.4 }),
      rank({ confidence_city_level: 0.3 }),
      rank({ match_type: "match_by_city_or_disrict" }),
      { ...HOUSE, result_type: "suburb" },
      { ...HOUSE, city: "Tupã" },
      { ...HOUSE, city: undefined, lat: -21.5 },
      { ...HOUSE, country_code: "py" },
      { ...HOUSE, lat: -23.55, lon: -46.63 },
      null,
    ])
      expect(await answerTo(hit)).toEqual(none("unfound"));
    expect(routes()).toHaveLength(0);
    // acento e maiúscula não fazem outra cidade
    expect(await answerTo({ ...HOUSE, city: "RINOPOLIS" })).toEqual(ROUTE);
  });
  it("endereço que não existe não gasta crédito outra vez", async () => {
    api.places = () => ({ results: [] });
    const o = await order();
    await ask({ orderId: o.id, leg: "door", from: HERE });
    await later(o.id);
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("unfound"));
    expect(api.calls).toHaveLength(1);
  });
  it("endereço que não dá para separar, ou posição em outra região, nem sai daqui", async () => {
    expect((await ask({ orderId: (await order({ address: "perto da praça, falar com alguém" })).id, leg: "door", from: HERE })).body).toEqual(none("unfound"));
    expect((await ask({ orderId: (await order()).id, leg: "door", from: { lat: -23.55, lng: -46.63 } })).body).toEqual(none("unfound"));
    expect([api.calls.length, await credits()]).toEqual([0, 0]);
  });
  it("falha não trava a tela, e nem a chave nem a posição vão para resposta ou log", async () => {
    const logs = (["log", "warn", "error", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const out: unknown[] = [];
    const answers: string[] = [];
    const ok = async () => {};
    const bad: [number, () => unknown, () => Promise<void>][] = [
      [401, () => ({ statusCode: 401, message: `Invalid apiKey ${SECRET}` }), ok],
      [429, () => ({}), ok],
      [500, () => ({}), ok],
      [200, () => way({ properties: { distance: "x" } }), ok],
      [200, () => way(), async () => { throw new Error(`falhou ${SECRET} ${HERE.lat}`); }],
      // sem caminho entre os dois pontos
      [400, () => ({ statusCode: 400, message: "No path could be found for input" }), ok],
      [200, () => way({ geometry: { type: "MultiLineString", coordinates: [] } }), ok],
    ];
    for (const [status, route, wait] of bad) {
      Object.assign(api, { status, route, wait });
      const r = await ask({ orderId: (await order()).id, leg: "door", from: HERE });
      out.push(r);
      answers.push(r.body.why);
    }
    const all = JSON.stringify([out, logs.flatMap((l) => l.mock.calls.map((c) => c.map(String)))]);
    logs.forEach((l) => l.mockRestore());
    expect(answers).toEqual(["error", "error", "error", "error", "error", "unfound", "unfound"]);
    expect(all).not.toMatch(/chave-inventada|21\.727|50\.722|Acácias/);
  });
  it("nada fica guardado no banco além da conta", async () => {
    const o = await order();
    await ask({ orderId: o.id, leg: "door", from: HERE });
    expect(await db.orderRoute.findMany({ where: { orderId: o.id } })).toEqual([{ orderId: o.id, side: "RIDER", count: 1, lastAt: expect.any(Date) }]);
    expect(await db.orderTrack.count({ where: { orderId: o.id } })).toBe(0);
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
    expect(api.calls).toHaveLength(0);
  });
  it("origem e corpo", async () => {
    const o = await order();
    const body = { orderId: o.id, leg: "door", from: HERE };
    expect((await ask(body, "http://outro.teste")).status).toBe(403);
    for (const bad of ["{", "null", { ...body, leg: "casa" }, { ...body, from: { lat: 91, lng: 0 } }, { ...body, from: { lat: "1", lng: 0 } }, { ...body, orderId: 1 }]) expect((await ask(bad)).status).toBe(400);
    expect((await ask({ ...body, x: "a".repeat(2_000) })).status).toBe(413);
    expect(api.calls).toHaveLength(0);
  });
  it("sem a chave: off, sem contar", async () => {
    const o = await order();
    vi.stubEnv("GEOAPIFY_KEY", " ");
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("off"));
    expect([api.calls.length, await db.orderRoute.count({ where: { orderId: o.id } })]).toEqual([0, 0]);
  });
});

describe("rota do cliente", () => {
  it("da última posição até o endereço, com o link ou a conta", async () => {
    const o = await order();
    await share(o.id);
    as(null);
    const r = await see(o.id);
    expect(r).toEqual({ status: 200, cache: "private, no-store", body: ROUTE });
    expect(sentWay()).toBe(`${HERE_SENT}|${DOOR_SENT}`);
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
    expect(api.calls).toHaveLength(0);
  });
  it("sem rota (teto do dia), o cliente ainda recebe o ponto da casa que a loja já achou; quem entrega, não por aqui", async () => {
    const o = await order();
    await share(o.id);
    await setToday("STORE", shop.store.id, DAY_MAX.STORE);
    as(null);
    expect((await see(o.id)).body).toEqual(none("limit"));
    await db.deliveryOffer.create({ data: { orderId: o.id, staffId: joaoId, ...DOOR_AT, geoAt: new Date() } });
    await later(o.id);
    expect((await see(o.id)).body).toEqual({ ...none("limit"), to: DOOR_AT });
    expect((await see(o.id, "errado")).status).toBe(404);
    expect(api.calls).toHaveLength(0);
    as(joao);
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    await track.stopShare(joao.id, o.id);
    expect((await see(o.id)).body).toEqual(none("off"));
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
    expect(api.calls).toHaveLength(0);
  });
  it("desligou enquanto a Geoapify respondia: o trajeto não sai", async () => {
    const o = await order();
    await share(o.id);
    api.wait = async () => void (await track.stopShare(joao.id, o.id));
    expect((await see(o.id)).body).toEqual(none("off"));
    expect(api.calls.length).toBeGreaterThan(0);
  });
});

describe("limites", () => {
  it("duas rotas do mesmo pedido: 5 segundos entre elas, para o trecho novo não demorar", async () => {
    const o = await order();
    const t = Date.now();
    const at = (ms: number) => reserveRoute({ orderId: o.id, side: "RIDER", storeId: shop.store.id, userId: joao.id, credits: 1 }, new Date(t + ms));
    expect([await at(0), await at(4_900), await at(5_000)]).toEqual([null, "wait", null]);
  });
  it("o mesmo pedido, 50 vezes juntas: uma só, somando os dois trechos", async () => {
    const o = await order();
    const got = await Promise.all(Array.from({ length: 50 }, () => reserve(o.id)));
    expect(got.filter((g) => g === null)).toHaveLength(1);
    expect(got.filter((g) => g === "wait")).toHaveLength(49);
    expect(await credits()).toBe(1);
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
    expect(routes()).toHaveLength(2);
  });
  it("sem conseguir contar, não chama ninguém", async () => {
    const o = await order();
    const spy = vi.spyOn(db, "$transaction").mockRejectedValue(new Error("fora do ar"));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await ask({ orderId: o.id, leg: "door", from: HERE });
    spy.mockRestore();
    quiet.mockRestore();
    expect([r.status, r.body, api.calls.length]).toEqual([200, none("error"), 0]);
  });
  it("a faxina tira a conta do pedido terminado", async () => {
    const [done, open] = [await order({ status: "COMPLETED" }), await order()];
    await db.orderRoute.createMany({ data: [done, open].map((o) => ({ orderId: o.id, side: "RIDER", lastAt: new Date() })) });
    await purgeRoutes(new Date());
    expect((await db.orderRoute.findMany({ where: { orderId: { in: [done.id, open.id] } } })).map((r) => r.orderId)).toEqual([open.id]);
  });
});

describe("limites do dia", () => {
  const LEFT = 3;
  it("os tetos combinados: 2.500 créditos por dia no site, 300 por loja e 150 por pessoa", () => {
    expect([SITE_CREDITS, DAY_MAX]).toEqual([2_500, { PERSON: 150, STORE: 300 }]);
  });
  it.each(["PERSON", "STORE", "SITE"] as const)("teto %s: 50 juntas passam só as que cabem, e a recusada não gasta nada", async (scope) => {
    const ids = { PERSON: joao.id, STORE: shop.store.id };
    if (scope === "SITE") await setCount(creditsKey(), SITE_CREDITS - LEFT);
    else await setToday(scope, ids[scope], DAY_MAX[scope] - LEFT);
    const orders = await Promise.all(Array.from({ length: 50 }, () => order()));
    const got = await Promise.all(orders.map((o) => reserve(o.id)));
    expect([got.filter((g) => g === null).length, got.filter((g) => g === "limit").length]).toEqual([LEFT, 50 - LEFT]);
    for (const s of ["PERSON", "STORE"] as const) expect([s, await today(s, ids[s])]).toEqual([s, s === scope ? DAY_MAX[s] : LEFT]);
    expect(await credits()).toBe(scope === "SITE" ? SITE_CREDITS : LEFT);
    expect(await db.orderRoute.count({ where: { orderId: { in: orders.map((o) => o.id) } } })).toBe(LEFT);
    expect((await ask({ orderId: (await order()).id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    expect(api.calls).toHaveLength(0);
  });
  it("rota com endereço a buscar gasta 2 créditos: sobrando 1, nada é chamado", async () => {
    await setCount(creditsKey(), SITE_CREDITS - 1);
    const o = await order();
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    expect([api.calls.length, await credits(), await db.orderRoute.count({ where: { orderId: o.id } })]).toEqual([0, SITE_CREDITS - 1, 0]);
    // até a loja, que já tem ponto, é 1
    expect((await ask({ orderId: o.id, leg: "store", from: HERE })).body).toEqual({ route: { ...ROUTE.route, to: STORE_AT } });
    expect(await credits()).toBe(SITE_CREDITS);
  });
  it.each(["PERSON", "STORE"] as const)("teto %s em créditos: sobrando 1, a rota com endereço a buscar não sai", async (scope) => {
    const id = { PERSON: joao.id, STORE: shop.store.id }[scope];
    await setToday(scope, id, DAY_MAX[scope] - 1);
    const o = await order();
    expect((await ask({ orderId: o.id, leg: "door", from: HERE })).body).toEqual(none("limit"));
    expect([api.calls.length, await today(scope, id), await credits()]).toEqual([0, DAY_MAX[scope] - 1, 0]);
    expect((await ask({ orderId: o.id, leg: "store", from: HERE })).body).toEqual({ route: { ...ROUTE.route, to: STORE_AT } });
    expect(await today(scope, id)).toBe(DAY_MAX[scope]);
  });
  it("um dia cheio cabe: 25 entregas da mesma pessoa e 40 da loja", () => {
    // até a loja 1, até o cliente 2 (a rota e o endereço), e duas refeitas no caminho; na loja, mais duas do cliente
    expect(25 * (1 + 2 + 2)).toBeLessThanOrEqual(DAY_MAX.PERSON);
    expect(40 * (1 + 2 + 2 + 2)).toBeLessThanOrEqual(DAY_MAX.STORE);
    // e uma loja sozinha não gasta a parte das outras
    expect(DAY_MAX.STORE * 8).toBeLessThanOrEqual(SITE_CREDITS);
  });
  it("nunca mais de 5 chamadas por segundo, somando todo mundo", async () => {
    const at: number[] = [];
    api.wait = async () => void at.push(Date.now());
    const orders = await Promise.all(Array.from({ length: 6 }, () => order()));
    await Promise.all(orders.map((o) => ask({ orderId: o.id, leg: "store", from: HERE })));
    expect(at.length).toBeGreaterThan(2);
    at.sort((a, b) => a - b);
    for (let i = 5; i < at.length; i++) expect(at[i] - at[i - 5]).toBeGreaterThan(1_000);
  }, 20_000);
  it("a rota do cliente conta para a loja, não para quem entrega", async () => {
    const o = await order();
    await share(o.id);
    expect((await see(o.id)).body).toEqual(ROUTE);
    expect([await today("PERSON", joao.id), await today("STORE", shop.store.id), await credits()]).toEqual([0, 2, 2]);
    await setToday("STORE", shop.store.id, DAY_MAX.STORE);
    await later(o.id);
    expect((await see(o.id)).body).toEqual(none("limit"));
  });
  it("o dia do site é o da Geoapify (UTC); o de pessoa e loja vira à meia-noite de São Paulo", async () => {
    expect(creditsKey(new Date("2027-02-01T23:59:59Z"))).not.toBe(creditsKey(new Date("2027-02-02T00:00:00Z")));
    expect(creditsKey(new Date("2027-02-02T02:59:59Z"))).toBe(creditsKey(new Date("2027-02-02T03:00:00Z")));
    const at = (d: string) => dayKey("PERSON", joao.id, new Date(d));
    expect(at("2027-02-02T02:59:59Z")).toBe(at("2027-02-01T03:00:00Z"));
    expect(at("2027-02-02T03:00:00Z")).not.toBe(at("2027-02-02T02:59:59Z"));
    expect(at("2027-02-02T03:00:00Z")).not.toContain(joao.id);
    await reserve((await order()).id);
    const row = await db.rateLimit.findUnique({ where: { key: dayKey("PERSON", joao.id) } });
    const reset = row!.resetAt.getTime() - Date.now();
    expect(reset > 86_000_000 && reset <= 86_400_000).toBe(true);
  });
});
