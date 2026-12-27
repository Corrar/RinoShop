/** As duas rotas do agente do cardápio de verdade (cota e bilhete no banco), com um servidor local no lugar da Anthropic. */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ hashPassword: async () => "x", getCurrentUser: async () => me }));
const TAG = `fotoconf-${randomUUID().slice(0, 8)}`;
const people: { id: string; role: string }[] = [];
let ai: Server;
let asked: { model: string; tools: { name: string }[]; messages: { content: { type: string; text?: string }[] }[] }[] = [];
let down = false;

const read = { groups: [], products: [["X-Tudo", "20,00", "Lanches"], ["X-Egg", "18,00", "Lanches"], ["X-Salada", "17,00", "Lanches"], ["Bacon", "4,00", "Adicionais"], ["Ovo", "2,50", "Adicionais"]].map(([name, price, section]) => ({ name, price, priceType: "FIXED", description: "", section, groups: [], unsure: false })) };
const none = { change: [], newGroups: [], toChoice: [], link: [], addChoices: [], toProduct: [], addProducts: [], remove: [], sectionOrder: [], move: [], doubts: [] };
const fixes = { ...none, newGroups: [{ id: "n1", name: "Adicionais", min: 0, max: 0, choices: [], unsure: false }], toChoice: [{ group: "n1", items: ["s2"] }], link: [{ group: "n1", items: ["s1"], on: true }] };

beforeAll(async () => {
  ai = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const q = JSON.parse(body);
      asked.push(q);
      if (down) return void res.writeHead(500, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"api_error","message":"fora"}}');
      const name = q.tools[0].name;
      const events = [
        { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t", name, input: {} } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(name === "corrigir" ? fixes : read) } },
        { type: "content_block_stop", index: 0 },
        { type: "message_delta", delta: { stop_reason: "tool_use", stop_sequence: null }, usage: { output_tokens: 9 } },
        { type: "message_stop" },
      ];
      res.writeHead(200, { "content-type": "text/event-stream" }).end(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(""));
    });
  });
  await new Promise<void>((ok) => ai.listen(0, "127.0.0.1", ok));
  vi.stubEnv("ANTHROPIC_BASE_URL", `http://127.0.0.1:${(ai.address() as AddressInfo).port}`);
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  vi.stubEnv("PRODUCT_PHOTO_AI", "");
  vi.stubEnv("PRODUCT_PHOTO_DAILY_LIMIT", "100000");
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  for (const n of [0, 1, 2, 3, 4]) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
    people.push(u);
    await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: category.id, name: "Loja Teste", status: n === 4 ? "PENDING" : "ACTIVE" } });
  }
});
beforeEach(() => {
  me = people[0];
  asked = [];
  down = false;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((ok) => ai.close(ok));
  await db.store.deleteMany({ where: { ownerId: { in: people.map((p) => p.id) } } });
  await db.user.deleteMany({ where: { id: { in: people.map((p) => p.id) } } });
});

const { POST: readRoute } = await import("@/app/api/product-photo/route");
const { POST: checkRoute } = await import("@/app/api/product-photo/conferir/route");
/** foto diferente a cada chamada */
const photo = () => `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(randomUUID())]).toString("base64")}`;
const send = async (route: (r: Request) => Promise<Response>, body: object) => {
  const text = JSON.stringify(body);
  const res = await route(new Request("http://localhost/x", { method: "POST", body: text, headers: { "content-length": String(Buffer.byteLength(text)) } }));
  return { status: res.status, json: await res.json() };
};

it("lê, confere e devolve os adicionais em grupo; o bilhete vale uma vez e só para quem leu", async () => {
  const images = [photo()];
  const a = await send(readRoute, { images });
  expect(a).toMatchObject({ status: 200, json: { units: 1, ticket: expect.any(String) } });
  const body = { images, tickets: [a.json.ticket], draft: { items: a.json.items, groups: a.json.groups } };
  me = people[1];
  expect((await send(checkRoute, body)).status).toBe(403);
  me = people[0];
  const both = await Promise.all([send(checkRoute, body), send(checkRoute, body)]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 429]);
  const b = both.find((r) => r.status === 200)!;
  expect(b.json).toMatchObject({ guarded: false, questions: [], items: [{ name: "X-Tudo" }, { name: "X-Egg" }, { name: "X-Salada" }], groups: [{ name: "Adicionais", choices: [{ name: "Bacon", price: "4,00" }, { name: "Ovo", price: "2,50" }] }] });
  expect(b.json.items.every((r: { groups: string[] }) => r.groups[0] === b.json.groups[0].key)).toBe(true);
  expect(asked.map((q) => [q.model, q.tools[0].name])).toEqual([["claude-opus-5-5", "cadastrar"], ["claude-opus-5-5", "corrigir"]]);
});

it("a conferência não gasta a cota de leituras; sem IA responde 502 sem mexer em nada", async () => {
  me = people[1];
  // 10 por hora: cinco pedidos de 2 fotos, cada um conferido
  for (let i = 0; i < 5; i++) {
    const images = [photo(), photo()];
    const a = await send(readRoute, { images });
    expect(a.status).toBe(200);
    down = i === 4;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await send(checkRoute, { images, tickets: [a.json.ticket], draft: { items: a.json.items, groups: a.json.groups } })).status).toBe(down ? 502 : 200);
    down = false;
  }
  expect((await send(readRoute, { images: [photo()] })).status).toBe(429);
});

it("pedidos com arquivo que não abre também contam: depois do limite, as duas rotas param antes de abrir", async () => {
  me = people[0];
  const bad = { images: [`data:application/pdf;base64,${Buffer.from("%PDF-1.4\nnada").toString("base64")}`] };
  const seen: number[] = [];
  for (let i = 0; i <= 60 && seen.at(-1) !== 429; i++) seen.push((await send(readRoute, bad)).status);
  expect(seen[0]).toBe(400);
  expect(seen.at(-1)).toBe(429);
  expect((await send(checkRoute, bad)).status).toBe(429);
  expect(asked).toHaveLength(0);
});

const photos = (n: number) => ({ images: Array.from({ length: n }, photo) });

it("três envios ao mesmo tempo: entra o que cabe em 10 por hora, e o recusado não gasta o que sobrou", async () => {
  me = people[2];
  const three = await Promise.all([1, 2, 3].map(() => send(readRoute, photos(4))));
  expect(three.map((r) => r.status).sort()).toEqual([200, 200, 429]);
  expect((await send(readRoute, photos(3))).status).toBe(429);
  expect((await send(readRoute, photos(2))).status).toBe(200);
  expect((await send(readRoute, photos(1))).status).toBe(429);
});

it("IA fora do ar não tira a cota da loja, até duas vezes por dia", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const [who, size] of [[people[3], 5], [people[4], 5]] as const) {
    me = who;
    down = true;
    for (let i = 0; i < 2; i++) expect((await send(readRoute, photos(size))).status).toBe(502);
    down = false;
    expect((await send(readRoute, photos(size))).status).toBe(200);
  }
  // em análise: 5 por dia, já usadas
  expect((await send(readRoute, photos(1))).status).toBe(429);
  me = people[3];
  down = true;
  expect((await send(readRoute, photos(5))).status).toBe(502);
  down = false;
  expect((await send(readRoute, photos(1))).status).toBe(429);
});
