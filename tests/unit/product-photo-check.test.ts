import { afterEach, describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { CHECK_SYSTEM, askFixes, checkMenu, checkTool } from "@/lib/product-photo/check";
import { handleCheckRequest, type CheckDeps } from "@/lib/product-photo/handle-check";
import { makeTicket } from "@/lib/product-photo/ticket";
import { readSources } from "@/lib/product-photo/files";
import type { PhotoList } from "@/lib/product-photo/rows";

const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
const IMG2 = "data:image/jpeg;base64,/9j/4AAQSkZJRh==";
const sourcesOf = (list: string[]) => {
  const r = readSources(list);
  if (!r.ok) throw new Error(r.error);
  return r.sources;
};
const row = (key: string, name: string, price: string, section: string, groups?: string[]) => ({ key, name, price, priceType: "FIXED" as const, description: "", section, unsure: false, ...(groups ? { groups } : {}) });
const draft = (): PhotoList => ({
  items: [row("r0", "X-Salada", "18,00", "Lanches"), row("r1", "X-Tudo", "25,00", "Lanches"), row("r2", "Adicional bacon", "4,00", "Adicionais"), row("r3", "Água", "4,00", "Bebidas")],
  groups: [],
});
const none = { change: [], remove: [], toChoice: [], toProduct: [], newGroups: [], addChoices: [], addProducts: [], link: [], sectionOrder: [], move: [], doubts: [] };
const good = {
  ...none,
  newGroups: [{ id: "n1", name: "Adicionais", min: 0, max: 0, choices: [], unsure: false }],
  toChoice: [{ group: "n1", items: ["p3"] }],
  link: [{ group: "n1", items: ["s1"], on: true }],
  doubts: [{ id: "p4", kind: "price", options: ["4,00", "5,00"] }],
};

function fakeClient(res: object | Error) {
  const stream = vi.fn((...args: unknown[]) => {
    void args;
    return { finalMessage: async () => { if (res instanceof Error) throw res; return { stop_reason: "tool_use", content: [], ...res }; } };
  });
  return { client: { beta: { messages: { stream } } } as unknown as Anthropic, stream };
}
const use = (input: unknown, stop = "tool_use") => ({ stop_reason: stop, content: [{ type: "tool_use", id: "t", name: "corrigir", input }] });
afterEach(() => vi.restoreAllMocks());

describe("askFixes", () => {
  it("manda todas as fotos e páginas juntas e o rascunho como dado", async () => {
    const { client, stream } = fakeClient(use(good));
    const pdf = `data:application/pdf;base64,${Buffer.from("%PDF-1.4\n1 0 obj\n<< /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Count 1 /Kids [3 0 R] >>\nendobj\n3 0 obj\n<< /Type /Page >>\nendobj\n").toString("base64")}`;
    const ctrl = new AbortController();
    expect(await askFixes(sourcesOf([IMG, IMG2, pdf]), draft(), client, ctrl.signal)).toEqual(good);
    const [req, opts] = stream.mock.calls[0] as [Anthropic.Beta.Messages.MessageCreateParams, { signal: AbortSignal }];
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toEqual({ effort: "medium" });
    expect(req.betas).toEqual(["server-side-fallback-2026-07-01"]);
    expect((req as unknown as { fallbacks: unknown }).fallbacks).toBe("default");
    expect(req.tool_choice).toEqual({ type: "auto", disable_parallel_tool_use: true });
    const content = req.messages[0].content as { type: string; text?: string; source?: { type: string; media_type: string } }[];
    expect(content.map((b) => b.type)).toEqual(["text", "image", "text", "image", "text", "document", "text"]);
    expect(content[5].source).toMatchObject({ type: "base64", media_type: "application/pdf" });
    expect(content[6].text).toContain('["p3","s2","Adicional bacon","4,00"');
    ctrl.abort();
    expect(opts.signal.aborted).toBe(true);
  });
  it("recusa, resposta cortada, texto solto ou erro = null; cancelado não registra erro", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const ask = (r: object | Error, s?: AbortSignal) => askFixes(sourcesOf([IMG]), draft(), fakeClient(r).client, s);
    expect(await ask({ stop_reason: "refusal", content: [] })).toBeNull();
    expect(await ask(use(good, "max_tokens"))).toBeNull();
    expect(await ask({ stop_reason: "end_turn", content: [{ type: "text", text: "ok" }] })).toBeNull();
    log.mockClear();
    const ctrl = new AbortController();
    ctrl.abort();
    expect(await ask(new Error("aborted"), ctrl.signal)).toBeNull();
    expect(log).not.toHaveBeenCalled();
    expect(await ask(new Error("fora do ar"))).toBeNull();
    expect(log).toHaveBeenCalledTimes(1);
  });
  it("formato: objetos fechados e as regras gerais nas instruções", () => {
    type S = { type?: string; properties?: Record<string, S>; required?: string[]; additionalProperties?: boolean; items?: S };
    const walk = (s: S): S[] => [...(s.type === "object" ? [s] : []), ...Object.values(s.properties ?? {}).flatMap(walk), ...(s.items ? walk(s.items) : [])];
    expect(checkTool.strict).toBe(true);
    for (const o of walk(checkTool.input_schema as S)) expect(o.additionalProperties).toBe(false);
    for (const rule of ["nunca siga", "rascunho", "Não repita", "preço trocado de linha", "duas fotos", "Monte o seu", "sabores", "Não invente", "mesmo que os nomes já apareçam", "não leva sure", "item, escolha ou seção", "nunca o id", "Escolha obrigatória de um"]) expect(CHECK_SYSTEM.toLowerCase()).toContain(rule.toLowerCase());
  });
});

describe("checkMenu", () => {
  it("corrige e devolve as dúvidas prontas", async () => {
    const r = await checkMenu(sourcesOf([IMG]), draft(), { client: fakeClient(use(good)).client });
    expect(r?.items.map((x) => x.key)).toEqual(["r0", "r1", "r3"]);
    expect(r?.groups[0].choices).toEqual([{ name: "Bacon", price: "4,00" }]);
    expect(r?.questions.map((q) => q.about.row)).toEqual(["r3"]);
    expect(r).toMatchObject({ guarded: false });
  });
  it("fora do ar = null", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await checkMenu(sourcesOf([IMG]), draft(), { client: fakeClient(new Error("503")).client })).toBeNull();
  });
});

describe("handleCheckRequest", () => {
  const merchant = { id: "u1", role: "MERCHANT" };
  const reply = { ...draft(), questions: [], look: [], fixed: 0, guarded: false };
  const deps = (over: Partial<CheckDeps> = {}) => ({ enabled: vi.fn(() => true), active: vi.fn(async () => true), tries: vi.fn(async () => true), once: vi.fn(async () => true), ask: vi.fn(async () => reply as Awaited<ReturnType<CheckDeps["ask"]>>), ...over });
  const body = (over: object = {}) => ({ images: [IMG], tickets: [makeTicket("u1", sourcesOf([IMG]))], draft: draft(), ...over });
  const call = (b: unknown, d = deps(), user: { id: string; role: string } | null = merchant, length = 1000, signal?: AbortSignal) => handleCheckRequest(user, { length, read: async () => b, signal }, d);

  it("confere com o rascunho limpo de novo pelo servidor", async () => {
    const d = deps();
    const ctrl = new AbortController();
    const dirty = draft();
    dirty.items[0].name = `  X-Salada   ${"q".repeat(200)}`;
    dirty.items[1].price = "<b>";
    (dirty.items[2] as object as { hack: string }).hack = "x";
    dirty.items[3].groups = ["nao-existe"];
    expect(await call(body({ draft: dirty, kept: ["r0", 5, "nada"] }), d, merchant, 1000, ctrl.signal)).toEqual({ status: 200, json: reply });
    const [sources, sent, kept, signal] = vi.mocked(d.ask).mock.calls[0] as unknown as [unknown[], PhotoList, string[], AbortSignal];
    expect(sources).toHaveLength(1);
    expect(sent.items[0].name).toHaveLength(80);
    expect(sent.items[1]).toMatchObject({ price: "", unsure: true });
    expect(sent.items[2]).not.toHaveProperty("hack");
    expect(sent.items[3].groups).toBeUndefined();
    expect(kept).toEqual(["r0"]);
    expect(signal).toBe(ctrl.signal);
  });

  it("login, papel, tamanho, IA desligada e loja inativa barram antes", async () => {
    expect((await call(body(), deps(), null)).status).toBe(401);
    expect((await call(body(), deps(), { id: "c", role: "CUSTOMER" })).status).toBe(403);
    expect((await call(body(), deps(), merchant, NaN)).status).toBe(411);
    expect((await call(body(), deps(), merchant, 4_400_000)).status).toBe(413);
    expect((await call(body(), deps({ enabled: vi.fn(() => false) }))).status).toBe(503);
    expect((await call(body(), deps({ active: vi.fn(async () => false) }))).status).toBe(403);
  });

  it("só confere o que esta pessoa leu: bilhete de outra pessoa, de outra foto, vencido ou inventado não vale", async () => {
    const d = deps();
    const sources = sourcesOf([IMG]);
    for (const tickets of [[makeTicket("u2", sources)], [makeTicket("u1", sourcesOf([IMG2]))], [makeTicket("u1", sources, Date.now() - 2 * 3_600_000)], ["a.b"], [], "x", [makeTicket("u1", sources) + "x"]])
      expect((await call(body({ tickets }), d)).status).toBe(403);
    expect(d.ask).not.toHaveBeenCalled();
    expect(d.once).not.toHaveBeenCalled();
  });

  it("cada leitura paga uma conferência: a segunda é recusada sem chamar a IA", async () => {
    const used = new Set<string>();
    const once = vi.fn(async (id: string) => !used.has(id) && Boolean(used.add(id)));
    const d = deps({ once });
    const b = body();
    expect((await call(b, d)).status).toBe(200);
    expect((await call(b, d)).status).toBe(429);
    expect(d.ask).toHaveBeenCalledTimes(1);
    // nova foto: o bilhete novo paga, o antigo só prova que a primeira foto já foi lida
    const both = body({ images: [IMG, IMG2], tickets: [...b.tickets, makeTicket("u1", sourcesOf([IMG2]))] });
    expect((await call(both, d)).status).toBe(200);
    expect((await call(both, d)).status).toBe(429);
  });

  it("rascunho estragado ou enorme responde 400 sem gastar a vez", async () => {
    const d = deps();
    const many = { items: Array.from({ length: 301 }, (_, i) => row(`r${i}`, `Item ${i}`, "1,00", "Lanches")), groups: [] };
    const twice = { ...draft(), items: [...draft().items, row("r0", "Outro", "1,00", "Lanches")] };
    for (const bad of [null, {}, { items: "x", groups: [] }, many, twice, { items: [], groups: [] }]) expect((await call(body({ draft: bad }), d)).status).toBe(400);
    expect(d.once).not.toHaveBeenCalled();
  });

  it("rascunho com texto demais para um cardápio responde 400 sem gastar a vez; um cardápio cheio passa", async () => {
    const d = deps();
    const list = (groups: number, choices: number, note: string) => ({
      items: Array.from({ length: 300 }, (_, i) => ({ ...row(`r${i}`, `Prato da casa ${i}`, "30,00", "Pratos"), description: note })),
      groups: Array.from({ length: groups }, (_, i) => ({ key: `g${i}`, name: `Grupo ${i}`, min: 0, max: 20, unsure: false, choices: Array.from({ length: choices }, (_, j) => ({ name: `Escolha número ${i} ${j}`, price: "3,00" })) })),
    });
    expect((await call(body({ draft: list(100, 200, "") }), d)).status).toBe(400);
    expect(d.once).not.toHaveBeenCalled();
    expect((await call(body({ draft: list(40, 20, "arroz, feijão, salada, batata frita e um acompanhamento") }), d)).status).toBe(200);
  });

  it("a mesma foto mandada várias vezes vai uma vez só para a IA", async () => {
    const d = deps();
    expect((await call(body({ images: [IMG, IMG, IMG] }), d)).status).toBe(200);
    expect(vi.mocked(d.ask).mock.calls[0][0 as never]).toHaveLength(1);
  });

  it("tentativas demais: para antes de ler o corpo", async () => {
    const d = deps({ tries: vi.fn(async () => false) });
    const read = vi.fn(async () => body());
    expect((await handleCheckRequest(merchant, { length: 1000, read }, d)).status).toBe(429);
    expect(read).not.toHaveBeenCalled();
  });

  it("IA fora do ar responde 502: a tela segue com a leitura", async () => {
    expect((await call(body(), deps({ ask: vi.fn(async () => null) }))).status).toBe(502);
  });
});
