/** Página de teste do mapa: só na prévia e no computador, sem banco, com teto próprio, e sem guardar o que foi digitado. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// se a página ou a rota precisasse do banco, falharia aqui
process.env.DATABASE_URL = process.env.DIRECT_URL = "postgresql://ninguem:nada@127.0.0.1:1/fechado?connect_timeout=1";
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), connection: async () => {} }));

const { POST } = await import("@/app/api/teste-mapa/route");
const { default: Page, generateMetadata } = await import("@/app/teste-mapa/page");
const { forgetPlaces } = await import("@/lib/geoapify");
const { fixAt, STEP_M } = await import("@/components/map-trial/simulate");
const { lineOf } = await import("@/lib/route-text");

const SECRET = "chave-inventada-do-servidor";
const A = { lat: -21.7255, lng: -50.7205 };
const B = { lat: -21.7301, lng: -50.7298 };
const FAR = { lat: -23.55, lng: -46.63 };
const hit = (street: string, number: string | null, at: typeof A) => ({ lat: at.lat, lon: at.lng, result_type: number ? "building" : "street", housenumber: number, street, city: "Rinópolis", country_code: "br", rank: { confidence: 1, confidence_city_level: 1, confidence_street_level: 1, confidence_building_level: number ? 1 : 0, match_type: number ? "full_match" : "match_by_street" } });
const api = { calls: [] as URL[], down: false, way: true };
const isPlace = (u: URL) => u.pathname.endsWith("/geocode/search");
const fake = async (url: string) => {
  const u = new URL(url);
  api.calls.push(u);
  // o app faz no máximo 2 chamadas por segundo, e aqui o relógio só anda quando mandam
  vi.setSystemTime(Date.now() + 600);
  if (api.down) throw new Error(`falhou em ${url}`);
  if (!isPlace(u)) return api.way ? Response.json({ features: [{ properties: { distance: 1_840 }, geometry: { type: "LineString", coordinates: [[A.lng, A.lat], [B.lng, B.lat]] } }] }) : new Response("{}", { status: 400 });
  const street = u.searchParams.get("street")!;
  if (/inexistente/i.test(street)) return Response.json({ results: [] });
  return Response.json({ results: [hit(street, /vaga/i.test(street) ? null : u.searchParams.get("housenumber"), /destino/i.test(street) ? B : A)] });
};

const ask = async (body: unknown, origin = "http://x.teste") => {
  const r = await POST(new Request("http://x.teste/api/teste-mapa", { method: "POST", headers: { origin, host: "x.teste" }, body: typeof body === "string" ? body : JSON.stringify(body) }));
  return { status: r.status, cache: r.headers.get("cache-control"), text: await r.clone().text(), body: await r.json().catch(() => null) };
};
const trip = (more: object = {}) => ({ city: "rinopolis", from: "Rua da Partida, 10", to: "Rua do Destino, 20", ...more });
const nextTurn = async () => void vi.setSystemTime(Date.now() + 2_100);

let logs: string[] = [];
let day = 0;
beforeEach(() => {
  // cada teste noutro dia: os tetos contam na memória
  vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ++day * 3 * 86_400_000 });
  vi.stubGlobal("fetch", fake);
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("GEOAPIFY_KEY", SECRET);
  Object.assign(api, { calls: [], down: false, way: true });
  forgetPlaces();
  logs = [];
  for (const k of ["log", "warn", "error", "info"] as const) vi.spyOn(console, k).mockImplementation((...a) => void logs.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : String(x))).join(" ")));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("onde existe", () => {
  const page = () => Page().then(() => "abre", (e) => e.digest as string);
  const NOT_FOUND = "NEXT_HTTP_ERROR_FALLBACK;404";
  const cases: [string, string | undefined, string, boolean][] = [
    ["prévia da Vercel", "preview", "production", true],
    ["computador de quem programa", undefined, "development", true],
    ["produção na Vercel", "production", "production", false],
    ["produção fora da Vercel", undefined, "production", false],
    ["ambiente que não se conhece", "outro", "production", false],
    ["produção, mesmo em modo de desenvolvimento", "production", "development", false],
  ];
  it.each(cases)("%s", async (_, vercel, node, open) => {
    vi.stubEnv("VERCEL_ENV", vercel);
    vi.stubEnv("NODE_ENV", node as "production");
    expect(await page()).toBe(open ? "abre" : NOT_FOUND);
    const meta = await generateMetadata();
    expect(meta).toEqual(open ? { title: "Teste do mapa", robots: { index: false, follow: false } } : {});
    expect((await ask(trip())).status).toBe(open ? 200 : 404);
    if (!open) expect(api.calls).toEqual([]);
  });
  it("decide a cada pedido, e não quando o site é montado", async () => {
    expect(await page()).toBe("abre");
    vi.stubEnv("VERCEL_ENV", "production");
    expect(await page()).toBe(NOT_FOUND);
    expect((await ask(trip())).status).toBe(404);
  });
});

describe("traçar a rota, sem banco", () => {
  it("diz o que achou em cada ponta, o que procurou, e manda o caminho", async () => {
    const r = await ask(trip({ from: "Rua da Partida, 10, apto 3 senha 4321", to: "Rua Vaga do Destino, 20" }));
    expect(r).toMatchObject({ status: 200, cache: "no-store", body: { from: { how: "number", asked: "Rua da Partida, 10", at: A }, to: { how: "street", asked: "Rua Vaga do Destino, 20", at: B }, route: { path: expect.any(String), meters: 1_840, to: B, exact: false } } });
    expect(api.calls.map((u) => u.href).join()).not.toMatch(/4321|apto/);
    // com as manobras, como no app
    expect(api.calls.at(-1)!.searchParams.get("details")).toBe("instruction_details");
  });
  it("não achou uma: ainda diz a outra, e não gasta com o caminho", async () => {
    const { body } = await ask(trip({ from: "Rua Inexistente, 1" }));
    expect(body).toMatchObject({ from: { how: "none", at: null }, to: { how: "number" }, route: null, why: null });
    expect(api.calls.filter((u) => !isPlace(u))).toEqual([]);
  });
  it("texto que não começa como rua não sai daqui", async () => {
    const { body } = await ask(trip({ from: "casa do Zé" }));
    expect(body).toMatchObject({ from: { how: "unread", asked: null }, to: { how: "number" }, route: null });
    expect(api.calls).toHaveLength(1);
  });
  it("de onde a pessoa está até o ponto já achado: só o caminho", async () => {
    const { body } = await ask(trip({ from: A, to: B }));
    expect(body).toMatchObject({ from: { how: "point" }, to: { how: "point" }, route: { meters: 1_840 } });
    expect(api.calls).toHaveLength(1);
  });
  it("longe da cidade: diz, sem gastar", async () => {
    expect((await ask(trip({ from: FAR }))).body).toMatchObject({ route: null, why: "far" });
    expect(api.calls).toEqual([]);
  });
  it("sem caminho entre os dois, e serviço fora do ar", async () => {
    api.way = false;
    expect((await ask(trip())).body).toMatchObject({ from: { how: "number" }, to: { how: "number" }, route: null, why: "noway" });
    await nextTurn();
    forgetPlaces();
    api.down = true;
    expect((await ask(trip())).body).toMatchObject({ route: null, why: "error" });
  });
  it("sem chave: avisa e não chama ninguém", async () => {
    vi.stubEnv("GEOAPIFY_KEY", "");
    expect((await ask(trip())).body).toMatchObject({ route: null, why: "off" });
    expect(api.calls).toEqual([]);
  });
});

describe("cuidados", () => {
  it("só a tela do próprio site, e só o que ela manda", async () => {
    expect((await ask(trip(), "http://outro.teste")).status).toBe(403);
    for (const bad of ["{", trip({ city: "sao-paulo" }), trip({ from: "" }), trip({ to: { lat: 200, lng: 0 } }), trip({ to: undefined })]) expect((await ask(bad)).status).toBe(400);
    expect((await ask(trip({ from: "Rua ".repeat(400) }))).status).toBe(413);
    expect(api.calls).toEqual([]);
  });
  it("um pedido a cada 2 segundos", async () => {
    expect((await ask(trip())).body.route).not.toBeNull();
    const n = api.calls.length;
    expect((await ask(trip())).body).toMatchObject({ route: null, why: "wait" });
    expect(api.calls).toHaveLength(n);
    await nextTurn();
    expect((await ask(trip())).body.route).not.toBeNull();
  });
  it("até 200 créditos por dia: o endereço repetido não conta de novo", async () => {
    let spent = 0;
    for (let i = 0; i < 300; i++) {
      const { body } = await ask(trip({ from: `Rua da Partida, ${i % 5 ? 1 : i + 1}` }));
      if (body.why === "limit") break;
      spent = api.calls.length;
      await nextTurn();
    }
    expect(spent).toBeGreaterThan(190);
    expect(spent).toBeLessThanOrEqual(200);
    expect(api.calls).toHaveLength(spent);
    vi.setSystemTime(Date.now() + 86_400_000);
    expect((await ask(trip())).body.route).not.toBeNull();
  });
  it("a chave não chega à tela, e nem ela nem o que foi digitado vão para o registro", async () => {
    const texts = [(await ask(trip())).text];
    await nextTurn();
    api.down = true;
    forgetPlaces();
    texts.push((await ask(trip())).text);
    expect(texts.join()).not.toContain(SECRET);
    expect(logs.length).toBeGreaterThan(0);
    expect(logs.join("\n")).not.toMatch(new RegExp(`${SECRET}|Partida|Destino|21\\.72`));
  });
});

describe("simular a viagem", () => {
  const line = lineOf([A, B]);
  it("anda pela linha, com rumo e velocidade, e para no fim", () => {
    const a = fixAt(line, 0, 1_000);
    expect(a).toMatchObject({ ...A, at: 1_000, speed: STEP_M });
    expect(a.heading).toBeGreaterThan(180);
    const end = fixAt(line, line.total + 50, 2_000);
    expect(end).toMatchObject({ lat: B.lat, lng: B.lng, speed: 0 });
  });
});
