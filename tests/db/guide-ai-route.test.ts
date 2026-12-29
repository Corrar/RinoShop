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
