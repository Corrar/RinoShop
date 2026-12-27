import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import Anthropic from "@anthropic-ai/sdk";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { askProducts, photoTool, readProducts } from "@/lib/product-photo/agent";
import { askFixes, checkTool } from "@/lib/product-photo/check";
import type { PhotoList } from "@/lib/product-photo/rows";

/** O pedido como sai pela rede: SDK de verdade contra um servidor local que responde no formato da API. */

type Sent = { url: string; headers: Record<string, unknown>; body: Record<string, unknown> & { tools: Record<string, unknown>[] } };
type Reply = { status: number; error: string } | { stop: string; json?: string[]; closed?: boolean } | "hang";

let server: Server;
let client: Anthropic;
let sent: Sent[] = [];
let replies: Reply[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    let text = "";
    req.on("data", (d) => (text += d));
    req.on("end", () => {
      const body = JSON.parse(text) as Sent["body"];
      sent.push({ url: req.url ?? "", headers: req.headers, body });
      const r = replies.shift() ?? { stop: "end_turn" };
      if (r !== "hang" && "status" in r) {
        res.writeHead(r.status, { "content-type": "application/json" });
        return res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: r.error } }));
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      const ev = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      ev("message_start", { message: { id: "msg_1", type: "message", role: "assistant", model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
      if (r === "hang") return;
      if (r.json) {
        ev("content_block_start", { index: 0, content_block: { type: "tool_use", id: "toolu_1", name: body.tools[0].name, input: {} } });
        for (const partial_json of r.json) ev("content_block_delta", { index: 0, delta: { type: "input_json_delta", partial_json } });
        if (r.closed !== false) ev("content_block_stop", { index: 0 });
      }
      ev("message_delta", { delta: { stop_reason: r.stop, stop_sequence: null }, usage: { output_tokens: 9 } });
      ev("message_stop", {});
      res.end();
    });
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  client = new Anthropic({ apiKey: "teste", baseURL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, maxRetries: 0 });
});
afterAll(() => {
  server.closeAllConnections();
  server.close();
});
afterEach(() => {
  vi.restoreAllMocks();
  [sent, replies] = [[], []];
});

const photo = { data: "/9j/AAAA", mediaType: "image/jpeg" as const };
const pdf = { data: "JVBERi0x", mediaType: "application/pdf" as const, pages: 2 };
const item = { name: "X-Salada", price: "18,00", priceType: "FIXED", description: "", section: "Lanches", groups: [], unsure: false };
const draft: PhotoList = { items: [{ key: "r0", name: "X-Salada", price: "18,00", priceType: "FIXED", description: "", section: "Lanches", unsure: false }], groups: [] };
const fixes = { change: [], newGroups: [], toChoice: [], link: [], addChoices: [], toProduct: [], addProducts: [], remove: [], sectionOrder: [], move: [], doubts: [] };
const TOO_COMPLEX = { status: 400, error: "Schema is too complex for compilation." };
const quiet = () => [vi.spyOn(console, "warn").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];

describe("pedido que sai pela rede", () => {
  it("leitura e conferência: só campos que o modelo aceita", async () => {
    replies = [{ stop: "tool_use", json: [JSON.stringify({ groups: [], products: [item] })] }, { stop: "tool_use", json: [JSON.stringify(fixes)] }];
    expect(await askProducts({ source: pdf, from: 1, to: 2 }, client)).toEqual({ raw: [item], groups: [], cut: false });
    expect(await askFixes([photo, pdf], draft, client)).toEqual(fixes);
    for (const { url, headers, body } of sent) {
      expect(url).toBe("/v1/messages");
      expect(headers["anthropic-beta"]).toBe("server-side-fallback-2026-07-01");
      // sem thinking, temperature nem ferramenta forçada: este modelo recusa
      expect(Object.keys(body).sort()).toEqual(["fallbacks", "max_tokens", "messages", "model", "output_config", "stream", "system", "tool_choice", "tools"]);
      expect(body).toMatchObject({ model: "claude-opus-5-5", fallbacks: "default", stream: true, tool_choice: { type: "auto", disable_parallel_tool_use: true } });
      expect(body.tools).toHaveLength(1);
      const blocks = (body.messages as { content: { type: string; text?: string }[] }[]).flatMap((m) => m.content);
      for (const b of blocks) if (b.type === "text") expect(b.text?.trim()).toBeTruthy();
    }
    expect(JSON.stringify(sent[0].body.messages)).toContain('{"type":"document","source":{"type":"base64","media_type":"application/pdf","data":"JVBERi0x"}}');
  });

  it("formato dentro dos limites do modo estrito", () => {
    type S = Record<string, unknown> & { properties?: Record<string, S>; items?: S; required?: string[] };
    // o resto (minItems acima de 1, maximum, oneOf…) a API recusa
    const allowed = ["type", "properties", "required", "additionalProperties", "items", "enum", "description"];
    let optional = 0;
    const walk = (s: S) => {
      for (const k of Object.keys(s)) expect(allowed).toContain(k);
      // lista de tipos conta como união
      expect(typeof s.type).toBe("string");
      if (s.type === "object") {
        const keys = Object.keys(s.properties!);
        const own = keys.filter((k) => !s.required!.includes(k));
        optional += own.length;
        // este modelo escreve na ordem do formato: o opcional vem depois dos obrigatórios
        expect(keys.slice(keys.length - own.length)).toEqual(own);
        for (const k of s.required!) expect(keys).toContain(k);
      }
      Object.values(s.properties ?? {}).forEach(walk);
      if (s.items) walk(s.items);
    };
    for (const tool of [photoTool, checkTool]) {
      optional = 0;
      walk(tool.input_schema as S);
      expect(optional).toBeLessThanOrEqual(24);
    }
  });
});

describe("a API recusa o formato", () => {
  it("tenta de novo sem o modo estrito, uma vez", async () => {
    const [warn] = quiet();
    replies = [TOO_COMPLEX, { stop: "tool_use", json: [JSON.stringify({ groups: [], products: [item] })] }];
    expect((await askProducts({ source: photo }, client))?.raw).toEqual([item]);
    expect(sent.map((s) => s.body.tools[0].strict)).toEqual([true, undefined]);
    expect(sent[1].body.tools[0].input_schema).toEqual(sent[0].body.tools[0].input_schema);
    expect(String(warn.mock.calls[0])).toContain("too complex");

    replies = [TOO_COMPLEX, { stop: "tool_use", json: [JSON.stringify(fixes)] }];
    expect(await askFixes([photo], draft, client)).toEqual(fixes);
    expect(sent).toHaveLength(4);
  });

  it("recusado de novo, ou outro erro: sem leitura e sem insistir", async () => {
    quiet();
    replies = [TOO_COMPLEX, TOO_COMPLEX];
    expect(await readProducts([photo], client)).toBeNull();
    expect(sent).toHaveLength(2);
    replies = [{ status: 529, error: "Overloaded" }];
    expect(await readProducts([photo], client)).toBeNull();
    expect(sent).toHaveLength(3);
  });
});

describe("resposta que não terminou", () => {
  it("cortada no meio: fica o que veio inteiro, com aviso", async () => {
    const whole = JSON.stringify({ groups: [], products: [item, { ...item, name: "X-Tudo" }] });
    for (const closed of [true, false]) {
      replies = [{ stop: "max_tokens", json: [whole.slice(0, 60), whole.slice(60, -90)], closed }];
      const r = await readProducts([photo], client);
      expect(r?.items.map((i) => i.name)).toEqual(["X-Salada"]);
      expect(r?.cut).toBe(true);
    }
  });

  it("cortada antes de escrever algum item não é foto sem produtos", async () => {
    quiet();
    for (const stop of ["max_tokens", "model_context_window_exceeded", "refusal"]) {
      replies = [{ stop }];
      expect(await readProducts([photo], client)).toBeNull();
    }
    // só quem terminou de responder pode dizer que não há produtos
    replies = [{ stop: "end_turn" }];
    expect(await readProducts([photo], client)).toMatchObject({ items: [], unread: 0 });
  });

  it("parada no meio: o prazo fecha a leitura e o registro diz que foi o tempo", async () => {
    const [, error] = quiet();
    const real = AbortSignal.timeout.bind(AbortSignal);
    vi.spyOn(AbortSignal, "timeout").mockImplementation(() => real(80));
    replies = ["hang", "hang"];
    expect(await readProducts([photo], client)).toBeNull();
    expect(await askFixes([photo], draft, client)).toBeNull();
    expect(error.mock.calls.map(String)).toEqual([expect.stringContaining("75 s"), expect.stringContaining("100 s")]);
  });
});
