import { describe, expect, it, vi } from "vitest";
import type Anthropic from "@anthropic-ai/sdk";
import { askFrame } from "@/lib/image-frame/agent";
import { handleFrameRequest, type FrameDeps, type FrameRequest } from "@/lib/image-frame/handle";

const IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";

/** cliente falso que devolve uma resposta pronta e guarda o pedido */
function fakeClient(res: Partial<Anthropic.Beta.Messages.BetaMessage> | Error) {
  const create = vi.fn(async (...args: unknown[]) => {
    void args;
    if (res instanceof Error) throw res;
    return { model: "claude-opus-5-5", stop_reason: "tool_use", content: [], ...res };
  });
  return { client: { beta: { messages: { create } } } as unknown as Anthropic, create };
}

const toolUse = (input: unknown) => ({
  stop_reason: "tool_use" as const,
  content: [{ type: "tool_use", id: "t1", name: "enquadrar", input }] as unknown as Anthropic.Beta.Messages.BetaContentBlock[],
});

describe("askFrame", () => {
  const good = { box: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, text: true, background: "solid", color: "#FFFFFF" };

  it("devolve a dica limpa e manda a imagem e o lugar no pedido", async () => {
    const { client, create } = fakeClient(toolUse(good));
    const hint = await askFrame({ data: "/9j/4AAQ", mediaType: "image/jpeg", kind: "square" }, client);
    expect(hint).toEqual({ box: { x: 0.1, y: 0.2, w: 0.5, h: 0.4 }, text: true, background: "solid", color: "#ffffff" });
    const req = create.mock.calls[0][0] as unknown as Anthropic.Beta.Messages.MessageCreateParams;
    expect(req.model).toBe("claude-opus-5-5");
    expect(req.output_config).toEqual({ effort: "low" });
    const content = JSON.stringify(req.messages);
    expect(content).toContain('"type":"image"');
    expect(content).toContain('"type":"base64"');
    expect(content).toContain("logo em círculo");
    expect(JSON.stringify(req.system)).toMatch(/não (são|é) instru/);
  });

  it("cita o lugar certo para capa e banner", async () => {
    for (const [kind, words] of [["wide", "capa larga"], ["banner", "foto do banner quase quadrada"]] as const) {
      const { client, create } = fakeClient(toolUse(good));
      await askFrame({ data: "x", mediaType: "image/jpeg", kind }, client);
      expect(JSON.stringify(create.mock.calls[0][0])).toContain(words);
    }
  });

  it("caixa absurda, recusa, sem ferramenta ou erro: nada", async () => {
    const bad = { ...good, box: { x: 2, y: 2, w: 0, h: 0 } };
    expect(await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient(toolUse(bad)).client)).toBeNull();
    expect(
      await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient({ stop_reason: "refusal", content: [] }).client),
    ).toBeNull();
    expect(
      await askFrame(
        { data: "x", mediaType: "image/jpeg", kind: "wide" },
        fakeClient({ stop_reason: "end_turn", content: [{ type: "text", text: "oi" }] as unknown as Anthropic.Beta.Messages.BetaContentBlock[] })
          .client,
      ),
    ).toBeNull();
    expect(await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, fakeClient(new Error("caiu")).client)).toBeNull();
  });

  it("repassa o cancelamento: o navegador desistiu, a chamada ao Claude para", async () => {
    const { client, create } = fakeClient(toolUse(good));
    const ctl = new AbortController();
    await askFrame({ data: "x", mediaType: "image/jpeg", kind: "wide" }, client, ctl.signal);
    expect((create.mock.calls[0][1] as { signal?: AbortSignal }).signal).toBe(ctl.signal);
  });
});

describe("handleFrameRequest", () => {
  const hint = { box: { x: 0, y: 0, w: 1, h: 1 }, text: false, background: "photo" as const, color: null };
  const deps = (over: Partial<FrameDeps> = {}): FrameDeps => ({
    enabled: () => true,
    limit: vi.fn(async () => true),
    active: vi.fn(async () => true),
    ask: vi.fn(async () => hint),
    ...over,
  });
  const req = (body: unknown, length = 1000, signal?: AbortSignal): FrameRequest & { read: ReturnType<typeof vi.fn> } => ({
    length,
    read: vi.fn(async () => body),
    signal,
  });
  const merchant = { id: "u1", role: "MERCHANT" };

  it("sem login 401; cliente 403; corpo ruim 400", async () => {
    expect((await handleFrameRequest(null, req({ kind: "square", image: IMG }), deps())).status).toBe(401);
    expect((await handleFrameRequest({ id: "u2", role: "CUSTOMER" }, req({ kind: "square", image: IMG }), deps())).status).toBe(403);
    expect((await handleFrameRequest(merchant, req({ kind: "poster", image: IMG }), deps())).status).toBe(400);
    expect((await handleFrameRequest(merchant, req({ kind: "square", image: "http://x/y.png" }), deps())).status).toBe(400);
    expect((await handleFrameRequest(merchant, req({ kind: "square", image: "data:image/jpeg;base64," + "A".repeat(2_100_000) }), deps())).status).toBe(400);
    expect((await handleFrameRequest(merchant, req(null), deps())).status).toBe(400);
  });

  it("pedido sem tamanho declarado é recusado sem ler o corpo", async () => {
    for (const length of [NaN, 0]) {
      const r = req({ kind: "square", image: IMG }, length);
      expect((await handleFrameRequest(merchant, r, deps())).status).toBe(411);
      expect(r.read).not.toHaveBeenCalled();
    }
  });

  it("IA desligada responde logo, sem consultar a loja nem ler o corpo", async () => {
    const d = deps({ enabled: () => false });
    const r = req({ kind: "square", image: IMG });
    expect(await handleFrameRequest(merchant, r, d)).toEqual({ status: 200, json: { hint: null } });
    expect(d.active).not.toHaveBeenCalled();
    expect(r.read).not.toHaveBeenCalled();
  });

  it("não lê o corpo de quem não pode usar nem de pedido grande demais", async () => {
    const anon = req({ kind: "square", image: IMG });
    expect((await handleFrameRequest(null, anon, deps())).status).toBe(401);
    expect(anon.read).not.toHaveBeenCalled();
    const big = req({ kind: "square", image: IMG }, 5_000_000);
    expect((await handleFrameRequest(merchant, big, deps())).status).toBe(413);
    expect(big.read).not.toHaveBeenCalled();
  });

  it("loja recusada ou suspensa não usa a IA", async () => {
    const d = deps({ active: vi.fn(async () => false) });
    const r = req({ kind: "square", image: IMG });
    const out = await handleFrameRequest(merchant, r, d);
    expect(out.status).toBe(403);
    expect(r.read).not.toHaveBeenCalled();
    expect(d.limit).not.toHaveBeenCalled();
    expect(d.ask).not.toHaveBeenCalled();
    // administrador não tem loja: segue
    const admin = deps({ active: vi.fn(async () => false) });
    expect((await handleFrameRequest({ id: "a1", role: "ADMIN" }, req({ kind: "square", image: IMG }), admin)).status).toBe(200);
    expect(admin.active).not.toHaveBeenCalled();
  });

  it("lojista recebe a dica; a imagem vai sem o prefixo data:, com o cancelamento do pedido", async () => {
    const d = deps();
    const ctl = new AbortController();
    const r = await handleFrameRequest(merchant, req({ kind: "banner", image: IMG }, 1000, ctl.signal), d);
    expect(r).toEqual({ status: 200, json: { hint } });
    expect(d.ask).toHaveBeenCalledWith({ data: "/9j/4AAQSkZJRg==", mediaType: "image/jpeg", kind: "banner" }, ctl.signal);
  });

  it("IA desligada ou limite estourado: sem dica, sem chamar a IA", async () => {
    const off = deps({ enabled: () => false });
    expect(await handleFrameRequest(merchant, req({ kind: "square", image: IMG }), off)).toEqual({ status: 200, json: { hint: null } });
    expect(off.ask).not.toHaveBeenCalled();
    const full = deps({ limit: vi.fn(async () => false) });
    expect(await handleFrameRequest(merchant, req({ kind: "square", image: IMG }), full)).toEqual({ status: 200, json: { hint: null } });
    expect(full.ask).not.toHaveBeenCalled();
  });

  it("falha da IA vira sem dica", async () => {
    const d = deps({ ask: vi.fn(async () => null) });
    expect(await handleFrameRequest(merchant, req({ kind: "wide", image: IMG }), d)).toEqual({ status: 200, json: { hint: null } });
  });
});

describe("foto do produto na IA de enquadramento", () => {
  it("explica à IA que é a foto de um produto do cardápio", async () => {
    const { client, create } = fakeClient(toolUse({ box: { x: 0, y: 0, w: 1, h: 1 }, text: false, background: "photo", color: "" }));
    await askFrame({ data: "x", mediaType: "image/jpeg", kind: "product" }, client);
    expect(JSON.stringify(create.mock.calls[0][0])).toContain("foto do produto");
  });
});
