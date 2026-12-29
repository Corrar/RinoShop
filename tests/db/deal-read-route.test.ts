/** A rota que lê a promoção de verdade (loja, cardápio e cota no banco), com um servidor local no lugar da Anthropic. */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

let me: { id: string; role: string } | null = null;
vi.mock("@/lib/auth", () => ({ hashPassword: async () => "x", getCurrentUser: async () => me }));
const TAG = `lerpromo-${randomUUID().slice(0, 8)}`;
const people: { id: string; role: string }[] = [];
let ai: Server;
let asked: { model: string; tools: { name: string }[]; messages: { content: { type: string; text?: string }[] }[] }[] = [];
let down = false;
let reply: Record<string, unknown> = {};

const base = {
  promo: true, title: "Segunda da pizza", note: "", days: [1], date: "", from: "", to: "", scope: "SECTIONS", sections: [1], items: [], missing: [],
  type: "FIXED", value: "5,00", minQty: 2, payQty: 0, each: false, get: "NONE", getNames: [], getSections: [], getItems: [], getQty: 0, getKind: "NONE",
  tierBy: "NONE", tiers: [], maxOff: "", payWith: [], receive: "ANY", minTotal: "", cant: [], unsure: [],
};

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
  vi.stubEnv("DEAL_READ_AI", "");
  vi.stubEnv("DEAL_READ_DAILY_LIMIT", "100000");
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  for (const [n, status] of (["ACTIVE", "ACTIVE", "PENDING", "SUSPENDED", null] as const).entries()) {
    const u = await db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true, role: true } });
    people.push(u);
    if (!status) continue;
    const store = await db.store.create({ data: { slug: `${TAG}-${n}`, ownerId: u.id, categoryId: category.id, name: "Loja Teste", status, state: "MS" } });
    if (n > 1) continue;
    const rows = n ? [["Suco de uva", "Sucos", "FIXED"]] : [["Pizza calabresa", "Pizzas", "FIXED"], ["Pizza portuguesa", "Pizzas", "FIXED"], ["Bolo de festa", "Encomendas", "QUOTE"], ["Esfiha de carne", "Esfihas", "FIXED"]];
    for (const [i, [name, section, priceType]] of rows.entries())
      await db.product.create({ data: { storeId: store.id, name, section, priceType, price: 4000, sortOrder: i } });
  }
});
beforeEach(() => {
  me = people[0];
  asked = [];
  down = false;
  reply = base;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((ok) => ai.close(ok));
  await db.store.deleteMany({ where: { ownerId: { in: people.map((p) => p.id) } } });
  await db.user.deleteMany({ where: { id: { in: people.map((p) => p.id) } } });
});

const { POST } = await import("@/app/api/promocao-ler/route");
const send = async (body: object) => {
  const text = JSON.stringify(body);
  const res = await POST(new Request("http://localhost/api/promocao-ler", { method: "POST", body: text, headers: { "content-length": String(Buffer.byteLength(text)) } }));
  return { status: res.status, json: await res.json() };
};
const art = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64")}`;

it("lê a arte com o cardápio da loja da sessão e não grava nada", async () => {
  const r = await send({ image: art, storeId: "outra", items: ["x"] });
  expect(r).toMatchObject({ status: 200, json: { fill: { when: "WEEK", days: [1], scope: "SECTIONS", sections: ["Pizzas"], type: "FIXED", value: "5,00", minQty: 2 }, asks: [] } });
  expect(asked).toHaveLength(1);
  const [image, text] = asked[0].messages[0].content;
  expect(image.type).toBe("image");
  // sob orçamento não entra em promoção; o cardápio de outra loja nunca vai
  expect(text.text).toContain("1. Pizza calabresa (seção 1)");
  expect(text.text).toContain("2. Esfihas");
  expect(text.text).not.toMatch(/Bolo de festa|Suco de uva/);
  // o dia de hoje é o da loja
  expect(text.text).toContain(slotDay(new Date(), 0, "America/Campo_Grande"));
  expect(await db.storeDeal.count({ where: { store: { ownerId: me!.id } } })).toBe(0);
});

it("item escolhido volta com o id do banco", async () => {
  reply = { ...base, scope: "ITEMS", sections: [], items: [3] };
  const p = await db.product.findFirstOrThrow({ where: { name: "Esfiha de carne", store: { ownerId: me!.id } }, select: { id: true } });
  expect((await send({ text: "toda segunda R$ 5 off levando 2 esfihas de carne" })).json.fill).toMatchObject({ scope: "ITEMS", productIds: [p.id] });
});

it("compre e leve: o que se leva sai de mais de uma seção, com os ids do banco", async () => {
  const store = await db.store.findFirstOrThrow({ where: { ownerId: me!.id }, select: { id: true } });
  const made = await Promise.all([["Suco de uva 500 ml", "Sucos"], ["Suco verde 500ml", "Naturais"], ["Suco de uva 1 L", "Sucos"]].map(([name, section], i) => db.product.create({ data: { storeId: store.id, name, section, priceType: "FIXED", price: 1000, sortOrder: 50 + i }, select: { id: true } })));
  try {
    // o modelo só marcou um deles: o nome escrito na arte acha o resto
    reply = { ...base, title: "Terça da pizza", days: [2], type: "BUY", value: "2,99", minQty: 1, each: true, get: "OTHER", getNames: ["suco de 500 ml"], getItems: [4], getQty: 1, getKind: "PRICE" };
    const r = await send({ image: art });
    expect(r.json).toMatchObject({ asks: [], fill: { type: "BUY", sections: ["Pizzas"], getScope: "ITEMS", getKind: "PRICE", value: "2,99" } });
    expect(r.json.fill.getProductIds.toSorted()).toEqual([made[0].id, made[1].id].toSorted());
  } finally {
    await db.product.deleteMany({ where: { id: { in: made.map((p) => p.id) } } });
  }
});

it("sem sessão, loja suspensa ou sem loja: nada chega na IA", async () => {
  for (const [who, status] of [[null, 401], [people[3], 403], [people[4], 403], [{ id: people[4].id, role: "ADMIN" }, 403]] as const) {
    me = who;
    const r = await send({ text: "toda segunda" });
    expect(r).toMatchObject({ status, json: { error: expect.any(String) } });
  }
  expect(asked).toHaveLength(0);
});

it("sem chave de IA responde 503 e o formulário segue à mão", async () => {
  vi.stubEnv("ANTHROPIC_API_KEY", "");
  expect(await send({ text: "toda segunda" })).toMatchObject({ status: 503, json: { error: expect.stringContaining("à mão") } });
  vi.stubEnv("ANTHROPIC_API_KEY", "teste");
  expect(asked).toHaveLength(0);
});

it("loja em análise: 5 leituras por dia; IA fora do ar não gasta, até duas vezes", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  me = people[2];
  down = true;
  for (let i = 0; i < 2; i++) expect((await send({ text: "toda segunda" })).status).toBe(502);
  down = false;
  // em análise e sem itens ainda: lê, e pergunta o que participa
  const r = await send({ text: "toda segunda" });
  expect(r.json).toMatchObject({ fill: { days: [1] }, asks: [{ field: "scope" }] });
  for (let i = 0; i < 4; i++) expect((await send({ text: "toda segunda" })).status).toBe(200);
  expect((await send({ text: "toda segunda" })).status).toBe(429);
});

it("loja aprovada: 10 por hora, também com pedidos ao mesmo tempo", async () => {
  me = people[1];
  const all = await Promise.all(Array.from({ length: 12 }, () => send({ text: "toda segunda" })));
  const ok = all.filter((r) => r.status === 200).length;
  expect(all.every((r) => r.status === 200 || r.status === 429)).toBe(true);
  // quem não coube devolve a vez: nunca passa de 10
  expect(ok).toBeLessThanOrEqual(10);
  expect(asked).toHaveLength(ok);
  for (let i = ok; i < 10; i++) expect((await send({ text: "toda segunda" })).status).toBe(200);
  expect((await send({ text: "toda segunda" })).status).toBe(429);
});
