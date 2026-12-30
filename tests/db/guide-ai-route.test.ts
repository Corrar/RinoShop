/** A rota do Assistente de verdade (loja, itens e cota no banco), com um servidor local no lugar da Anthropic. */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ hashPassword: async () => "x", getCurrentUser: async () => me }));
const TAG = `assistente-${randomUUID().slice(0, 8)}`;
const people: { id: string; role: string }[] = [];
let ai: Server;
let asked: { tools: { name: string }[]; messages: { content: string }[] }[] = [];
let down = false;
let reply: Record<string, unknown> = {};

const STORY = "Vendo fatia de bolo a 12 reais, de ninho e de chocolate, e monto mesa de doces para casamento";
const item = { name: "Fatia de bolo", description: "", section: "Bolos", why: "O cliente vê o valor e pede na hora.", mode: "fixed", unit: "", price: "12", packs: [], choices: { title: "Sabor", max: 1, items: [{ name: "Ninho", price: "" }, { name: "Chocolate", price: "" }] }, minutes: 0, leadDays: 0 };
const base = { possible: true, message: "", heard: "Você vende fatias de bolo e monta mesas de doces.", lead: "items", advice: "Comece pela fatia, que sai na hora.", service: "", asks: [], items: [item], works: [], steps: [{ id: "works", why: "Quem casa escolhe pela foto da mesa." }] };

beforeAll(async () => {
  ai = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const q = JSON.parse(body);
      asked.push(q);
      if (down) return void res.writeHead(500, { "content-type": "application/json" }).end('{"type":"error","error":{"type":"api_error","message":"fora"}}');
      const events = [
        { type: "message_start", message: { id: "m", type: "message", role: "assistant", model: q.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
        { type: "content_block_start", index: 0, content_block: { type: "tool_use", id: "t", name: q.tools[0].name, input: {} } },
        { type: "content_block_delta", index: 0, delta: { type: "input_json_delta", partial_json: JSON.stringify(reply) } },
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
  vi.stubEnv("GUIDE_AI", "");
  vi.stubEnv("GUIDE_DAILY_LIMIT", "100000");
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  for (const [n, status] of (["ACTIVE", "PENDING", "SUSPENDED", null] as const).entries()) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Pessoa Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
    people.push(u);
    if (!status) continue;
    const store = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: category.id, name: "Loja Segredo Teste", status }, select: { id: true } });
    for (const [i, [name, section]] of (n ? [["Item de outra loja", "Outra"]] : [["Brigadeiro", "Doces"], ["Beijinho", "Doces"], ["Suco", "Bebidas"]]).entries())
      await db.product.create({ data: { storeId: store.id, name, section, price: 500, sortOrder: i }, select: { id: true } });
  }
});
beforeEach(() => {
  me = people[0];
  asked = [];
  down = false;
  reply = base;
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((ok) => ai.close(ok));
  await db.store.deleteMany({ where: { ownerId: { in: people.map((p) => p.id) } } });
  await db.user.deleteMany({ where: { id: { in: people.map((p) => p.id) } } });
});

const { POST } = await import("@/app/api/assistente/route");
const send = async (body: object = { story: STORY, turns: [] }) => {
  const text = JSON.stringify(body);
  const res = await POST(new Request("http://localhost/api/assistente", { method: "POST", body: text, headers: { "content-length": String(Buffer.byteLength(text)) } }));
  return { status: res.status, json: await res.json() };
};

it("sugere com o que existe na loja da sessão e não grava nada", async () => {
  const r = await send({ story: STORY, turns: [], storeId: "outra" });
  expect(r).toMatchObject({ status: 200, json: { source: "ai", lead: "items", items: [{ name: "Fatia de bolo", exists: false, fix: { mode: "fixed", price: 1200 } }] } });
  expect(asked).toHaveLength(1);
  const sent = JSON.stringify(asked[0]);
  for (const own of ["Brigadeiro", "Beijinho", "Suco", "Bebidas"]) expect(sent).toContain(own);
  // nome da loja, da pessoa e itens de outra loja nunca vão
  for (const secret of ["Loja Segredo", "Pessoa Teste", TAG, "Item de outra loja"]) expect(sent).not.toContain(secret);
  // cada seção vai uma vez
  expect(asked[0].messages[0].content).toContain('"secoes":["Doces","Bebidas"]');
  expect(await db.product.count({ where: { store: { ownerId: me!.id } } })).toBe(3);
});

it("sem sessão, loja suspensa ou sem loja: nada chega na IA", async () => {
  for (const [who, status] of [[null, 401], [people[2], 403], [people[3], 403], [{ id: people[3].id, role: "ADMIN" }, 403]] as const) {
    me = who;
    expect(await send()).toMatchObject({ status, json: { error: expect.any(String) } });
  }
  expect(asked).toHaveLength(0);
});

it("sem chave de IA ou com ela fora do ar: as regras respondem, sem a história no registro", async () => {
  const logs = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  expect(await send()).toMatchObject({ status: 200, json: { source: "rules" } });
  expect(asked).toHaveLength(0);
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  down = true;
  expect(await send()).toMatchObject({ status: 200, json: { source: "rules" } });
  expect(asked).toHaveLength(1);
  expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("mesa de doces");
});

it("loja em análise: 8 sugestões da IA por dia; depois, as regras", async () => {
  me = people[1];
  for (let i = 0; i < 8; i++) expect((await send()).json.source).toBe("ai");
  expect(await send()).toMatchObject({ status: 200, json: { source: "rules" } });
  expect(asked).toHaveLength(8);
});

const SILENT = { ...base, heard: "", lead: "items", advice: "", items: [], steps: [], kind: "duvida", reply: "", topics: [] as string[], support: false };
it("dúvida: a IA responde pelos assuntos do painel, e sem ela as regras também", async () => {
  reply = { ...SILENT, reply: "Vá em Cupons e crie o seu.", topics: ["cupom"] };
  const r = await send({ story: "como faço um cupom?", turns: [] });
  expect(r).toEqual({ status: 200, json: { answer: expect.stringMatching(/cupom|Cupons/i), topics: ["cupom"], support: false, source: "ai" } });
  down = true;
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  expect((await send({ story: "como faço um cupom?", turns: [] })).json).toMatchObject({ topics: ["cupom"], support: false, source: "rules" });
});

it("mudança com a sugestão da tela: o que não foi pedido volta igual, com ou sem IA", async () => {
  const keep = { name: "Torta de limão", description: "Com raspas.", section: "Tortas", fix: { mode: "fixed", price: 4590 }, minutes: null, leadDays: 2, on: true };
  const before = { lead: "items", items: [keep, { ...keep, name: "Fatia de bolo", fix: { mode: "fixed", price: 1200 } }], works: [], steps: [] };
  const body = { story: STORY, turns: [{ question: "", answer: "a fatia de bolo agora é 14" }], before };
  // a IA esqueceu a torta: ela volta como estava
  reply = { ...base, kind: "sugestao", items: [{ ...item, price: "14" }], steps: [] };
  const same = expect.objectContaining({ name: "Torta de limão", description: "Com raspas.", section: "Tortas", fix: { mode: "fixed", price: 4590 }, leadDays: 2 });
  const one = await send(body);
  expect(one.json).toMatchObject({ source: "ai" });
  expect(one.json.items).toEqual([same, expect.objectContaining({ name: "Fatia de bolo", fix: expect.objectContaining({ price: 1400 }) })]);
  expect(asked[0].messages[0].content).toContain("sugestao_na_tela");
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  const two = await send(body);
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  expect(two.json).toMatchObject({ source: "rules" });
  expect(two.json.items).toEqual([same, expect.objectContaining({ name: "Fatia de bolo", fix: { mode: "fixed", price: 1400 } })]);
});

it("item que já existe vem com o id dele, e o id não vai para a IA", async () => {
  reply = { ...base, kind: "sugestao", items: [{ ...item, name: "Brigadeiro" }] };
  const r = await send({ story: "Vendo brigadeiro a 12", turns: [] });
  const mine = await db.product.findFirstOrThrow({ where: { store: { ownerId: me!.id }, name: "Brigadeiro" }, select: { id: true } });
  expect(r.json.items).toEqual([expect.objectContaining({ name: "Brigadeiro", exists: true, existsId: mine.id })]);
  expect(JSON.stringify(asked[0])).not.toContain(mine.id);
  expect(asked[0].messages[0].content).toContain("como_ja_cobra");
});

it("ordem sobre o que já está na loja: lida na hora, sem gastar a IA e sem gravar nada aqui", async () => {
  const r = await send({ story: "muda o brigadeiro para 7", turns: [] });
  const mine = await db.product.findFirstOrThrow({ where: { store: { ownerId: me!.id }, name: "Brigadeiro" }, select: { id: true, price: true } });
  expect(r).toEqual({ status: 200, json: { orders: { deeds: [{ kind: "price", id: mine.id, from: 500, to: 700 }], asks: [], already: [], missed: false }, source: "rules" } });
  expect(asked).toHaveLength(0);
  expect(mine.price).toBe(500);
  // o item é da loja da sessão, nunca de outra
  expect((await send({ story: "muda o item de outra loja para 7", turns: [] })).json.orders).toBeUndefined();
});

it("ordem que só a IA entendeu: a mesma conferência, no texto e na loja", async () => {
  const none = { item: "", name: "", value: -1, minutes: -1, months: [], day: "", endDay: "", weekday: -1, start: "", end: "" };
  const orders = [{ ...none, do: "price", item: "Brigadeiro", value: 7 }];
  reply = { ...SILENT, kind: "sugestao", orders };
  const good = await send({ story: "sabe o brigadeiro? então, deixa ele por sete reais daqui em diante, faz favor de mexer", turns: [] });
  expect(good.json.orders ?? good.json.items).toBeDefined();
  reply = { ...SILENT, kind: "sugestao", orders: [{ ...orders[0], value: 9 }] };
  expect((await send({ story: "sabe o brigadeiro? então, deixa ele por sete reais daqui em diante, faz favor de mexer", turns: [] })).json.orders?.deeds ?? []).not.toContainEqual(expect.objectContaining({ to: 900 }));
});

it("loja de saúde: frase sobre uma pessoa não chega na IA; as outras vão sem telefone nem e-mail", async () => {
  const { id: categoryId } = await db.category.findFirstOrThrow({ where: { slug: "saude" }, select: { id: true } });
  const u = await db.user.create({ data: { email: `${TAG}-saude@teste.vitraa`, name: "Pessoa Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
  people.push(u);
  await db.store.create({ data: { slug: `${TAG}-saude`, ownerId: u.id, categoryId, name: "Consultório Exemplo", status: "ACTIVE", trade: "nutri", offersServices: true, serviceKind: "health" } });
  me = u;
  const logs = [vi.spyOn(console, "error").mockImplementation(() => {}), vi.spyOn(console, "warn").mockImplementation(() => {})];
  for (const story of ["minha paciente Joana Exemplo está com diabetes, o que eu faço?", "a Joana pesa 82 kg e quer emagrecer, onde anoto?"]) {
    expect(await send({ story, turns: [] }), story).toMatchObject({ status: 200, json: { source: "rules" } });
    expect(await send({ story: STORY, turns: [{ question: "", answer: story }] }), story).toMatchObject({ status: 200, json: { source: "rules" } });
  }
  expect(asked).toHaveLength(0);
  await send({ story: "Faço consulta de nutrição e plano alimentar, meu telefone é (18) 99999-0000 e o e-mail contato@exemplo.com", turns: [] });
  expect(asked).toHaveLength(1);
  const sent = JSON.stringify(asked[0].messages);
  expect(sent).toContain("plano alimentar");
  for (const secret of ["99999", "contato@exemplo.com"]) expect(sent).not.toContain(secret);
  expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("Joana");
});
